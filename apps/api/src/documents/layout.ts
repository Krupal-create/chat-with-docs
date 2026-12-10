// Turns the loose pieces of text on a PDF page back into paragraphs and
// tables. A PDF doesn't say what is a table: it only says where each piece of
// text sits, so rows and columns are worked out from the positions.
import type { Block } from "./types.js";

/** One piece of text. x and y grow rightwards and downwards. */
export type Piece = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

type Cell = { text: string; left: number; right: number };
/** `top` is the first baseline and `y` the last; usually the same. */
type Line = { top: number; y: number; height: number; cells: Cell[] };
export type Table = {
  columns: number;
  header: string[] | null;
  rows: string[][];
};
export type PageBlock =
  { kind: "text"; text: string } | ({ kind: "table" } & Table);

// Gaps wider than this many letter heights separate table columns.
const COLUMN_GAP = 1.1;
const MARKER =
  /^([•▪●◦○–*-]|\(?([a-z]|[ivx]{1,4}|\d{1,3})[.)]|\d+(\.\d+)+\.?)$/i;
const NUMBER = /^[^\p{L}\d]*\d[\d.,'\s]*[^\p{L}\d]*$/u;
const YEAR = /^\D{0,4}(19|20)\d\d\D{0,4}$/;

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

function toLines(pieces: Piece[]): Line[] {
  const rows: Piece[][] = [];
  for (const piece of [...pieces].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    const first = row?.[0];
    if (
      row &&
      first &&
      piece.y - first.y < Math.min(first.height, piece.height) * 0.5
    )
      row.push(piece);
    else rows.push([piece]);
  }
  const lines = rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    const height = median(row.map((piece) => piece.height)) || 10;
    const cells: Cell[] = [];
    for (const piece of row) {
      const cell = cells.at(-1);
      const gap = cell ? piece.x - cell.right : Infinity;
      if (!cell || gap > height * COLUMN_GAP) {
        cells.push({
          text: piece.text,
          left: piece.x,
          right: piece.x + piece.width,
        });
      } else {
        cell.text += (gap > height * 0.15 ? " " : "") + piece.text;
        cell.right = Math.max(cell.right, piece.x + piece.width);
      }
    }
    for (const cell of cells) cell.text = cell.text.replace(/\s+/g, " ").trim();
    let kept = cells.filter((cell) => cell.text);
    // "•   Some text" and "11.2   Some text" are list items, not tables.
    const [marker, body] = kept;
    if (kept.length === 2 && marker && body && MARKER.test(marker.text)) {
      kept = [
        {
          text: `${marker.text} ${body.text}`,
          left: marker.left,
          right: body.right,
        },
      ];
    }
    return { top: row[0]!.y, y: row[0]!.y, height, cells: kept };
  });
  return joinCentred(lines);
}

/**
 * In many tables a short cell sits half way down its tall neighbour, so its
 * line falls between two others. Lines that close belong to one row.
 */
function joinCentred(lines: Line[]): Line[] {
  const joined: Line[] = [];
  for (const line of lines) {
    const last = joined.at(-1);
    const close = last && line.top - last.y < last.height * 0.95;
    const started = last && last.top !== last.y;
    const apart = last?.cells.every((a) =>
      line.cells.every((b) => overlap(a, b) <= 0),
    );
    if (!last || !close || !(started || apart)) {
      joined.push(line);
      continue;
    }
    for (const cell of line.cells) {
      const above = last.cells.find((other) => overlap(other, cell) > 0);
      if (above) {
        above.text += ` ${cell.text}`;
        above.left = Math.min(above.left, cell.left);
        above.right = Math.max(above.right, cell.right);
      } else last.cells.push(cell);
    }
    last.cells.sort((a, b) => a.left - b.left);
    last.y = line.y;
  }
  return joined;
}

/** Finds where a run of table rows starting at `start` ends. */
function endOfTable(lines: Line[], start: number): number {
  let end = start + 1;
  while (end < lines.length) {
    const line = lines[end]!;
    const before = lines[end - 1]!;
    if (line.top - before.y > Math.max(line.height, before.height) * 4) break;
    if (line.cells.length >= 2) {
      end++;
      continue;
    }
    // A lone cell can be one line of a longer cell, or a label for some rows.
    const cell = line.cells[0]!;
    const run = lines.slice(start, end).flatMap((row) => row.cells);
    const left = Math.min(...run.map((c) => c.left));
    const width = Math.max(...run.map((c) => c.right)) - left;
    const next = lines[end + 1];
    const underLaterColumn =
      cell.left > left + line.height * 2 &&
      line.top - before.y < line.height * 2.5;
    const label =
      cell.right - cell.left < width * 0.6 &&
      next &&
      next.cells.length >= 2 &&
      next.top - before.y < line.height * 5;
    if (!underLaterColumn && !label) break;
    end++;
  }
  return end;
}

