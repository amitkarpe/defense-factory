// The pilot inventory server (pilot-inventory-plugin.mjs): loopback only, one file, no other path, never cached.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_PILOT_BYTES, pilotHandler, pilotPlugin } from "./pilot-inventory-plugin.mjs";

const dir = mkdtempSync(join(tmpdir(), "df-pilot-"));
const file = join(dir, "inventory.json");
writeFileSync(file, '{"servers":[]}');

/** Runs the handler with a fake request and response. */
function call(env, { url = "/pilot-inventory.json", method = "GET", ip = "127.0.0.1" } = {}) {
  const out = { status: 0, headers: {}, body: "", nexted: false };
  const res = { statusCode: 0, setHeader: (k, v) => { out.headers[k.toLowerCase()] = v; }, end: (b) => { out.status = res.statusCode; out.body = String(b); } };
  pilotHandler(env)({ url, method, socket: { remoteAddress: ip } }, res, () => { out.nexted = true; });
  return out;
}

test("it serves the file named by the variable, as JSON that is never cached", () => {
  const r = call({ DF_PILOT_INVENTORY: file });
  assert.equal(r.status, 200);
  assert.equal(r.body, '{"servers":[]}');
  assert.match(r.headers["content-type"], /^application\/json/);
  assert.equal(r.headers["cache-control"], "no-store");
  assert.equal(r.headers["x-content-type-options"], "nosniff");
  assert.equal(call({ DF_PILOT_INVENTORY: file }, { url: "/pilot-inventory.json?x=1" }).status, 200);
});

test("every other path goes on to the page, and the path of the file is never taken from the request", () => {
  assert.equal(call({ DF_PILOT_INVENTORY: file }, { url: "/" }).nexted, true);
  assert.equal(call({ DF_PILOT_INVENTORY: file }, { url: "/pilot-inventory.json/../../etc/passwd" }).nexted, true);
  assert.equal(call({ DF_PILOT_INVENTORY: file }, { url: "/pilot-inventory.json?file=/etc/passwd" }).body, '{"servers":[]}');
});

test("not loopback, and not GET: refused", () => {
  assert.equal(call({ DF_PILOT_INVENTORY: file }, { ip: "192.168.1.20" }).status, 403);
  assert.equal(call({ DF_PILOT_INVENTORY: file }, { ip: "" }).status, 403);
  assert.equal(call({ DF_PILOT_INVENTORY: file }, { ip: "::1" }).status, 200);
  assert.equal(call({ DF_PILOT_INVENTORY: file }, { method: "POST" }).status, 405);
});

test("no variable is a 404; a missing file, a folder and a large file fail, with no path in the message", () => {
  assert.equal(call({}).status, 404);
  for (const [path, status] of [[join(dir, "missing.json"), 422], [dir, 422]]) {
    const r = call({ DF_PILOT_INVENTORY: path });
    assert.equal(r.status, status);
    assert.equal(r.body.includes(dir), false);
  }
  const big = join(dir, "big.json");
  writeFileSync(big, "x".repeat(MAX_PILOT_BYTES + 1));
  assert.equal(call({ DF_PILOT_INVENTORY: big }).status, 413);
});

test("the plugin stops at start-up when the variable is not set", () => {
  assert.throws(() => pilotPlugin({}).configResolved(), /Set DF_PILOT_INVENTORY/);
  assert.doesNotThrow(() => pilotPlugin({ DF_PILOT_INVENTORY: file }).configResolved());
});

test("the hooks add the handler and return nothing (Vite would call a returned function as a later hook)", () => {
  const added = [];
  const server = { middlewares: { use: (fn) => { added.push(fn); return () => { throw new Error("must not be called"); }; } } };
  const plugin = pilotPlugin({ DF_PILOT_INVENTORY: file });
  assert.equal(plugin.configureServer(server), undefined);
  assert.equal(plugin.configurePreviewServer(server), undefined);
  assert.equal(added.length, 2);
});
