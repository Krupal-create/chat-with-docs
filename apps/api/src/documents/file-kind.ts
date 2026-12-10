import type { FileKind } from "./types.js";

export const MIME_TYPES: Record<FileKind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  markdown: "text/markdown",
  csv: "text/csv",
  text: "text/plain",
};

const TEXT_ENDINGS: Record<string, FileKind> = {
  txt: "text",
  md: "markdown",
  csv: "csv",
};

/** Looks at the contents, because a file's name can lie. */
export function findKind(data: Buffer, filename: string): FileKind | null {
  if (data.subarray(0, 1024).includes("%PDF-")) return "pdf";
  const ending = filename.toLowerCase().split(".").pop() ?? "";
  if (
    ending === "docx" &&
    data.subarray(0, 4).equals(Buffer.from("PK\x03\x04"))
  )
    return "docx";
  // Text files never contain zero bytes; pictures and programs do.
  if (TEXT_ENDINGS[ending] && !data.includes(0)) return TEXT_ENDINGS[ending];
  return null;
}

export function cleanFilename(name: string): string {
  const cleaned = name
    .split(/[/\\]/)
    .pop()!
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .trim()
    .slice(0, 200);
  return cleaned || "Untitled";
}
