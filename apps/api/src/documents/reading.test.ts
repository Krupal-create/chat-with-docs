import { describe, expect, it } from "vitest";
import { toChunks } from "./chunk.js";
import { cleanFilename, findKind } from "./file-kind.js";
import { joinPages, readPage, type Piece } from "./layout.js";

/** Lays out text: each row is [y, [x, text], [x, text]…]. */
const page = (...rows: [number, ...[number, string][]][]): Piece[] =>
  rows.flatMap(([y, ...cells]) =>
    cells.map(([x, text]) => ({
      text,
      x,
      y,
      width: text.length * 5,
      height: 10,
    })),
  );

describe("reading a page", () => {
  it("keeps every number with its row and header", () => {
    const blocks = readPage(
      page(
        [100, [50, "Item"], [200, "2023"], [300, "2022"]],
        [115, [50, "Revenue"], [200, "1,200"], [300, "900"]],
        [130, [50, "Profit"], [300, "80"]],
        [145, [50, "Tax"], [200, "40"], [300, "30"]],
      ),
    );
    expect(blocks).toEqual([
      {
        kind: "table",
        columns: 3,
        header: ["Item", "2023", "2022"],
        rows: [
          ["Revenue", "1,200", "900"],
          ["Profit", "", "80"], // the blank stays under 2023
          ["Tax", "40", "30"],
        ],
      },
    ]);
  });

  it.each([
    ["under", [100, 115, 127, 145], ["Basic", "Accident cover and more"]],
    ["above", [100, 115, 127, 145], ["Basic", "and more Accident cover"]],
  ])(
    "joins a cell whose extra lines are %s its row",
    (where, [a, b, c, d], row) => {
      const full: [number, string][] = [
        [50, "Basic"],
        [200, "Accident cover"],
        [400, "10"],
      ];
      const extra: [number, string][] = [[200, "and more"]];
      const [table] = readPage(
        page(
          [a!, [50, "Plan"], [200, "What is covered"], [400, "Limit"]],
          [b!, ...(where === "under" ? full : extra)],
          [c!, ...(where === "under" ? extra : full)],
          [d!, [50, "Gold"], [200, "Everything"], [400, "50"]],
        ),
      );
      expect(table).toMatchObject({
        rows: [
          [...row, "10"],
          ["Gold", "Everything", "50"],
        ],
      });
    },
  );

  it("reads centred headings, and a label centred beside two lines", () => {
    const [table] = readPage(
      page(
        [100, [70, "Item"], [350, "Details"]],
        [140, [50, "Deadline"], [130, "48 hours from receiving it"]],
        [180, [130, "TypeScript throughout, with an Express"]],
        [187, [50, "Stack"]],
        [194, [130, "backend. The rest is up to you."]],
      ),
    );
    expect(table).toMatchObject({
      header: ["Item", "Details"],
      rows: [
        ["Deadline", "48 hours from receiving it"],
        [
          "Stack",
          "TypeScript throughout, with an Express backend. The rest is up to you.",
        ],
      ],
    });
  });

  it("reads numbered clauses and wrapped lines as text", () => {
    const blocks = readPage(
      page(
        [100, [50, "11.1"], [90, "The tenant may end this agree-"]],
        [114, [90, "ment early by giving notice."]],
      ),
    );
    expect(blocks).toEqual([
      {
        kind: "text",
        text: "11.1 The tenant may end this agreement early by giving notice.",
      },
    ]);
  });

  it("reads two columns of writing one after the other", () => {
    const left = "the left column of this article keeps going";
    const right = "the right column is a separate story here";
    const blocks = readPage(
      page(
        [100, [50, `${left} one`], [320, `${right} one`]],
        [114, [50, `${left} two`], [320, `${right} two`]],
      ),
    );
    expect(blocks.map((block) => block.kind)).toEqual(["text", "text"]);
    expect(blocks[0]).toMatchObject({ text: `${left} one ${left} two` });
  });

  it("gives a table its header back on the next page", () => {
    const first = readPage(
      page(
        [100, [50, "Item"], [200, "Price"]],
        [115, [50, "Tea"], [200, "40"]],
      ),
    );
    const rest = readPage(
      page([100, [50, "Milk"], [200, "60"]], [115, [50, "Rice"], [200, "90"]]),
    );
    const [, second, third] = joinPages([first, rest, rest]);
    for (const blocks of [second, third])
      expect(blocks).toEqual([
        {
          kind: "table",
          header: "Item | Price",
          rows: ["Milk | 60", "Rice | 90"],
        },
      ]);
  });
});

describe("chunks", () => {
  it("repeats the header in every piece of a long table", () => {
    const rows = Array.from({ length: 200 }, (_, i) => `Item ${i} | ${i * 10}`);
    const chunks = toChunks([
      [{ kind: "table", header: "Name | Price", rows }],
    ]);
    expect(chunks.length).toBeGreaterThan(1);
    for (const { content } of chunks) {
      expect(content.startsWith("Name | Price\n")).toBe(true);
      expect(content.length).toBeLessThanOrEqual(1200);
    }
    const all = chunks.map((chunk) => chunk.content).join("\n");
    for (const row of rows) expect(all).toContain(row);
  });

  it("never mixes pages, and loses no text", () => {
    const text = (n: number) =>
      Array.from(
        { length: 60 },
        (_, i) => `Page ${n} sentence ${i} is here.`,
      ).join(" ");
    const chunks = toChunks([
      [{ kind: "text", text: text(1) }],
      [],
      [{ kind: "text", text: text(3) }],
    ]);
    expect(new Set(chunks.map((chunk) => chunk.page))).toEqual(new Set([1, 3]));
    for (const { page, content } of chunks) {
      expect(content).not.toContain(`Page ${page === 1 ? 3 : 1} `);
      expect(content.length).toBeLessThanOrEqual(1200);
    }
    for (let i = 0; i < 60; i++)
      expect(
        chunks.some((c) => c.content.includes(`Page 3 sentence ${i} is`)),
      ).toBe(true);
  });

  it("copes with one endless word", () => {
    const [chunk] = toChunks([[{ kind: "text", text: "x".repeat(5000) }]]);
    expect(chunk!.content.length).toBeLessThanOrEqual(1200);
  });
});

describe("uploaded files", () => {
  it("goes by the contents, not the name", () => {
    expect(findKind(Buffer.from("%PDF-1.7"), "notes.txt")).toBe("pdf");
    expect(findKind(Buffer.from("MZ\x00\x00"), "lease.pdf")).toBeNull();
    expect(findKind(Buffer.from("a\x00b"), "notes.txt")).toBeNull();
    expect(findKind(Buffer.from("hello"), "notes.TXT")).toBe("text");
  });

  it("cleans file names", () => {
    expect(cleanFilename("..\\..\\a/b/lease‮.pdf\n")).toBe("lease.pdf");
    expect(cleanFilename("/")).toBe("Untitled");
  });
});
