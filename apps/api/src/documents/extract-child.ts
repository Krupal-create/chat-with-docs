// The separate process that opens an uploaded file. See run-extract.ts.
import fs from "node:fs/promises";
import { extract } from "./extract.js";
import { FileError, type Extracted, type FileKind } from "./types.js";

export type ChildResult = { ok: Extracted } | { problem: string | null };

async function read(): Promise<ChildResult> {
  const [file, kind] = process.argv.slice(2) as [string, FileKind];
  try {
    return { ok: await extract(await fs.readFile(file), kind) };
  } catch (error) {
    return { problem: error instanceof FileError ? error.message : null };
  }
}

process.send!(await read(), () => process.exit(0));
