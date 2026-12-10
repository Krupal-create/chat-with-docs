import { describe, expect, it, vi } from "vitest";
import type { ClaimedVersion, SavedChunk, WorkerStore } from "./store.js";
import { FileError } from "./types.js";
import { processVersion, type Tools } from "./worker.js";

const version: ClaimedVersion = {
  id: "v1",
  userId: "anna",
  title: "lease.pdf",
  kind: "pdf",
  storagePath: "anna/d1/v1",
  attempts: 1,
};

function setUp(changes: Partial<WorkerStore & Tools> = {}) {
  let saved: SavedChunk[] = [];
  const parts = {
    claim: vi.fn(async () => null),
    cleanUp: vi.fn(async () => {}),
    download: vi.fn(async () => Buffer.from("file")),
    stillWanted: vi.fn(async () => true),
    clearChunks: vi.fn(async () => void (saved = [])),
    saveChunks: vi.fn(async (_v: ClaimedVersion, chunks: SavedChunk[]) => {
      saved.push(...chunks);
    }),
    markReady: vi.fn(async () => true),
    markFailed: vi.fn(async () => {}),
    release: vi.fn(async () => {}),
    extract: vi.fn<Tools["extract"]>(async () => ({
      pages: Array.from({ length: 40 }, (_, i) => [
        { kind: "text" as const, text: `Page ${i + 1} text.` },
      ]),
      emptyPages: 0,
    })),
    embed: vi.fn(async (texts: string[]) => texts.map(() => [1])),
    ...changes,
  };
  return {
    parts,
    saved: () => saved,
    run: () => processVersion(parts, parts, version),
  };
}

describe("reading a file in the background", () => {
  it("saves every piece, in order, with its page", async () => {
    const { run, saved, parts } = setUp();
    await run();
    expect(saved().map((chunk) => [chunk.index, chunk.page])).toEqual(
      Array.from({ length: 40 }, (_, i) => [i, i + 1]),
    );
    expect(parts.markReady).toHaveBeenCalledWith("v1", 40, null);
  });

  it("tells the owner about pages it could not read", async () => {
    const { run, parts } = setUp({
      extract: async () => ({
        pages: [[{ kind: "text", text: "Words." }], []],
        emptyPages: 1,
      }),
    });
    await run();
    expect(parts.markReady).toHaveBeenCalledWith(
      "v1",
      2,
      expect.stringMatching(/1 of 2 pages/),
    );
  });

  it("leaves nothing behind when the document is deleted half way", async () => {
    let checks = 0;
    const { run, saved, parts } = setUp({
      stillWanted: async () => ++checks < 2,
    });
    await run();
    expect(saved()).toEqual([]);
    expect(parts.markReady).not.toHaveBeenCalled();
  });

  it("leaves nothing behind when it is replaced at the last moment", async () => {
    const { run, saved } = setUp({ markReady: async () => false });
    await run();
    expect(saved()).toEqual([]);
  });

  it("shows the owner what is wrong with their file", async () => {
    const { run, parts } = setUp({
      extract: async () => {
        throw new FileError("It is locked.");
      },
    });
    await run();
    expect(parts.markFailed).toHaveBeenCalledWith("v1", "It is locked.");
  });

  it("tries again after a problem on our side", async () => {
    const { run, saved, parts } = setUp({
      embed: async () => {
        throw new Error("offline");
      },
    });
    await expect(run()).rejects.toThrow("offline");
    expect(parts.release).toHaveBeenCalledWith("v1");
    expect(parts.markFailed).not.toHaveBeenCalled();
    expect(saved()).toEqual([]);
  });

  it("stops trying after three times", async () => {
    const { parts } = setUp({
      embed: async () => {
        throw new Error("offline");
      },
    });
    await expect(
      processVersion(parts, parts, { ...version, attempts: 3 }),
    ).rejects.toThrow();
    expect(parts.markFailed).toHaveBeenCalled();
    expect(parts.release).not.toHaveBeenCalled();
  });
});
