import type { Block } from "./types.js";

export type Chunk = { page: number; content: string };

// Small enough for the search model to read whole.
const MAX = 1200;
const OVERLAP = 200;

/** Cuts long text at sentence ends, or at spaces if a sentence is huge. */
function split(text: string, max: number): string[] {
  const parts: string[] = [];
  for (const sentence of text.split(/(?<=[.!?।])\s+|\n/)) {
    let rest = sentence.trim();
    while (rest.length > max) {
      const space = rest.lastIndexOf(" ", max);
      const cut = space > max / 2 ? space : max;
      parts.push(rest.slice(0, cut));
      rest = rest.slice(cut).trim();
    }
    if (rest) parts.push(rest);
  }
  return parts;
}

function chunkText(text: string[]): string[] {
  const chunks: string[] = [];
  let current = "";
  let lastSentence = "";
  for (const paragraph of text) {
    split(paragraph, MAX).forEach((sentence, index) => {
      const gap = index === 0 ? "\n" : " ";
      if (current && current.length + sentence.length + 1 > MAX) {
        chunks.push(current);
        // Repeat the last sentence, so a thought cut in two can be found.
        current =
          lastSentence.length <= OVERLAP &&
          lastSentence.length + sentence.length < MAX
            ? lastSentence
            : "";
      }
      current = current ? current + gap + sentence : sentence;
      lastSentence = sentence;
    });
  }
  if (current) chunks.push(current);
  return chunks;
}

/** The last few sentences, up to 150 letters. */
function ending(text: string): string {
  let kept = "";
  for (const sentence of text.split(/(?<=[.!?।])\s+|\n/).reverse()) {
    const longer = kept ? `${sentence} ${kept}` : sentence;
    if (longer.length > 150) break;
    kept = longer;
  }
  return kept;
}

/** Every piece of a table repeats the header, so a number keeps its meaning. */
function chunkTable(caption: string, header: string, rows: string[]): string[] {
  const top = [caption, header]
    .filter(Boolean)
    .join("\n")
    .slice(0, MAX / 2);
  const chunks: string[] = [];
  let body: string[] = [];
  let size = top.length;
  const flush = () => {
    if (body.length > 0) chunks.push([top, ...body].filter(Boolean).join("\n"));
    body = [];
    size = top.length;
  };
  for (const row of rows) {
    const room = MAX - top.length - 1;
    for (const part of row.length > room ? split(row, room) : [row]) {
      if (size + part.length + 1 > MAX) flush();
      body.push(part);
      size += part.length + 1;
    }
  }
  flush();
  if (chunks.length === 0 && top) chunks.push(top);
  return chunks;
}

/** Chunks never cross a page, so a citation's page number is always right. */
export function toChunks(pages: Block[][]): Chunk[] {
  return pages.flatMap((blocks, index) => {
    const contents: string[] = [];
    let text: string[] = [];
    for (const block of blocks) {
      if (block.kind === "text") {
        text.push(block.text);
        continue;
      }
      // The words just above a table usually say what it is about.
      const caption = ending(text.at(-1) ?? "");
      contents.push(...chunkText(text));
      text = [];
      contents.push(...chunkTable(caption, block.header, block.rows));
    }
    contents.push(...chunkText(text));
    return contents.map((content) => ({ page: index + 1, content }));
  });
}
