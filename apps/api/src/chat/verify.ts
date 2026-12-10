// Checks an answer against the documents, without trusting the AI.

type Word = { text: string; start: number; end: number };

const words = (text: string): Word[] =>
  Array.from(text.matchAll(/[\p{L}\p{N}]+/gu), (match) => ({
    text: match[0].normalize("NFKC").toLowerCase(),
    start: match.index,
    end: match.index + match[0].length,
  }));

/**
 * Finds a quote in a passage, ignoring spacing, capitals and punctuation.
 * Returns the passage's own words, so people always read the real text.
 */
export function findQuote(quote: string, passage: string): string | null {
  const found = quote
    .split(/…|\.{3,}/)
    .filter((part) => words(part).length > 0)
    .map((part) => findPart(part, passage));
  if (found.length === 0 || found.includes(null)) return null;
  return found.join(" … ");
}

function findPart(quote: string, passage: string): string | null {
  const wanted = words(quote);
  const here = words(passage);
  // One word proves nothing.
  if (wanted.length < 2) return null;
  for (let i = 0; i + wanted.length <= here.length; i++) {
    if (!wanted.every((word, n) => here[i + n]!.text === word.text)) continue;
    let start = here[i]!.start;
    let end = here[i + wanted.length - 1]!.end;
    // Keep the signs that touch it: "(340.2)", "$90", "5%".
    while (start > 0 && /[^\s|]/.test(passage[start - 1]!)) start--;
    while (end < passage.length && /[^\s|]/.test(passage[end]!)) end++;
    return passage.slice(start, end).replace(/\s+/g, " ");
  }
  return null;
}

const NUMBER_WORDS =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
    " ",
  );
const TENS =
  "twenty thirty forty fifty sixty seventy eighty ninety hundred".split(" ");
const MONTHS =
  "january february march april may june july august september october november december".split(
    " ",
  );

function numbersIn(text: string): Set<string> {
  const numbers = new Set<string>();
  for (const [number] of text.matchAll(/\d+(?:[.,]\d+)*/g))
    numbers.add(
      number
        .replace(/,(?=\d{2,3}(\D|$))/g, "")
        .replace(/(\.\d*?)0+$/, "$1")
        .replace(/\.$/, "")
        .replace(/^0+(?=\d)/, ""),
    );
  return numbers;
}

/** The numbers a text contains, including those spelled out in words. */
function numbersMeant(text: string): Set<string> {
  const numbers = numbersIn(text);
  for (const { text: word } of words(text)) {
    const small = NUMBER_WORDS.indexOf(word);
    if (small >= 0) numbers.add(String(small));
    const ten = TENS.indexOf(word);
    if (ten >= 0) numbers.add(String((ten + 2) * 10));
    const month = MONTHS.findIndex(
      (name) => name === word || name.slice(0, 3) === word,
    );
    if (month >= 0) numbers.add(String(month + 1));
  }
  return numbers;
}

/** Every number in the sentence must be in the text it came from. */
export function numbersMatch(sentence: string, sources: string): boolean {
  const known = numbersMeant(sources);
  return [...numbersIn(sentence)].every((number) => known.has(number));
}
