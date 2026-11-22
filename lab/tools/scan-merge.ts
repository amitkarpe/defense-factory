// Goal H M2 (#551): merge scan pages into one answer.  node lab/tools/scan-merge.ts page1.txt page2.txt ... > all.txt
// A bad page (cut short, failed, other scan, overlapping rows) stops with an error: it is never "no more findings".
import { readFileSync } from "node:fs";
import { mergeScanPages } from "../../app/src/core/oss.ts";

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("STOP: give the page files in order: node lab/tools/scan-merge.ts page1.txt page2.txt ...");
  process.exit(2);
}
try {
  process.stdout.write(mergeScanPages(files.map((f) => readFileSync(f, "utf8"))));
} catch (e) {
  console.error(`STOP: ${(e as Error).message}`);
  process.exit(1);
}
