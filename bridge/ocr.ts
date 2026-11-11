// Reads the text of a scanned PDF (Goal 18) with the text recognition that is built into macOS.
// Local: the PDF and its text never leave this Mac. The PDF is untrusted input: it is only drawn and looked at,
// the size, the pages and the time are bounded, and only plain text comes back.

import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TOOL = join(import.meta.dirname, "ocr.swift");
export const MAX_SCAN_BYTES = 5 * 1024 * 1024;
const MAX_TEXT = 256 * 1024;

export class OcrRefusal extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function run(cmd: string, args: string[], ms: number): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: ms, maxBuffer: 4 * 1024 * 1024, env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: process.env.HOME ?? "" } },
      (error, stdout, stderr) => resolve({ ok: !error, out: String(stdout), err: String(stderr) }));
  });
}

let built: Promise<string> | undefined;

/** The reader, compiled once for this bridge (about 10 seconds the first time). */
async function tool(): Promise<string> {
  built ??= (async () => {
    const bin = join(await mkdtemp(join(tmpdir(), "defense-factory-ocr-")), "ocr");
    const r = await run("swiftc", ["-O", "-o", bin, TOOL], 240_000);
    if (!r.ok) throw new OcrRefusal(501, "This Mac cannot read scans: the Swift tools are not installed.");
    return bin;
  })();
  try { return await built; } catch (e) { built = undefined; throw e; }
}

/** The text of a scanned PDF, page by page. `data` is the PDF as base64. */
export async function readScan(body: { name?: unknown; data?: unknown }): Promise<{ text: string; pages: number; skipped: number; seconds: number }> {
  if (process.platform !== "darwin") throw new OcrRefusal(501, "Scans are read on a Mac only.");
  const data = typeof body.data === "string" ? body.data : "";
  if (!data || data.length > MAX_SCAN_BYTES * 1.4) throw new OcrRefusal(413, "The scan is larger than 5 MB.");
  const bytes = Buffer.from(data, "base64");
  if (bytes.length > MAX_SCAN_BYTES) throw new OcrRefusal(413, "The scan is larger than 5 MB.");
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new OcrRefusal(400, "This is not a PDF.");
  const began = Date.now();
  const bin = await tool();
  const dir = await mkdtemp(join(tmpdir(), "defense-factory-scan-"));
  try {
    const file = join(dir, "scan.pdf");
    await writeFile(file, bytes, { mode: 0o600 });
    const r = await run(bin, [file], 120_000);
    if (!r.ok) throw new OcrRefusal(422, "The scan could not be read.");
    const pages = r.out.split("\f").map((p) => p.trim());
    const last = /^#skipped (\d+)$/.exec(pages[pages.length - 1] ?? "");
    if (last) pages.pop();
    const text = pages.filter(Boolean).join("\n\n").slice(0, MAX_TEXT);
    return { text, pages: pages.length, skipped: last ? Number(last[1]) : 0, seconds: Math.round((Date.now() - began) / 1000) };
  } finally { await rm(dir, { recursive: true, force: true }); }
}