/** Joins the lines of a cell that wraps, so each row of the table is whole. */
function joinWrapped(grid: string[][], lines: Line[]): string[][] {
  const rows: string[][] = [];
  const whole: boolean[] = [];
  const gap = (i: number) =>
    i > 0 && i < lines.length ? lines[i]!.top - lines[i - 1]!.y : Infinity;
  grid.forEach((row, i) => {
    const isWhole = row[0] !== "" || row.filter(Boolean).length > 1;
    const last = rows.length - 1;
    // Wrapped lines sit closer to their own row than to the next one.
    const nearest = isWhole ? gap(i - 1) : Math.min(gap(i), gap(i + 1));
    const joins =
      last >= 0 &&
      !(isWhole && whole[last]) &&
      gap(i) <= Math.max(nearest, isWhole ? lines[i]!.height * 1.5 : 0) * 1.15;
    if (!joins) {
      rows.push([...row]);
      whole.push(isWhole);
      return;
    }
    rows[last] = rows[last]!.map((cell, column) =>
      [cell, row[column]].filter(Boolean).join(" "),
    );
    whole[last] = whole[last]! || isWhole;
  });
  return rows;
}

const overlap = (a: Cell, b: { left: number; right: number }) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left);

type Column = { left: number; right: number };

/** Finds the columns from rows that have a cell in each. */
function findColumns(rows: Line[], all: Cell[], wanted: number): Column[] {
  const columns: Column[] = [];
  for (const cell of rows
    .flatMap((line) => line.cells)
    .sort((a, b) => a.left - b.left)) {
    const column = columns.at(-1);
    if (column && cell.left < column.right)
      column.right = Math.max(column.right, cell.right);
    else columns.push({ left: cell.left, right: cell.right });
  }
  // Headings and figures in one column may not overlap each other. Longer
  // text that reaches under both shows they belong together.
  for (let c = columns.length - 2; c >= 0 && columns.length > wanted; c--) {
    const [a, b] = [columns[c]!, columns[c + 1]!];
    if (all.some((cell) => overlap(cell, a) > 0 && overlap(cell, b) > 0)) {
      columns.splice(c, 2, {
        left: a.left,
        right: Math.max(a.right, b.right),
      });
    }
  }
  return columns;
}

/** Places every cell in its column. Returns null if the rows don't line up. */
function toGrid(lines: Line[]): string[][] | null {
  const most = Math.max(...lines.map((line) => line.cells.length));
  const all = lines.flatMap((line) => line.cells);
  const full = lines.filter((line) => line.cells.length === most);
  let columns = findColumns(full, all, most);
  // A centred heading can sit beside its column's text instead of above it.
  // If the other rows agree on the columns, match the headings by order.
  let headingsByOrder = false;
  if (columns.length > most && full.length > 1 && full[0] === lines[0]) {
    const body = findColumns(full.slice(1), all, most);
    if (body.length === most) {
      columns = body;
      headingsByOrder = true;
    }
  }
  if (columns.length < Math.max(2, most)) return null;

  const grid = lines.map((line, lineNumber) => {
    if (headingsByOrder && lineNumber === 0)
      return line.cells.map((cell) => cell.text);
    const row: string[] = Array(columns.length).fill("");
    for (const cell of line.cells) {
      let targets = columns
        .map((column, index) => ({
          index,
          shared: overlap(cell, column),
          column,
        }))
        .filter((t) => t.shared > 0);
      // A heading across several columns belongs to each of them.
      const covered = targets.filter(
        (t) => t.shared > (t.column.right - t.column.left) * 0.5,
      );
      if (covered.length > 1) targets = covered;
      else if (targets.length > 1)
        targets = [targets.reduce((a, b) => (b.shared > a.shared ? b : a))];
      else if (targets.length === 0) {
        const middle = (cell.left + cell.right) / 2;
        const distance = (c: { left: number; right: number }) =>
          Math.abs((c.left + c.right) / 2 - middle);
        const index = columns.reduce(
          (best, column, i) =>
            distance(column) < distance(columns[best]!) ? i : best,
          0,
        );
        targets = [{ index, shared: 0, column: columns[index]! }];
      }
      for (const { index } of targets)
        row[index] = row[index] ? `${row[index]} ${cell.text}` : cell.text;
    }
    return row;
  });
  return joinWrapped(grid, lines);
}

