// Finds the words of a quote among the pieces of text on a PDF page, so they
// can be highlighted.

/** Characters `start` to `end` of piece number `item`. */
export type Range = { item: number; start: number; end: number };
type Word = { text: string; item: number; start: number; end: number };

const WORD = /[\p{L}\p{N}]+/gu;
const plain = (text: string) => text.normalize("NFKC").toLowerCase();

/** Matches the quote word for word. "agree-" + "ment" counts as one word. */
function exactly(page: Word[], wanted: string[]): Word[] | null {
  for (let i = 0; i < page.length; i++) {
    const hit: Word[] = [];
    let at = i;
    for (const word of wanted) {
      const [a, b] = [page[at], page[at + 1]];
      if (a?.text === word) {
        hit.push(a);
        at++;
      } else if (a && b && a.text + b.text === word) {
        hit.push(a, b);
        at += 2;
      } else break;
    }
    if (hit.length >= wanted.length) return hit;
  }
  return null;
}

/** Allows a few words between, as when table cells are stored out of order. */
function nearly(page: Word[], wanted: string[]): Word[] | null {
  let best: Word[] | null = null;
  for (let i = 0; i < page.length; i++) {
    if (page[i]!.text !== wanted[0]) continue;
    const hit = [page[i]!];
    let at = i + 1;
    for (const word of wanted.slice(1)) {
      let look = at;
      while (look < page.length && look < at + 6 && page[look]!.text !== word)
        look++;
      if (page[look]?.text === word) {
        hit.push(page[look]!);
        at = look + 1;
      }
    }
    const enough = Math.max(2, Math.ceil(wanted.length * 0.7));
    if (hit.length >= enough && hit.length > (best?.length ?? 0)) best = hit;
  }
  return best;
}

export function findWords(pieces: string[], quote: string): Range[] {
  const page: Word[] = pieces.flatMap((text, item) =>
    Array.from(text.matchAll(WORD), (match) => ({
      text: plain(match[0]),
      item,
      start: match.index,
      end: match.index + match[0].length,
    })),
  );
  const found: Word[] = [];
  for (const part of quote.split(/…|\.{3,}/)) {
    const wanted = Array.from(part.matchAll(WORD), (match) => plain(match[0]));
    if (wanted.length === 0) continue;
    found.push(...(exactly(page, wanted) ?? nearly(page, wanted) ?? []));
  }
  const ranges = new Map<number, Range>();
  for (const { item, start, end } of found) {
    const range = ranges.get(item);
    if (!range) ranges.set(item, { item, start, end });
    else {
      range.start = Math.min(range.start, start);
      range.end = Math.max(range.end, end);
    }
  }
  return [...ranges.values()];
}
