// Goal AF (#630): one page on this computer about YOUR servers, read-only. Start it with ./watch-my-servers.sh.
// There is no change route at all. Your profile is used for two calls (who am I, take the read-only role); every other
// call is made as that role (lab/watch-role.yaml). It needs no lab stack, no sign-in pool and no installed packages.

import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname } from "node:path";
import { fixesByCve } from "../app/src/core/affected.ts";
import { feedStaleDays } from "../app/src/core/alas.ts";
import { answers, html, myServer, turnedAway, type MyServer, type Page, type Read } from "../app/src/core/mine.ts";
import { loadAlas } from "./alas.ts";

const ROLE = "defense-factory-watch";
const PORT = Number(process.env.DF_WATCH_PORT || 4430);
const CONFIG = process.env.DF_WATCH_CONFIG || `${homedir()}/.config/defense-factory/watch`;
/** The most servers one reading covers. More than this is said, never silently cut. */
const MOST = 100;

const stop = (why: string): never => { console.error(`STOP: ${why}`); process.exit(1); };

interface Config { profile: string; region: string; account: string }
function config(): Config {
  const example = "profile=your-aws-profile\\nregion=ap-southeast-1\\naccount=your 12-digit account number";
  let text = "";
  try { text = readFileSync(CONFIG, "utf8"); } catch { stop(`There is no configuration file ${CONFIG}. Make it (it stays outside Git):\n  mkdir -p ${dirname(CONFIG)}; printf '${example}\\n' > ${CONFIG}`); }
  const at = new Map(text.split("\n").map((l) => l.split("=").map((s) => s.trim()) as [string, string]));
  const want = (key: string, shape: RegExp): string => {
    const value = at.get(key) ?? "";
    return shape.test(value) ? value : stop(`${CONFIG} needs a line ${key}=… ${value ? "(the one there is not a valid value)" : ""}`);
  };
  return { profile: want("profile", /^[\w.@-]{1,64}$/), region: want("region", /^[a-z]{2}(-[a-z]+)+-\d$/), account: want("account", /^\d{12}$/) };
}

const cfg = config();

function aws(args: string[], env: NodeJS.ProcessEnv): Promise<any> {
  return new Promise((resolve, reject) => {
    execFile(process.env.DF_AWS_COMMAND || "aws", [...args, "--region", cfg.region, "--output", "json", "--no-cli-pager"], { timeout: 60_000, maxBuffer: 32 * 1024 * 1024, env }, (err, stdout, stderr) => {
      // Only AWS's short error code goes on: its sentences name accounts and resources.
      if (err) return reject(new Error(/\((\w+)\)/.exec(String(stderr))?.[1] ?? ((err as NodeJS.ErrnoException).code === "ENOENT" ? "the AWS command line is not installed" : "no error code")));
      try { resolve(stdout.trim() ? JSON.parse(stdout) : null); } catch { reject(new Error("an answer that could not be read")); }
    });
  });
}

/** The environment that works as the read-only role. The keys stay in memory. */
async function roleEnv(): Promise<NodeJS.ProcessEnv> {
  const who = await aws(["sts", "get-caller-identity", "--query", "Account", "--profile", cfg.profile], process.env)
    .catch((e: Error) => { throw new Error(`The profile ${cfg.profile} could not sign in to AWS (${e.message}).`); });
  // Thrown, not stopped: a sign-in that ran out while the page is open must not end the page.
  if (who !== cfg.account) throw new Error(`The profile ${cfg.profile} signs in to a different account than the one in ${CONFIG}. Nothing was read.`);
  const keys = await aws(["sts", "assume-role", "--role-arn", `arn:aws:iam::${cfg.account}:role/${ROLE}`, "--role-session-name", ROLE, "--duration-seconds", "900",
    "--query", "Credentials.[AccessKeyId,SecretAccessKey,SessionToken]", "--profile", cfg.profile], process.env)
    .catch((e: Error) => { throw new Error(`The read-only role ${ROLE} could not be taken (${e.message}). Create it once:\n  aws cloudformation deploy --stack-name defense-factory-watch-role --template-file lab/watch-role.yaml --capabilities CAPABILITY_NAMED_IAM --profile ${cfg.profile} --region ${cfg.region}`); }) as string[];
  const env: NodeJS.ProcessEnv = { ...process.env, AWS_ACCESS_KEY_ID: keys[0], AWS_SECRET_ACCESS_KEY: keys[1], AWS_SESSION_TOKEN: keys[2] };
  delete env.AWS_PROFILE;
  delete env.AWS_DEFAULT_PROFILE;
  return env;
}

/** Every page of one server's package inventory. Undefined when AWS did not answer. */
async function inventory(id: string, env: NodeJS.ProcessEnv): Promise<Read["inventory"]> {
  const entries: unknown[] = [];
  let token = "", takenAt: string | undefined;
  try {
    for (let page = 0; page < 200; page++) {
      const got = await aws(["ssm", "list-inventory-entries", "--instance-id", id, "--type-name", "AWS:Application", "--max-results", "50", ...(token ? ["--next-token", token] : [])], env);
      entries.push(...(got.Entries ?? []));
      takenAt ??= got.CaptureTime;
      token = got.NextToken ?? "";
      if (!token) return { takenAt, entries };
    }
  } catch (e) { console.error(`inventory read failed: ${(e as Error).message}`); }
  // A list that stopped half way is no list: a package that is not in it may still be installed.
  return undefined;
}