const hasFigures = (row: string[]) =>
  row.some((cell) => NUMBER.test(cell) && !YEAR.test(cell));

/** Splits off the header: the first row, or two when it is stacked. */
function splitHeader(grid: string[][]): Table {
  const columns = grid[0]!.length;
  const [first, second] = grid as [string[], string[] | undefined];
  if (hasFigures(first)) return { columns, header: null, rows: grid };
  if (
    second &&
    grid.length > 2 &&
    (first[0] === "" || second[0] === "") &&
    !hasFigures(second)
  ) {
    const header = first.map((cell, i) =>
      [cell, second[i]].filter(Boolean).join(" "),
    );
    return { columns, header, rows: grid.slice(2) };
  }
  return { columns, header: first, rows: grid.slice(1) };
}

function toParagraphs(lines: Line[]): string[] {
  const paragraphs: string[] = [];
  let last: Line | undefined;
  for (const line of lines) {
    const text = line.cells.map((cell) => cell.text).join("  ");
    if (!text) continue;
    const sameParagraph =
      last &&
      line.top - last.y < Math.max(line.height, last.height) * 1.75 &&
      Math.abs(line.height - last.height) < last.height * 0.2;
    if (sameParagraph) {
      const before = paragraphs.pop()!;
      // "infor-" + "mation" is one word split over two lines.
      paragraphs.push(
        /\p{Ll}-$/u.test(before) && /^\p{Ll}/u.test(text)
          ? before.slice(0, -1) + text
          : `${before} ${text}`,
      );
    } else paragraphs.push(text);
    last = line;
  }
  return paragraphs;
}

const asText = (lines: Line[]): PageBlock[] =>
  toParagraphs(lines).map((text) => ({ kind: "text", text }));

export function readPage(pieces: Piece[]): PageBlock[] {
  const lines = toLines(pieces).filter((line) => line.cells.length > 0);
  const blocks: PageBlock[] = [];
  let plain: Line[] = [];
  const flush = () => {
    blocks.push(...asText(plain));
    plain = [];
  };

  for (let i = 0; i < lines.length;) {
    const end = lines[i]!.cells.length >= 2 ? endOfTable(lines, i) : i;
    const run = lines.slice(i, end);
    const grid = run.length >= 2 ? toGrid(run) : null;
    if (!grid) {
      plain.push(lines[i]!);
      i++;
      continue;
    }
    flush();
    const lengths = (column: number) =>
      median(grid.map((row) => row[column]!.length).filter(Boolean));
    if (grid[0]!.length === 2 && lengths(0) > 30 && lengths(1) > 30) {
      // Two columns of writing side by side: read down one, then the other.
      for (const column of [0, 1]) {
        const text = grid
          .map((row) => row[column])
          .filter(Boolean)
          .join(" ");
        blocks.push({ kind: "text", text });
      }
    } else blocks.push({ kind: "table", ...splitHeader(grid) });
    i = end;
  }
  flush();
  return blocks;
}

/** Gives a table that continues from the page before its header back. */
export function joinPages(pages: PageBlock[][]): Block[][] {
  let open: Table | null = null;
  return pages.map((blocks) => {
    const firstTable = blocks.findIndex((block) => block.kind === "table");
    // Only a page number or running title may come before a continued table.
    const continues =
      firstTable >= 0 &&
      blocks
        .slice(0, firstTable)
        .every((block) => block.kind === "text" && block.text.length < 80);
    const result: Block[] = blocks.map((block, index) => {
      if (block.kind === "text") return block;
      let { header, rows } = block;
      if (
        index === firstTable &&
        continues &&
        open?.header &&
        open.columns === block.columns &&
        !header
      )
        header = open.header;
      return {
        kind: "table",
        header: header?.join(" | ") ?? "",
        rows: rows.map((row) => row.join(" | ")),
      };
    });
    const last = blocks.findLast((block) => block.kind === "table");
    const tail = blocks.at(-1);
    if (
      last &&
      (tail === last || (tail?.kind === "text" && tail.text.length < 80))
    ) {
      // Keep the header even when the table runs over three pages or more.
      open =
        last.header || !open || open.columns !== last.columns
          ? last
          : { ...last, header: open.header };
    } else open = null;
    return result;
  });
}
