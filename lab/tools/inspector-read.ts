// Goal E, milestone 4 (#533): the real, read-only look at what Amazon Inspector says about this lab's own image repo.
// It makes the same two reads as the bridge (`ecr describe-images` and `ecr describe-image-scan-findings`) and prints a plain summary. It writes nothing.
//   DF_LAB_PROFILE=amit DF_LAB_NAME=amit DF_LAB_ACCOUNT_FILE=... node lab/tools/inspector-read.ts
import { aws, checkAccount } from "../../bridge/aws.ts";
import { inspectorScan, REPO } from "../../bridge/containers.ts";

await checkAccount(true);
const rows = await aws<{ digest: string; pushed: string; tags: string[] | null }[]>(["ecr", "describe-images", "--repository-name", REPO,
  "--query", "imageDetails[].{digest:imageDigest,pushed:imagePushedAt,tags:imageTags}"]);
console.log(`Inspector read of ${REPO}: ${rows.length} image(s)`);
for (const row of rows) for (const tag of row.tags ?? []) {
  const s = await inspectorScan(tag, row.digest, row.pushed);
  console.log(`- ${tag}: ${s.scanned ? `${s.total} findings (critical ${s.counts.CRITICAL}, high ${s.counts.HIGH}, medium ${s.counts.MEDIUM}, low ${s.counts.LOW}, other ${s.counts.UNKNOWN}), ${s.os || "OS not read"}` : `COULD NOT BE SCANNED: ${s.error}`}`);
  for (const p of s.packages.slice(0, 5)) console.log(`    ${p.worst.padEnd(8)} ${p.name} ${p.installed} -> ${p.fixed || "no fixed version"} (${p.cves?.slice(0, 2).join(", ")})`);
}
