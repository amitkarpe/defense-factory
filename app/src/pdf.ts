// Reads the text of a PDF notice, in the browser. The PDF is untrusted input:
// nothing in it runs, the size and the page count are bounded, and only its text leaves this file.

export const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_PAGES = 30;

/** A PDF that is read on purpose not at all, with the reason for the page. */
export class PdfRefusal extends Error {}

export const isPdf = (file: File) => /\.pdf$/i.test(file.name) || file.type === "application/pdf";

export async function pdfText(file: File): Promise<string> {
  // Loaded only when a PDF arrives, so the page stays small.
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), enableXfa: false, stopAtErrors: true });
  try {
    const doc = await task.promise;
    // A longer PDF is refused, not cut: a CVE on a later page must never be lost (Codex P1 on PR 33).
    if (doc.numPages > MAX_PAGES) throw new PdfRefusal(`the PDF has ${doc.numPages} pages, more than ${MAX_PAGES}. A person reads it, or splits it`);
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      let text = "";
      for (const item of content.items) if ("str" in item) text += item.str + (item.hasEOL ? "\n" : "");
      pages.push(text);
    }
    return pages.join("\n\n").trim();
  } finally { await task.destroy(); }
}
