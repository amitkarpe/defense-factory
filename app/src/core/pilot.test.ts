// The pilot inventory (docs/discovery/pilot-plan.md, option A): sample mode answers the four questions from a person's table,
// with no bridge, no AWS call and no AI reader. An inventory that cannot be read is never an empty one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseAdvisory } from "./advisory.ts";
import { parseInventory, inventoryLabel, MAX_INVENTORY_BYTES, MAX_INVENTORY_PACKAGES, MAX_INVENTORY_SERVERS } from "./inventory.ts";
import { readLedger, type Store } from "./ledger.ts";
import type { FixProvider } from "./run.ts";
import { loadPilot, sampleBackend } from "../backend.ts";

const EXAMPLE = readFileSync(new URL("../../../lab/pilot/pilot-inventory.example.json", import.meta.url), "utf8");
const ADVISORY = readFileSync(new URL("../../../lab/pilot/advisory-pilot-example.csv", import.meta.url), "utf8");
const quick = (): FixProvider => ({ mode: "MOCK", apply: async () => "applied", check: async () => "fixed" });
const memoryStore = (): Store => { const d = new Map<string, string>(); return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => { d.set(k, v); }, removeItem: (k) => { d.delete(k); } }; };
const rows = async (inv: ReturnType<typeof parseInventory>, csv = ADVISORY) => {
  const a = await sampleBackend(inv.servers, quick, memoryStore(), inv).drop([{ name: "notice.csv", text: csv }], [], ["notice.csv"]);
  return { a, by: new Map(a.answers![0].rows.map((r) => [r.name, r])) };
};

test("the example file reads whole: four servers, two register entries, no problem", () => {
  const inv = parseInventory(EXAMPLE);
  assert.deepEqual(inv.problems, []);
  assert.equal(inv.servers.length, 4);
  assert.equal(inv.register?.products.length, 2);
  assert.equal(inventoryLabel(inv), "Pilot inventory: 4 servers, 2 register entries");
  assert.equal(inv.servers.find((s) => s.name === "pilot-app-1")?.packages.find((p) => p.name === "lodash")?.via, "npm");
});

test("a pilot drop gives the four answers from the inventory only, and a one-source row is a person's", async () => {
  const { a, by } = await rows(parseInventory(EXAMPLE));
  assert.equal(by.get("openssl")?.outcome, "fix");
  assert.match(by.get("openssl")!.appliesTo, /pilot-web-1, pilot-web-2/); // pilot-app-1 is already on 3.0.9
  assert.equal(by.get("Confluence")?.outcome, "hosted");
  assert.equal(by.get("log4j-core")?.outcome, "not-ours");
  assert.equal(by.get("kernel")?.outcome, "person"); // a restart window is a person's
  assert.equal(by.get("GitLab")?.outcome, "person"); // ours, below the fixed version, no fixed command
  assert.equal(by.get("curl")?.outcome, "person"); // installed above the fixed version, but the notice is the only source of it (#99)
  assert.match(by.get("curl")!.appliesTo, /One source only/);
  assert.equal(a.register, true);
  assert.deepEqual(a.match.notHere, []); // every row has an answer
  assert.ok(a.match.groups.every((g) => g.servers.every((s) => s.name.startsWith("pilot-")))); // never an invented server
  assert.equal(a.match.groups.some((g) => g.servers.some((s) => s.name.startsWith("lab-"))), false);
});

test("installed and scanner-silent is never safe on the notice's own fixed version, even when the installed one is above it (#99)", async () => {
  for (const inv of [parseInventory(EXAMPLE), parseInventory(JSON.stringify({ servers: JSON.parse(EXAMPLE).servers }))]) {
    const none = (await rows(inv, "CVE,Package,Fixed version,Severity,Title\nCVE-2023-38545,curl,0,High,x\n")).by.get("curl");
    assert.equal(none?.outcome, "person"); // no fixed version in the notice: one source only
    assert.match(none!.appliesTo, /One source only/);
    const above = (await rows(inv, "CVE,Package,Fixed version,Severity,Title\nCVE-2023-38545,curl,9.0.0,High,x\n")).by.get("curl");
    assert.equal(above?.outcome, "fix"); // installed 8.5.0 is below 9.0.0: a fix group, not safe
    const low = (await rows(inv, "CVE,Package,Fixed version,Severity,Title\nCVE-2023-38545,curl,0.0.1,High,x\n")).by.get("curl");
    assert.equal(low?.outcome, "person"); // a notice that lies low ("fixed in 0.0.1") closes nothing
    assert.match(low!.appliesTo, /One source only\. The notice says it is fixed in 0\.0\.1/);
  }
});

test("a file that is not a table is 'Could not read', and a person's: the AI reader is off", async () => {
  const inv = parseInventory(EXAMPLE);
  const a = await sampleBackend(inv.servers, quick, memoryStore(), inv).drop([{ name: "mail.txt", text: "Please patch OpenSSL, it is urgent. CVE-2022-3602" }], [], ["mail.txt"]);
  assert.match(a.problems.join(" "), /read in the lab only/);
  assert.equal(a.answers![0].rows[0].outcome, "person");
  assert.equal(a.answers![0].rows.some((r) => r.outcome === "safe" || r.outcome === "not-ours"), false);
});

test("an inventory with no register never says 'hosted' or 'not ours'", async () => {
  const noRegister = parseInventory(JSON.stringify({ servers: JSON.parse(EXAMPLE).servers }));
  assert.equal(noRegister.register, null);
  const { by } = await rows(noRegister);
  assert.equal(by.get("Confluence")?.outcome, "person");
  assert.equal(by.get("log4j-core")?.outcome, "person");
  assert.match(by.get("log4j-core")!.appliesTo, /no product register/);
  assert.equal(by.get("openssl")?.outcome, "fix");
  assert.equal(by.get("curl")?.outcome, "person"); // installed and above the fixed version, but one source only
});

