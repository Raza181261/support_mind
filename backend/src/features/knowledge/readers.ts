// type PdfModule = {
//   PDFParse: new (options: { data: Uint8Array }) => {
//     getText(): Promise<{ text: string }>;
//     destroy(): Promise<void>;
//   };
// };
// type DocxModule = { extractRawText(input: { buffer: Buffer }): Promise<{ value: string }> };

// // The libraries are loaded on first use, so the server starts fast and uses less memory
// export async function readPdf(data: Buffer): Promise<string> {
//   const loaded = (await import('pdf-parse')) as unknown as PdfModule & { default?: PdfModule };
//   const { PDFParse } = loaded.PDFParse ? loaded : loaded.default!;

//   const parser = new PDFParse({ data: new Uint8Array(data) });
//   try {
//     return (await parser.getText()).text;
//   } finally {
//     await parser.destroy(); // frees the PDF engine's memory
//   }
// }

// export async function readDocx(data: Buffer): Promise<string> {
//   const loaded = (await import('mammoth')) as unknown as DocxModule & { default?: DocxModule };
//   const mammoth = loaded.extractRawText ? loaded : loaded.default!;
//   return (await mammoth.extractRawText({ buffer: data })).value;
// }




type PdfParser = new (options: { data: Uint8Array }) => {
  getText(): Promise<{ text: string }>;
  destroy(): Promise<void>;
};

type PdfModule = {
  PDFParse?: PdfParser;
  default?: {
    PDFParse?: PdfParser;
  };
};

type DocxModule = {
  extractRawText?: (input: { buffer: Buffer }) => Promise<{ value: string }>;
  default?: {
    extractRawText?: (input: { buffer: Buffer }) => Promise<{ value: string }>;
  };
};

// PDF reader
export async function readPdf(data: Buffer): Promise<string> {
  const loaded = (await import("pdf-parse")) as unknown as PdfModule;

  const PDFParse = loaded.PDFParse ?? loaded.default?.PDFParse;

  if (!PDFParse) {
    throw new Error("PDFParse export not found in pdf-parse module");
  }

  const parser = new PDFParse({ data: new Uint8Array(data) });

  try {
    return (await parser.getText()).text;
  } finally {
    await parser.destroy();
  }
}

// DOCX reader
export async function readDocx(data: Buffer): Promise<string> {
  const loaded = (await import("mammoth")) as unknown as DocxModule;

  const extractRawText =
    loaded.extractRawText ?? loaded.default?.extractRawText;

  if (!extractRawText) {
    throw new Error("extractRawText export not found in mammoth module");
  }

  return (await extractRawText({ buffer: data })).value;
}
