// Opens real files, in the same separate process the app uses.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { toChunks } from "./chunk.js";
import { folderUrl } from "./extract.js";
import { runExtract } from "./run-extract.js";
import type { FileKind } from "./types.js";

const fixture = (name: string) =>
  fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const read = async (name: string, kind: FileKind = "pdf") =>
  toChunks((await runExtract(fixture(name), kind)).pages);

describe("real files", { timeout: 30_000 }, () => {
  it("reads the tables in a PDF", async () => {
    const chunks = await read("report.pdf");
    const all = chunks.map((chunk) => chunk.content).join("\n");
    expect(all).toContain("Item | 2023 | 2022\nRevenue | 1,200.5 | 900.0");
    expect(all).toContain("Grants received |  | 15.0");
    expect(all).toContain("within seven days | 10,000");
    // A table that runs over several pages keeps its header on each.
    const last = chunks.find((chunk) => chunk.content.includes("A-0130 |"));
    expect(last?.page).toBe(5);
    expect(last?.content).toContain("SKU | Description | Qty | Price\n");
  });

  it("reads a Word file and its table", async () => {
    const all = (await read("policy.docx", "docx")).map((c) => c.content);
    expect(all.join("\n")).toContain("Plan | Fee\nGold | $90");
  });

  it.each([
    ["scan.pdf", /no readable text/],
    ["locked.pdf", /password/],
    ["broken.pdf", /damaged/],
  ])("explains what is wrong with %s", async (name, message) => {
    await expect(read(name)).rejects.toThrow(message);
  });

  it("counts the pages it could not read", async () => {
    const { emptyPages } = await runExtract(fixture("mixed.pdf"), "pdf");
    expect(emptyPages).toBe(1);
  });

  it("ends folder paths the way pdf.js needs, on Windows too", () => {
    expect(folderUrl("a", "cmaps").endsWith("/")).toBe(true);
  });

  it("gives up on a file that takes too long", async () => {
    await expect(runExtract(fixture("report.pdf"), "pdf", 1)).rejects.toThrow(
      /too long/,
    );
  });
});
