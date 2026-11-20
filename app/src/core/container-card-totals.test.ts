// Goal E (#533): the Containers card's tiles count BOTH sources. An image Trivy reads as clean, but Inspector finds a hole in or cannot scan,
// is not "0 vulnerabilities" and not "all scanned".
import { test } from "node:test";
import assert from "node:assert/strict";
import { containersFacts } from "../../../console/web/src/modules/operations/containers.ts";
import { readInspector } from "./inspector-images.ts";
import type { ImageScan } from "./containers.ts";

const none = (tag: string): ImageScan => ({ tag, digest: "d", pushed: "2026-01-01T00:00:00Z", source: "Trivy", os: "Amazon Linux 2023", scanned: true, counts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 }, total: 0, packages: [] });
const hit = (tag: string): ImageScan => ({ ...readInspector({ imageScanStatus: { status: "ACTIVE" }, imageScanFindings: { enhancedFindings: [{ severity: "CRITICAL", status: "ACTIVE", packageVulnerabilityDetails: { vulnerabilityId: "CVE-1", vulnerablePackages: [{ name: "zlib", version: "1", fixedInVersion: "2" }] } }] } }, tag, "sha256:aaaa", "2026-01-01T00:00:00Z") });
const lost = (tag: string): ImageScan => readInspector({ imageScanStatus: { status: "ACTIVE" }, imageScanFindings: {} }, tag, "sha256:bbbb", "2026-01-01T00:00:00Z");

test("a finding or a failed scan of the second source shows in the tiles, not only in its own panel", () => {
  const p = { checked: true, repo: "r", images: [none("a-old"), none("b-current")], inspector: [hit("a-old"), lost("b-current")], offers: [], due: { overdue: false } } as never;
  const tile = (id: string) => containersFacts(p, new Date("2026-01-02T00:00:00Z")).tiles.find((t) => t.id === id)!;
  assert.equal(tile("open").value, "1");
  assert.equal(tile("open").tone, "danger");
  assert.match(tile("open").note ?? "", /1 image could not be scanned/);
});

test("with no second source the tiles are what Trivy read", () => {
  const p = { checked: true, repo: "r", images: [none("a-old")], offers: [], due: { overdue: false } } as never;
  const t = containersFacts(p, new Date("2026-01-02T00:00:00Z")).tiles.find((x) => x.id === "open")!;
  assert.equal(t.value, "0");
  assert.match(t.note ?? "", /0 critical in all/);
});