async function read(): Promise<{ readAt: string; servers: MyServer[]; note?: string }> {
  const env = await roleEnv();
  const rows = (await aws(["ec2", "describe-instances", "--filters", "Name=instance-state-name,Values=pending,running,stopping,stopped",
    "--query", "Reservations[].Instances[].[InstanceId,State.Name,Tags[?Key==`Name`]|[0].Value]"], env) ?? []) as [string, string, string | null][];
  const managed = (await aws(["ssm", "describe-instance-information", "--query", "InstanceInformationList[].[InstanceId,PingStatus,PlatformName,PlatformVersion]"], env) ?? []) as [string, string, string | null, string | null][];
  const info = new Map(managed.map(([id, ping, platform, version]) => [id, { ping, platform: `${platform ?? "not known"} ${version ?? ""}`.trim() }]));
  // Sorted by identifier (never shown), so that two servers with one name keep their numbers from one reading to the next.
  const some = rows.sort(([a], [b]) => a.localeCompare(b)).slice(0, MOST);
  const names = new Set<string>();
  const named = some.map(([id, power, tag]) => {
    const plain = (tag ?? "").replace(/[^\x20-\x7e]/g, "?").trim().slice(0, 60) || "server without a name";
    let name = plain;
    for (let n = 2; names.has(name); n++) name = `${plain} (${n})`;
    names.add(name);
    return { id, seen: { name, power, info: info.get(id) } as Read };
  });
  const servers: MyServer[] = [];
  // Five at a time: one server is about ten reads.
  for (let i = 0; i < named.length; i += 5) {
    servers.push(...await Promise.all(named.slice(i, i + 5).map(async ({ id, seen }) => {
      if (seen.power === "running" && seen.info?.ping === "Online") seen.inventory = await inventory(id, env);
      return myServer(seen);
    })));
  }
  return {
    readAt: new Date().toISOString(),
    servers: servers.sort((a, b) => a.name.localeCompare(b.name)),
    ...(rows.length > MOST ? { note: `${rows.length} servers were found; only the first ${MOST} are shown and answered for.` } : {}),
  };
}

function answered(held: Awaited<ReturnType<typeof read>>, asked: string | null): Page {
  const page: Page = { ...held, region: cfg.region };
  if (asked === null) return page;
  const cve = asked.trim().toUpperCase();
  if (!/^CVE-\d{4}-\d{4,7}$/.test(cve)) return { ...page, cve: asked.slice(0, 40), refused: "That is not a CVE number (it looks like CVE-2024-6387)." };
  const feed = loadAlas();
  if (!feed || feedStaleDays(feed) !== undefined) return { ...page, cve, refused: "The Amazon Linux advisory file is missing or old, so no answer is given. Run lab/tools/alas-refresh.sh --force, then ask again." };
  return { ...page, cve, rows: answers(held.servers, cve, fixesByCve(feed.index).get(cve), feed.advisory) };
}

console.log(`Reading the servers of this account in ${cfg.region} (read-only) ...`);
let held = await read().catch((e: Error) => stop(e.message));
const unread = held.servers.filter((s) => !s.list);
console.log(`${held.servers.length} servers: ${held.servers.length - unread.length} with their packages read, ${unread.length} that cannot be answered for.`);
for (const s of unread) console.log(`  ${s.name}: ${s.why}`);
if (held.note) console.log(held.note);

if (process.argv.includes("--check")) process.exit(0);

let reading: Promise<unknown> | undefined;
createServer((req, res) => {
  void (async () => {
    const send = (status: number, type: string, body: string) => {
      res.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store", "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" });
      res.end(body);
    };
    const no = turnedAway(req.method, req.headers.host, PORT);
    if (no) return send(no.status, "text/plain", `${no.text}\n`);
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname !== "/") return send(404, "text/plain", "There is no such page.\n");
    if (url.searchParams.has("again")) {
      // One reading at a time, however often it is asked.
      reading ??= read().then((now) => { held = now; }).finally(() => { reading = undefined; });
      try { await reading; } catch (e) {
        console.error((e as Error).message);
        return send(502, "text/plain", "AWS did not answer. Nothing new was read.\n");
      }
    }
    try {
      send(200, "text/html", html(answered(held, url.searchParams.get("cve"))));
    } catch (e) {
      console.error(`the page could not be made: ${(e as Error).message}`);
      send(500, "text/plain", "No answer could be made. Nothing is shown as clean.\n");
    }
  })();
}).on("error", (e: NodeJS.ErrnoException) => stop(e.code === "EADDRINUSE" ? `Port ${PORT} is in use. Pick another: DF_WATCH_PORT=4500 ./watch-my-servers.sh` : e.message))
  .listen(PORT, "127.0.0.1", () => console.log(`\nOpen  http://127.0.0.1:${PORT}/\nStop it with Ctrl-C.`));
