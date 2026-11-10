import { useMemo, useRef, useState } from "react";
import { MAX_BYTES, mergeAdvisories, parseAdvisory, type ParseResult } from "../core/advisory.ts";
import { countServers, matchAdvisory, type FixGroup, type MatchResult, type Server } from "../core/match.ts";
import { makePlan, runPlan, type FixProvider, type TargetResult } from "../core/run.ts";
import { addEntry, summarize, updateEntry, type LedgerEntry, type Proof, type Store } from "../core/ledger.ts";
import { SAMPLE_ADVISORY_CSV, SAMPLE_FILE_NAME } from "../data/sample.ts";
import { Button, Card, Check, UrgencyChip, cn } from "../ui.tsx";

type Step = "drop" | "review" | "running" | "done" | "declined";
const REASONS = ["Not now", "Wrong servers", "Already handled"];
/** Sample runs pause briefly. A real scanner needs two to three minutes between checks. */
const SAMPLE_PAUSE_MS = 700;

interface Props {
  servers: Server[];
  provider: () => FixProvider;
  store: Store;
  onLedger: (entries: LedgerEntry[]) => void;
  onOpenProof: (proof: Proof) => void;
  onGoAudit: () => void;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function Security({ servers, provider, store, onLedger, onOpenProof, onGoAudit }: Props) {
  const [step, setStep] = useState<Step>("drop");
  const [files, setFiles] = useState<string[]>([]);
  const [parsed, setParsed] = useState<ParseResult>({ items: [], problems: [] });
  const [match, setMatch] = useState<MatchResult>({ groups: [], needsPerson: [], notHere: [] });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [openWhy, setOpenWhy] = useState<Set<string>>(new Set());
  const [declining, setDeclining] = useState(false);
  const [results, setResults] = useState<TargetResult[]>([]);
  const [proof, setProof] = useState<Proof | null>(null);
  const [reason, setReason] = useState("");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const chosen = useMemo(() => match.groups.filter((g) => picked.has(g.id)), [match, picked]);
  const serverCount = countServers(chosen);

  function load(inputs: { name: string; text: string }[], extraProblems: string[] = []) {
    const result = mergeAdvisories(inputs.map((f) => parseAdvisory(f.text, f.name)));
    result.problems.unshift(...extraProblems);
    const m = matchAdvisory(result.items, servers);
    const names = inputs.map((f) => f.name);
    setFiles(names);
    setParsed(result);
    setMatch(m);
    setPicked(new Set(m.groups.map((g) => g.id)));
    setOpenWhy(new Set());
    setDeclining(false);
    setStep("review");
    onLedger(addEntry(store, {
      kind: "drop", mode: provider().mode,
      what: names.join(", ") || "No readable file",
      outcome: `${plural(result.items.length, "item")} read, ${plural(countServers(m.groups), "server")} affected`,
    }));
  }

  async function readFiles(list: FileList | null) {
    if (!list?.length) return;
    const inputs: { name: string; text: string }[] = [];
    const tooBig: string[] = [];
    for (const file of Array.from(list)) {
      if (file.size > MAX_BYTES) tooBig.push(`${file.name}: the file is larger than 256 KB`);
      else inputs.push({ name: file.name, text: await file.text() });
    }
    load(inputs, tooBig);
  }

  function toggle(set: Set<string>, id: string): Set<string> {
    const next = new Set(set);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  }

  async function approve() {
    const plan = await makePlan(files, chosen);
    const entries = addEntry(store, {
      kind: "approved", mode: provider().mode,
      what: `${chosen.map((g) => `${g.pkg} → ${g.fixedVersion}`).join(", ")} on ${plural(serverCount, "server")}`,
      outcome: "Started",
    });
    const entryId = entries[0].id;
    onLedger(entries);
    setResults([]);
    setStep("running");
    const final = await runPlan(plan, provider(), { pauseMs: SAMPLE_PAUSE_MS, onUpdate: setResults });
    const sum = summarize(final);
    const done: Proof = {
      plan, results: final, finishedAt: new Date().toISOString(),
      openItems: [...sum.open, ...match.needsPerson.map((p) => `${p.server}: ${p.pkg}. ${p.reason}`)],
    };
    setProof(done);
    onLedger(updateEntry(store, entryId, {
      outcome: sum.fixed === sum.total ? `${sum.fixed} of ${sum.total} servers fixed and checked` : `${sum.fixed} of ${sum.total} servers fixed. ${plural(sum.total - sum.fixed, "server")} need a person`,
      proof: done,
    }));
    setStep("done");
  }

  function decline(why: string) {
    setReason(why);
    onLedger(addEntry(store, {
      kind: "declined", mode: provider().mode,
      what: `${plural(serverCount, "server")} from ${files.join(", ")}`,
      outcome: `Nothing ran. Reason: ${why}`,
    }));
    setStep("declined");
  }

  if (step === "drop") {
    return (
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void readFiles(e.dataTransfer.files); }}
        className={cn("flex flex-col items-center gap-4 rounded-3xl border-4 border-dashed bg-surface px-6 py-14 text-center transition-colors",
          over ? "border-go bg-brand-soft" : "border-line")}>
        <div className="text-6xl leading-none" aria-hidden="true">📄</div>
        <h2 className="text-3xl font-bold">Drop security files here</h2>
        <p className="text-muted">CSV or JSON. Many files at once is fine.</p>
        <input ref={input} id="advisory-files" type="file" multiple accept=".csv,.json,text/csv,application/json" className="hidden"
          onChange={(e) => { void readFiles(e.target.files); e.target.value = ""; }} />
        <div className="flex flex-wrap justify-center gap-3">
          <Button variant="go" size="lg" onClick={() => load([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }])}>Use the sample file</Button>
          <Button size="lg" onClick={() => input.current?.click()}>Choose files</Button>
        </div>
      </div>
    );
  }

  if (step === "review") {
    const nothing = match.groups.length === 0;
    return (
      <div className="flex flex-col gap-5">
        <div>
          <h2 className="text-4xl font-bold leading-tight">
            {nothing ? "Nothing to fix automatically" : `${plural(countServers(match.groups), "server")} need${countServers(match.groups) === 1 ? "s" : ""} a fix`}
          </h2>
          <p className="text-muted">From {files.join(", ") || "your files"}. {nothing ? "" : "Everything safe is already ticked."}</p>
        </div>

        {!nothing && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">Select:</span>
            <Button size="sm" onClick={() => setPicked(new Set(match.groups.map((g) => g.id)))}>All</Button>
            {match.groups.some((g) => g.urgency === "urgent") &&
              <Button size="sm" onClick={() => setPicked(new Set(match.groups.filter((g) => g.urgency === "urgent").map((g) => g.id)))}>Urgent only</Button>}
            <Button size="sm" onClick={() => setPicked(new Set())}>None</Button>
          </div>
        )}

        {match.groups.map((g) => <GroupCard key={g.id} group={g} checked={picked.has(g.id)} open={openWhy.has(g.id)}
          onCheck={() => setPicked((s) => toggle(s, g.id))} onWhy={() => setOpenWhy((s) => toggle(s, g.id))} />)}

        {match.needsPerson.length > 0 && (
          <div className="rounded-3xl bg-warn-bg p-5 text-warn">
            <p className="font-bold">🙋 Needs a person. Not part of this fix.</p>
            <ul className="mt-1">
              {match.needsPerson.map((p) => <li key={`${p.server}-${p.pkg}`}>{p.server}: {p.pkg}. {p.reason}</li>)}
            </ul>
          </div>
        )}

        {(match.notHere.length > 0 || parsed.problems.length > 0) && (
          <details className="text-muted">
            <summary className="cursor-pointer">
              {[match.notHere.length ? `${plural(match.notHere.length, "package")} not in your lab` : "",
                parsed.problems.length ? `${plural(parsed.problems.length, "row")} could not be read` : ""].filter(Boolean).join(" · ")}
            </summary>
            <ul className="mt-2 list-disc pl-6 text-sm">
              {match.notHere.map((p) => <li key={p}>Not installed anywhere: {p}</li>)}
              {parsed.problems.map((p, i) => <li key={i}>{p}</li>)}
            </ul>
          </details>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          {!nothing && (
            <Button variant="go" size="lg" disabled={serverCount === 0} onClick={() => void approve()}>
              {serverCount === 0 ? "Tick at least one group" : `Approve fix on ${plural(serverCount, "server")}`}
            </Button>
          )}
          {!nothing && <Button size="lg" onClick={() => setDeclining(true)}>Decline</Button>}
          <Button variant="quiet" onClick={() => setStep("drop")}>Other files</Button>
        </div>
        {declining && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold">Why?</span>
            {REASONS.map((r) => <Button key={r} onClick={() => decline(r)}>{r}</Button>)}
            <Button variant="quiet" onClick={() => setDeclining(false)}>Cancel</Button>
          </div>
        )}
      </div>
    );
  }

  if (step === "running") {
    const done = results.filter((r) => r.status === "fixed" || r.status === "not-fixed" || r.status === "needs-person").length;
    const pct = results.length ? Math.round((done / results.length) * 100) : 0;
    return (
      <div className="flex flex-col gap-5" aria-live="polite">
        <div>
          <h2 className="text-4xl font-bold leading-tight">Fixing…</h2>
          <p className="text-muted">Each server is fixed once, then checked again up to three times.</p>
        </div>
        <div className="h-4 overflow-hidden rounded-full border border-line bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-go transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
        <ul className="flex flex-col gap-2">
          {results.map((r) => (
            <li key={`${r.server}-${r.pkg}`} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
              <span className="min-w-0"><b>{r.server}</b> <span className="text-muted">{r.pkg} → {r.fixedVersion}</span></span>
              <span className="tabular whitespace-nowrap text-sm font-bold">{statusText(r)}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (step === "declined") {
    return (
      <div className="flex flex-col gap-5">
        <Card className="border-2">
          <h2 className="text-3xl font-bold">🛑 Declined. Nothing ran.</h2>
          <p className="mt-1 text-muted">Reason saved: {reason}.</p>
        </Card>
        <div className="flex flex-wrap gap-3">
          <Button onClick={onGoAudit}>See it in Audit</Button>
          <Button onClick={() => setStep("drop")}>Start again</Button>
        </div>
      </div>
    );
  }

  const sum = summarize(results);
  const allFixed = sum.fixed === sum.total;
  return (
    <div className="flex flex-col gap-5">
      <div className={cn("rounded-3xl p-6", allFixed ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn")}>
        <h2 className="text-3xl font-bold">{allFixed ? "✅ Fixed and checked again" : "⚠️ Partly fixed"}</h2>
        <p className="mt-1 text-xl">{sum.fixed} of {plural(sum.total, "server")} {sum.fixed === 1 ? "is" : "are"} on the safe version.</p>
      </div>
      {proof && proof.openItems.length > 0 && (
        <div className="rounded-3xl bg-warn-bg p-5 text-warn">
          <p className="font-bold">🙋 Still open</p>
          <ul className="mt-1">{proof.openItems.map((o) => <li key={o}>{o}</li>)}</ul>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {proof && <Button variant="go" size="lg" onClick={() => onOpenProof(proof)}>Open the proof page</Button>}
        <Button size="lg" onClick={onGoAudit}>See it in Audit</Button>
        <Button variant="quiet" onClick={() => setStep("drop")}>Start again</Button>
      </div>
    </div>
  );
}

function statusText(r: TargetResult): string {
  switch (r.status) {
    case "waiting": return "⏳ Waiting";
    case "applying": return "🩹 Fixing";
    case "checking": return r.checks ? `🔁 Check ${r.checks} of 3` : "🔁 Checking";
    case "fixed": return "✅ Fixed";
    case "not-fixed": return "⚠️ Not fixed";
    case "needs-person": return "🙋 Needs a person";
  }
}

function GroupCard({ group, checked, open, onCheck, onWhy }: { group: FixGroup; checked: boolean; open: boolean; onCheck: () => void; onWhy: () => void }) {
  return (
    <div className={cn("rounded-3xl border-2 bg-surface p-5 transition-colors", checked ? "border-go" : "border-line")}>
      <div className="flex items-center gap-4">
        <Check checked={checked} onChange={onCheck} label={`Include ${group.pkg} ${group.fixedVersion}`} />
        <button type="button" onClick={onCheck} className="min-w-0 flex-1 text-left">
          <span className="block text-2xl font-bold">{group.pkg} → {group.fixedVersion}</span>
          <span className="block text-muted">{plural(group.servers.length, "server")}</span>
        </button>
        <UrgencyChip urgency={group.urgency} />
      </div>
      <div className="mt-2 pl-12">
        <Button variant="quiet" size="sm" aria-expanded={open} onClick={onWhy}>{open ? "Hide why" : "Why?"}</Button>
        {open && (
          <div className="mt-2 rounded-2xl bg-surface-2 p-4 text-base">
            <p>💡 {group.why}</p>
            <p className="mt-2 text-sm text-muted">Servers: {group.servers.map((s) => s.name).join(", ")}</p>
            <p className="text-sm text-muted">{group.cves.join(", ")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
