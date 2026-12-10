// Reads the text out of an uploaded file. Runs in its own process, because
// the file is untrusted: see run-extract.ts.
import path from "node:path";
import { createRequire } from "node:module";
import { joinPages, readPage, type PageBlock, type Piece } from "./layout.js";
import {
  FileError,
  type Block,
  type Extracted,
  type FileKind,
} from "./types.js";

export const MAX_PAGES = 600;
const NOTHING_READABLE =
  "This file has no readable text. If it is a scan or photo, it can't be searched yet.";

const LIGATURES: Record<string, string> = {
  ﬀ: "ff",
  ﬁ: "fi",
  ﬂ: "fl",
  ﬃ: "ffi",
  ﬄ: "ffl",
};
/** Removes what the database can't store and search can't match. */
const clean = (text: string) =>
  text
    .toWellFormed()
    .replace(/[ﬀ-ﬄ]/g, (letter) => LIGATURES[letter] ?? letter)
    .replace(/­|​|﻿/g, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

/** pdf.js wants a "/" at the end, even on Windows. */
export const folderUrl = (...parts: string[]) => `${path.join(...parts)}/`;

async function readPdf(data: Buffer): Promise<Extracted> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const folder = path.dirname(
    createRequire(import.meta.url).resolve("pdfjs-dist/package.json"),
  );
  const task = pdfjs.getDocument({
    data: new Uint8Array(data),
    cMapUrl: folderUrl(folder, "cmaps"),
    cMapPacked: true,
    standardFontDataUrl: folderUrl(folder, "standard_fonts"),
    disableFontFace: true,
    verbosity: 0,
  });
  let pdf;
  try {
    pdf = await task.promise;
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    throw new FileError(
      name === "PasswordException"
        ? "This PDF is locked with a password. Remove the password and upload it again."
        : "This PDF is damaged and can't be opened.",
    );
  }
  if (pdf.numPages > MAX_PAGES)
    throw new FileError(
      `This PDF has ${pdf.numPages} pages. The limit is ${MAX_PAGES}.`,
    );

  const pages: PageBlock[][] = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const view = page.getViewport({ scale: 1 }).transform as number[];
    const { items } = await page.getTextContent();
    // Text can run in any direction. Read the main one, and keep the rest.
    const directions = new Map<number, Piece[]>();
    for (const item of items) {
      if (!("str" in item)) continue;
      const text = clean(item.str);
      if (!text.trim()) continue;
      const m = pdfjs.Util.transform(view, item.transform) as number[];
      const turn = Math.round(Math.atan2(m[1]!, m[0]!) / (Math.PI / 2)) & 3;
      const [x, y] = [m[4]!, m[5]!];
      const piece: Piece = {
        text,
        x: [x, y, -x, -y][turn]!,
        y: [y, -x, -y, x][turn]!,
        width: item.width,
        height: Math.hypot(m[2]!, m[3]!) || item.height || 10,
      };
      const same = directions.get(turn);
      if (same) same.push(piece);
      else directions.set(turn, [piece]);
    }
    const blocks = [...directions.values()]
      .sort((a, b) => b.length - a.length)
      .flatMap(readPage);
    pages.push(blocks);
    page.cleanup();
  }
  await task.destroy();
  return finish(joinPages(pages));
}

async function readDocx(data: Buffer): Promise<Extracted> {
  const [{ default: mammoth }, { parse, HTMLElement }] = await Promise.all([
    import("mammoth"),
    import("node-html-parser"),
  ]);
  let html: string;
  try {
    const result = await mammoth.convertToHtml(
      { buffer: data },
      { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) },
    );
    html = result.value;
  } catch {
    throw new FileError("This Word file is damaged and can't be opened.");
  }
  const blocks: Block[] = [];
  const text = (node: { textContent: string }) =>
    clean(node.textContent).replace(/\s+/g, " ").trim();
  for (const node of parse(html).childNodes) {
    if (node instanceof HTMLElement && node.tagName === "TABLE") {
      const [header = "", ...rows] = node
        .querySelectorAll("tr")
        .map((row) => row.querySelectorAll("th,td").map(text).join(" | "));
      blocks.push({ kind: "table", header, rows });
    } else if (node instanceof HTMLElement && /^[OU]L$/.test(node.tagName)) {
      for (const item of node.children)
        blocks.push({ kind: "text", text: `- ${text(item)}` });
    } else if (text(node)) blocks.push({ kind: "text", text: text(node) });
  }
  return finish([blocks]);
}

function readText(data: Buffer, kind: FileKind): Extracted {
  let raw: string;
  try {
    raw = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    raw = new TextDecoder("windows-1252").decode(data);
  }
  const text = clean(raw).replace(/\r\n?/g, "\n");
  if (kind === "csv") {
    const [header = "", ...rows] = text
      .split("\n")
      .filter((line) => line.trim());
    return finish([[{ kind: "table", header, rows }]]);
  }
  const blocks: Block[] = [];
  for (const part of text.split(/\n\s*\n/)) {
    const lines = part.split("\n").filter((line) => line.trim());
    const table = lines.filter((line) => line.trim().startsWith("|"));
    if (
      kind === "markdown" &&
      table.length > 2 &&
      table.length === lines.length
    ) {
      const [header = "", , ...rows] = table;
      blocks.push({ kind: "table", header, rows });
    } else if (lines.length > 0)
      blocks.push({ kind: "text", text: lines.join("\n").trim() });
  }
  return finish([blocks]);
}

function finish(pages: Block[][]): Extracted {
  const length = (blocks: Block[]) =>
    blocks.reduce(
      (total, block) =>
        total +
        (block.kind === "text"
          ? block.text.length
          : block.header.length + block.rows.join("").length),
      0,
    );
  const emptyPages = pages.filter((blocks) => length(blocks) < 10).length;
  if (pages.every((blocks) => length(blocks) === 0))
    throw new FileError(NOTHING_READABLE);
  // A stamp or page number on each page of a scan is not real text.
  if (pages.length > 1 && emptyPages === pages.length)
    throw new FileError(NOTHING_READABLE);
  return { pages, emptyPages };
}

export function extract(data: Buffer, kind: FileKind): Promise<Extracted> {
  if (kind === "pdf") return readPdf(data);
  if (kind === "docx") return readDocx(data);
  return Promise.resolve().then(() => readText(data, kind));
}
