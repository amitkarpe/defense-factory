// Goal E, milestone 3 (#533): the bridge's approved "proposal" writes ONE text file per image into ONE DF-owned folder, adds ONE line to the log
// (the older lines are byte for byte the same), and calls AWS only to read who the account is. A fake `aws` counts every call.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { baseOs, type ImageScan } from "./containers.ts";

const root = mkdtempSync(join(tmpdir(), "df-propose-"));
const calls = join(root, "aws-calls");
mkdirSync(join(root, "bin"));
writeFileSync(join(root, "bin", "aws"), `#!/bin/sh\necho "$*" >> "${calls}"\ncase "$*" in *get-caller-identity*) echo '"123456789012"';; *) exit 1;; esac\n`);
chmodSync(join(root, "bin", "aws"), 0o755);
writeFileSync(join(root, "account"), "123456789012\n");
Object.assign(process.env, {
  DF_AWS_COMMAND: join(root, "bin", "aws"), DF_LAB_ACCOUNT_FILE: join(root, "account"), DF_BRIDGE_ROLE: "off",
  DF_CONTAINERS_DIR: join(root, "containers"), DF_LEDGER_FILE: join(root, "ledger.jsonl"), DF_PROPOSALS_DIR: join(root, "proposals"),
});
const BASE = "2023.12.20261109.0";
const zero = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 };
const scan = (tag: string, os: string): ImageScan => ({ tag, digest: "abcdef012345", pushed: "2026-01-25T00:00:00Z", os, scanned: true, counts: { ...zero, CRITICAL: 2 }, total: 2,
  packages: [{ name: "openssl-libs", installed: "3.0.1-1", fixed: "3.0.8-1", count: 2, worst: "CRITICAL", cves: ["CVE-2026-0001", "CVE-2026-0002"] }] });
mkdirSync(join(root, "containers"));
writeFileSync(join(root, "containers", "last-check.json"), JSON.stringify({ at: new Date().toISOString(), repo: true, otherRepos: 0, base: BASE, images: [scan("a-old", "Amazon Linux 2"), scan("b-current", baseOs(BASE))] }));

const callsMade = (): string[] => { try { return readFileSync(calls, "utf8").trim().split("\n"); } catch { return []; } };

test("the card offers one proposal per image, and the approval covers exactly that list", async () => {
  const { containersNow } = await import("../../../bridge/containers.ts");
  const now = await containersNow();
  assert.deepEqual((now as { proposals: { tag: string; kind: string }[] }).proposals.map((p) => `${p.tag}:${p.kind}`).sort(), ["a-old:base-bump", "b-current:package-upgrade"]);
  assert.match((now as { proposalSet: string }).proposalSet, /^[0-9a-f]{64}$/);
});

test("a changed list is refused and nothing is written; the right list writes one file per image and one log line, and no AWS write", async () => {
  const { containersNow, startContainerPropose, ContainerRefusal, PROPOSALS } = await import("../../../bridge/containers.ts");
  const ledger = await import("../../../bridge/ledger.ts");
  ledger.record({ kind: "container-check", mode: "LAB", who: "t", approval: "TEST", what: "older line", outcome: "x" });
  const before = readFileSync(ledger.LEDGER_FILE);
  await assert.rejects(startContainerPropose({ set: "not the list" }, "Sample Manager", "TEST"), (e: unknown) => e instanceof ContainerRefusal && e.status === 409);
  await assert.rejects(startContainerPropose({}, "Sample Manager", "TEST"), ContainerRefusal);
  assert.equal(readdirSync(root).includes("proposals"), false, "a refused approval writes nothing");
  assert.equal(readFileSync(ledger.LEDGER_FILE).length, before.length, "a refused approval adds no log line");

  const { proposalSet } = (await containersNow()) as { proposalSet: string };
  const done = await startContainerPropose({ set: proposalSet }, "Sample Manager", "TEST");
  assert.equal(done.files.length, 2);
  assert.deepEqual(readdirSync(PROPOSALS).sort(), done.files.map((f: string) => f.split("/").pop()!).sort());
  assert.ok(done.files.every((f: string) => f.startsWith(`${PROPOSALS}/`)), "every file is inside the proposals folder");
  const text = readFileSync(done.files[0], "utf8");
  assert.match(text, /did NOT push this/);
  assert.match(text, /REAL: read from the lab account/);

  // The log: the older lines are byte for byte the same (hash), and exactly one line was added.
  const after = readFileSync(ledger.LEDGER_FILE);
  assert.equal(createHash("sha256").update(after.subarray(0, before.length)).digest("hex"), createHash("sha256").update(before).digest("hex"));
  const added = after.subarray(before.length).toString().trim().split("\n");
  assert.equal(added.length, 1);
  const entry = (JSON.parse(added[0]) as { entry: { kind: string; outcome: string; approval: string } }).entry;
  assert.equal(entry.kind, "container-proposal");
  assert.match(entry.outcome, /Nothing was pushed, no pull request was opened, and no other repository was written/);

  // AWS: only "who is the account" was asked. No ecr, no write, no push of any kind.
  const made = callsMade();
  assert.ok(made.length > 0 && made.every((c) => /^sts get-caller-identity/.test(c)), `only reads of the account: ${made.join(" | ")}`);
});

