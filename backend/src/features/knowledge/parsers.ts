import { AppError } from "../../shared/errors/AppError";
import { readDocx, readPdf } from "./readers";

export type FileKind = "txt" | "md" | "pdf" | "docx";

export const MIME_BY_KIND: Record<FileKind, string> = {
  txt: "text/plain",
  md: "text/markdown",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

// "Expected" failure: the file itself is the problem. The message is safe to show to admins.
export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParseError";
  }
}

const EXTENSIONS: Record<string, FileKind> = {
  ".txt": "txt",
  ".md": "md",
  ".markdown": "md",
  ".pdf": "pdf",
  ".docx": "docx",
};

export function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(-200);
  return cleaned || "document";
}

// Decides the file type from the extension, then checks the first bytes agree.
// (The type a browser reports is not reliable, so we do not use it.)
export function detectKind(filename: string, data: Buffer): FileKind {
  const dot = filename.lastIndexOf(".");
  const kind =
    dot === -1 ? undefined : EXTENSIONS[filename.slice(dot).toLowerCase()];
  if (!kind) {
    throw new AppError(
      415,
      "Unsupported file type. Upload a TXT, MD, PDF or DOCX file.",
    );
  }

  const mismatch = new AppError(
    400,
    "The file content does not match its type.",
  );
  if (
    kind === "pdf" &&
    !data.subarray(0, 1024).toString("latin1").includes("%PDF-")
  )
    throw mismatch;
  if (kind === "docx" && !(data[0] === 0x50 && data[1] === 0x4b))
    throw mismatch; // a DOCX is a zip: "PK"
  if ((kind === "txt" || kind === "md") && data.subarray(0, 8000).includes(0))
    throw mismatch; // binary
  return kind;
}

export function kindFromMime(mime: string | null): FileKind {
  const found = (
    Object.entries(MIME_BY_KIND) as Array<[FileKind, string]>
  ).find(([, m]) => m === mime);
  if (!found) throw new ParseError("Unsupported file type.");
  return found[0];
}

export function normalizeText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "") // byte order mark
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/^-- \d+ of \d+ --$/gm, "") // page markers some PDF readers add
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractText(
  kind: FileKind,
  data: Buffer,
): Promise<string> {
  let raw: string;
  try {
    raw =
      kind === "pdf"
        ? await readPdf(data)
        : kind === "docx"
          ? await readDocx(data)
          : data.toString("utf8");
  } catch {
    throw new ParseError(
      "Could not read this file. It may be damaged or password protected.",
    );
  }

  const text = normalizeText(raw);
  if (!text) {
    throw new ParseError(
      "No readable text found. Scanned documents need OCR, which is not supported yet.",
    );
  }
  return text;
}
