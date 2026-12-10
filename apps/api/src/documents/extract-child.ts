// The separate process that opens an uploaded file. See run-extract.ts.
import fs from "node:fs/promises";
import { extract } from "./extract.js";
import { FileError, type Extracted, type FileKind } from "./types.js";

export type ChildResult =
  { ok: Extracted } | { problem: string } | { bug: string };

async function read(): Promise<ChildResult> {
  const [file, kind] = process.argv.slice(2) as [string, FileKind];
  try {
    return { ok: await extract(await fs.readFile(file), kind) };
  } catch (error) {
    if (error instanceof FileError) return { problem: error.message };
    return { bug: error instanceof Error ? error.message : "Unknown error" };
  }
}

process.send!(await read(), () => process.exit(0));