/** A module copy of its own (the check is read from the file once per copy). */
const load = (q: string): Promise<typeof import("../../../bridge/containers.ts")> => import(`../../../bridge/containers.ts?${q}`);
const writeCheck = (fixed: string) => writeFileSync(join(root, "containers", "last-check.json"), JSON.stringify({ at: new Date().toISOString(), repo: true, otherRepos: 0, base: BASE,
  images: [scan("a-old", "Amazon Linux 2"), { ...scan("b-current", baseOs(BASE)), packages: [{ ...scan("x", "").packages[0], fixed }] }] }));

test("the approval is bound to the proposed package versions: a rescan that changes a fixed version is a changed list", async () => {
  writeCheck("3.0.8-1");
  const one = await load("first");
  const { proposalSet: first } = (await one.containersNow()) as { proposalSet: string };
  writeCheck("3.0.9-1"); // same image, same tag, same kind, same candidate: only the version in the proposed line differs
  const { containersNow, startContainerPropose, ContainerRefusal } = await load("second");
  const { proposalSet: second } = (await containersNow()) as { proposalSet: string };
  assert.notEqual(first, second);
  await assert.rejects(startContainerPropose({ set: first }, "Sample Manager", "TEST"), (e: unknown) => e instanceof ContainerRefusal && e.status === 409);
});

test("a write that fails half way keeps nothing: all files or none", async () => {
  const { containersNow, startContainerPropose, ContainerRefusal, PROPOSALS } = await load("third");
  const { rmSync } = await import("node:fs");
  writeCheck("3.0.8-1");
  const names = readdirSync(PROPOSALS).sort(); // two files from the earlier test
  assert.equal(names.length, 2);
  rmSync(PROPOSALS, { recursive: true });
  mkdirSync(join(PROPOSALS, names[1], "keep"), { recursive: true }); // the second destination is a non-empty directory: its rename must fail
  const { proposalSet } = (await containersNow()) as { proposalSet: string };
  await assert.rejects(startContainerPropose({ set: proposalSet }, "Sample Manager", "TEST"), (e: unknown) => e instanceof ContainerRefusal && /Nothing was kept/.test((e as Error).message));
  assert.deepEqual(readdirSync(PROPOSALS), [names[1]], "no file of this call is left, and no temporary file");
});

test("if the log line cannot be written, the files are removed too: a change is never left without its log line", async () => {
  const { containersNow, startContainerPropose, ContainerRefusal, PROPOSALS } = await load("fourth");
  const ledger = await import("../../../bridge/ledger.ts");
  const { rmSync, chmodSync: chmod } = await import("node:fs");
  writeCheck("3.0.8-1");
  rmSync(PROPOSALS, { recursive: true, force: true });
  const { proposalSet } = (await containersNow()) as { proposalSet: string };
  chmod(ledger.LEDGER_FILE, 0o444); // the log file cannot be appended to
  try {
    await assert.rejects(startContainerPropose({ set: proposalSet }, "Sample Manager", "TEST"), ContainerRefusal);
  } finally { chmod(ledger.LEDGER_FILE, 0o600); }
  assert.deepEqual(readdirSync(PROPOSALS), [], "no proposal file and no temporary file is left");
});

test("a finding only Amazon Inspector reports still gets one proposal (Trivy read the image clean)", async () => {
  const clean = { ...scan("b-current", baseOs(BASE)), counts: { ...zero }, total: 0, packages: [] };
  const second = { ...scan("b-current", baseOs(BASE)), source: "Inspector" as const, counts: { ...zero, HIGH: 1 }, total: 1, packages: [{ ...scan("x", "").packages[0], worst: "HIGH" as const, count: 1 }] };
  writeFileSync(join(root, "containers", "last-check.json"), JSON.stringify({ at: new Date().toISOString(), repo: true, otherRepos: 0, base: BASE, images: [clean], inspector: [second] }));
  const { containersNow } = await load("fifth");
  const { proposals } = (await containersNow()) as { proposals: { tag: string; kind: string }[] };
  assert.deepEqual(proposals.map((p) => [p.tag, p.kind]), [["b-current", "package-upgrade"]]);
});

test("a candidate image is judged against its source from the same Inspector read (live, not only sample mode)", async () => {
  const { candidatesOf } = await import("./image-fix.ts");
  const mk = (tag: string, ids: string[]): ImageScan => ({ tag, digest: "d", pushed: "2026-01-01T00:00:00Z", source: "Amazon Inspector", os: "Amazon Linux 2023", scanned: true, counts: { CRITICAL: 0, HIGH: ids.length, MEDIUM: 0, LOW: 0, UNKNOWN: 0 }, total: ids.length, packages: [{ name: "zlib", version: "1", cves: ids }] } as never);
  const out = candidatesOf([mk("app-old", ["CVE-1", "CVE-2"]), mk("app-old-on-2023.9.1", ["CVE-1"]), mk("lonely-on-2023.9.1", [])]);
  assert.equal(out.length, 1); // a candidate with no source in the read is not judged
  assert.deepEqual([out[0].candidate, out[0].source, out[0].verdict], ["app-old-on-2023.9.1", "app-old", "better"]);
});
