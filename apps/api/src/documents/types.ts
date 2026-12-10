/** A piece of a page: running text, or a table whose rows need its header. */
export type Block =
  | { kind: "text"; text: string }
  | { kind: "table"; header: string; rows: string[] };

export type Extracted = {
  /** The blocks on each page. Files without pages count as one page. */
  pages: Block[][];
  /** Pages with nothing readable on them, usually scans. */
  emptyPages: number;
};

export type FileKind = "pdf" | "docx" | "markdown" | "csv" | "text";

/** Something is wrong with the file. The message is shown to its owner. */
export class FileError extends Error {
  override name = "FileError";
}