test("a package that is in the register and also on a server is answered by the register, not called 'not ours'", async () => {
  const inv = parseInventory(JSON.stringify({ servers: [{ name: "s1", packages: [{ name: "nginx", version: "1.24.0" }] }],
    register: { products: [{ name: "nginx", patchedBy: "vendor", owner: "Web team", note: "" }] } }));
  const { by } = await rows(inv, "cve,package,fixed_version,severity,title\nCVE-2024-0001,nginx,1.20.0,High,x\n");
  assert.notEqual(by.get("nginx")?.outcome, "not-ours");
});

test("bad inventory files are refused or trimmed, and each reason is said", () => {
  assert.match(parseInventory("{not json").problems[0], /not valid JSON/);
  assert.match(parseInventory("[]").problems[0], /must be a JSON object/);
  assert.match(parseInventory("{}").problems[0], /no "servers" list/);
  assert.match(parseInventory("x".repeat(MAX_INVENTORY_BYTES + 1)).problems[0], /larger than 256 KB/);
  const none = parseInventory(JSON.stringify({ servers: [{ name: "!!", packages: [] }] }));
  assert.equal(none.servers.length, 0);
  assert.match(none.problems.join(" "), /no usable server/);
  const mixed = parseInventory(JSON.stringify({ servers: [
    { name: "a", packages: [{ name: "openssl", version: "3.0.5", via: "rubbish" }, { name: "bad name", version: "1" }, { name: "curl" }] },
    { name: "A", packages: [] }, { name: "b" }] }));
  assert.deepEqual(mixed.servers.map((s) => s.name), ["a", "b"]);
  assert.deepEqual(mixed.servers[0].packages, [{ name: "openssl", version: "3.0.5" }]); // an unknown "via" is dropped, not trusted
  assert.equal(mixed.problems.filter((p) => /left out/.test(p)).length, 2);
  assert.ok(mixed.problems.some((p) => /^A: |listed twice/.test(p)));
  const twice = parseInventory(JSON.stringify({ servers: [{ name: "s", packages: [{ name: "kernel", version: "5.15.148" }, { name: "Kernel", version: "5.15.150" }] }] }));
  assert.deepEqual(twice.servers[0].packages, [{ name: "kernel", version: "5.15.148" }]); // never a guess about which version counts
  assert.ok(twice.problems.some((p) => /Kernel is listed twice/.test(p)));
  assert.ok(mixed.problems.some((p) => /no "packages" list/.test(p)));
});

test("the caps hold: servers, packages, and a register that is not usable", () => {
  const many = parseInventory(JSON.stringify({ servers: Array.from({ length: MAX_INVENTORY_SERVERS + 5 }, (_, i) => ({ name: `s${i}`, packages: [] })) }));
  assert.equal(many.servers.length, MAX_INVENTORY_SERVERS);
  assert.ok(many.problems.some((p) => /first 200 servers/.test(p)));
  const big = parseInventory(JSON.stringify({ servers: [{ name: "s", packages: Array.from({ length: MAX_INVENTORY_PACKAGES + 3 }, (_, i) => ({ name: `p${i}`, version: "1.0" })) }] }));
  assert.equal(big.servers[0].packages.length, MAX_INVENTORY_PACKAGES);
  const badRegister = parseInventory(JSON.stringify({ servers: [{ name: "s", packages: [] }], register: { products: "no" } }));
  assert.equal(badRegister.register, null);
  assert.ok(badRegister.problems.some((p) => /^Register:/.test(p)));
});

test("an inventory that cannot be read refuses the drop: it is never replaced by an empty one", async () => {
  const dead = { servers: [], register: null, problems: ["The pilot inventory file cannot be read: it is not valid JSON. Fix the file and reload."] };
  const store = memoryStore();
  // The same advisory on an empty server list would have called every package "not ours".
  await assert.rejects(sampleBackend([], quick, store, dead).drop([{ name: "n.csv", text: ADVISORY }], [], ["n.csv"]), /cannot be read: it is not valid JSON/);
  assert.deepEqual(readLedger(store), []); // and it wrote no log line
});

test("loadPilot: none, the page itself, a good file, and every way a file can fail", async () => {
  const reply = (status: number, body: string, type = "application/json; charset=utf-8") => (async () => new Response(body, { status, headers: { "content-type": type } })) as unknown as typeof fetch;
  assert.equal(await loadPilot(reply(404, "{}")), null);
  assert.equal(await loadPilot(reply(200, "<!doctype html>", "text/html")), null); // the plain dev server answers with the page
  assert.equal(await loadPilot((async () => { throw new Error("offline"); }) as unknown as typeof fetch), null);
  const good = await loadPilot(reply(200, EXAMPLE));
  assert.equal(good?.servers.length, 4);
  for (const [status, body, why] of [[422, JSON.stringify({ error: "The file named by DF_PILOT_INVENTORY cannot be read." }), /named by DF_PILOT_INVENTORY cannot be read/],
    [413, JSON.stringify({ error: "The inventory file is larger than 256 KB." }), /larger than 256 KB/], [500, "oops", /server answered 500/], [200, "{broken", /not valid JSON/]] as const) {
    const bad = await loadPilot(reply(status, body));
    assert.equal(bad?.servers.length, 0, `${status} must fail closed`);
    assert.match(bad!.problems[0], /^The pilot inventory file cannot be read: /);
    assert.match(bad!.problems[0], why);
    assert.match(bad!.problems[0], /Fix the file and reload\.$/);
  }
});

test("the advisory example reads as six rows", () => {
  assert.equal(parseAdvisory(ADVISORY, "a.csv").items.length, 6);
});
