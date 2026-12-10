// Reads uploaded files in the background, one at a time.
import { toChunks } from "./chunk.js";
import type { ClaimedVersion, WorkerStore } from "./store.js";
import { FileError, type Extracted, type FileKind } from "./types.js";

export type Tools = {
  extract(data: Buffer, kind: FileKind): Promise<Extracted>;
  embed(texts: string[]): Promise<number[][]>;
};

// Small, so the app fits in the memory of a small server.
const BATCH = 4;
const MAX_CHUNKS = 6000;
const COULD_NOT_READ =
  "Something went wrong while reading this file. Try uploading it again.";

export async function processVersion(
  store: WorkerStore,
  tools: Tools,
  version: ClaimedVersion,
): Promise<void> {
  try {
    const data = await store.download(version);
    const { pages, emptyPages } = await tools.extract(data, version.kind);
    const chunks = toChunks(pages);
    if (chunks.length > MAX_CHUNKS)
      throw new FileError(
        "This file has too much text. Split it and try again.",
      );

    await store.clearChunks(version.id);
    for (let i = 0; i < chunks.length; i += BATCH) {
      // Stop early if the person has deleted or replaced the document.
      if (!(await store.stillWanted(version.id))) {
        await store.clearChunks(version.id);
        return;
      }
      const batch = chunks.slice(i, i + BATCH);
      const vectors = await tools.embed(
        batch.map((chunk) => `${version.title}\n${chunk.content}`),
      );
      await store.saveChunks(
        version,
        batch.map((chunk, n) => ({
          ...chunk,
          index: i + n,
          embedding: vectors[n]!,
        })),
      );
    }
    const notice =
      emptyPages > 0
        ? `${emptyPages} of ${pages.length} pages had no readable text, so they can't be searched.`
        : null;
    const kept = await store.markReady(version.id, pages.length, notice);
    if (!kept) await store.clearChunks(version.id);
  } catch (error) {
    await store.clearChunks(version.id);
    if (error instanceof FileError)
      return store.markFailed(version.id, error.message);
    if (version.attempts >= 3) {
      await store.markFailed(version.id, COULD_NOT_READ);
    } else {
      await store.release(version.id);
    }
    throw error;
  }
}

/** Starts the background work. Returns a function that stops it. */
export function startWorker(store: WorkerStore, tools: Tools) {
  let stopping = false;
  let current: string | null = null;
  let wake = () => {};
  let lastProblem = "";

  const rest = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });

  async function run() {
    let lastCleanUp = 0;
    while (!stopping) {
      try {
        const version = await store.claim();
        if (version) {
          current = version.id;
          await processVersion(store, tools, version);
          current = null;
          continue;
        }
        if (Date.now() - lastCleanUp > 60_000) {
          await store.cleanUp();
          lastCleanUp = Date.now();
        }
        lastProblem = "";
        await rest(3_000);
      } catch (error) {
        current = null;
        const problem =
          error instanceof Error ? error.message : "Unknown error";
        // Never repeat the same line over and over.
        if (problem !== lastProblem) {
          console.error(`Background work: ${problem}`);
          if (error instanceof Error && error.cause instanceof Error)
            console.error(`  because: ${error.cause.message}`);
        }
        lastProblem = problem;
        await rest(10_000);
      }
    }
  }
  const running = run();

  return {
    wake: () => wake(),
    async stop() {
      stopping = true;
      wake();
      // Hand back the unfinished file, so it restarts straight away.
      if (current) await store.release(current).catch(() => {});
      else await running;
    },
  };
}
