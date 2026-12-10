// Opens an uploaded file in a separate process with limited memory and time,
// and without our API keys. A broken or hostile file can only crash that
// process, not the app.
import { fork } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ChildResult } from "./extract-child.js";
import { FileError, type Extracted, type FileKind } from "./types.js";

const TIME_LIMIT = 150_000;
const here = fileURLToPath(import.meta.url);
const isSource = here.endsWith(".ts");
const child = path.join(
  path.dirname(here),
  `extract-child.${isSource ? "ts" : "js"}`,
);
// Windows needs a few of these to start a program at all.
const SAFE_ENV = ["PATH", "Path", "SystemRoot", "TEMP", "TMP", "HOME"];

function runChild(
  file: string,
  kind: FileKind,
  timeLimit: number,
): Promise<Extracted> {
  return new Promise((resolve, reject) => {
    const proc = fork(child, [file, kind], {
      env: Object.fromEntries(
        SAFE_ENV.map((name) => [name, process.env[name]]).filter(([, v]) => v),
      ),
      execArgv: [
        "--max-old-space-size=256",
        ...(isSource ? ["--import", "tsx"] : []),
      ],
      serialization: "advanced",
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      reject(
        new FileError("This file took too long to read. Try a smaller one."),
      );
    }, timeLimit);
    proc.once("message", (result: ChildResult) => {
      if ("ok" in result) resolve(result.ok);
      else if ("problem" in result) reject(new FileError(result.problem));
      // Our fault, not the file's: it is logged and tried again.
      else reject(new Error(`Reading a file failed: ${result.bug}`));
    });
    proc.once("error", reject);
    proc.once("exit", () => {
      clearTimeout(timer);
      // Does nothing if a result already arrived.
      reject(
        new FileError("This file is too complex to read. Try a smaller one."),
      );
    });
  });
}

export async function runExtract(
  data: Buffer,
  kind: FileKind,
  timeLimit = TIME_LIMIT,
): Promise<Extracted> {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "chat-docs-"));
  try {
    const file = path.join(folder, "upload");
    await fs.writeFile(file, data);
    return await runChild(file, kind, timeLimit);
  } finally {
    await fs
      .rm(folder, { recursive: true, force: true, maxRetries: 5 })
      .catch(() => {});
  }
}
