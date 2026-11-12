// The Operations tab's Functions card (Goal 13). It reads this lab's own Lambda functions: the runtime, and the libraries inside the code (Trivy, and OSV as the second source).
// Other functions of the account are counted and never touched. A function that could not be scanned says so: it is never shown as clean.

import { useCallback, useEffect, useRef, useState } from "react";
import { labFunctionCheck, labFunctionFix, labFunctionJob, labFunctions, opsMode, type FunctionJob, type Functions, lostContact, pollWait } from "../backend.ts";
import { resultWord, type FixResult, type FnScan, type FunctionProof, type LibRow } from "../core/functions.ts";
import { plural } from "../core/plural.ts";
import { Button, Card, when } from "../ui.tsx";
import { OriginPill } from "./Other.tsx";

function Row({ f }: { f: FnScan }) {
  const lines = f.libs.length;
  return (
    <li data-testid="function-item" data-name={f.name} data-scanned={String(f.scanned)} data-status={f.status} data-libs={lines} className="flex flex-col gap-1 rounded-2xl bg-surface-2 px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span><b>{f.name}</b> <span className="text-muted">· {f.runtime || "runtime not read"} · changed {when(f.lastModified)} · code <span title="The first 12 characters of the code hash">{f.codeSha}</span></span></span>
        <b data-testid="function-runtime" className={f.status === "deprecated" ? "text-warn" : ""}>
          {f.status === "deprecated" ? `Runtime past support since ${f.since}` : f.status === "supported" ? "Runtime supported" : "Runtime not judged (not an all-clear)"}
        </b>
      </div>
      {!f.scanned && <span className="text-sm text-crit">Could not be scanned. This is not an all-clear. {f.error}</span>}
      {f.scanned && lines === 0 && <span data-testid="function-libs" className="text-sm text-muted">{!f.osvOk ? "Trivy found none; OSV did not answer for every library (not an all-clear)." : f.layers ? `No known vulnerability in the function's own libraries, but it uses ${plural(f.layers, "layer")} and layers are not scanned (not an all-clear).` : "No known vulnerability in the libraries, in Trivy or in OSV."}</span>}
      {f.scanned && lines > 0 && (
        <ul className="flex flex-col gap-0.5 text-sm">
          {f.libs.map((l) => <li key={l.name} data-testid="function-lib" data-name={l.name}>{l.name} <span className="text-muted">{l.installed}</span> · {plural(l.count, "finding")} · fixed in <span className="tabular">{l.trivyFixed || "?"}</span> (Trivy), <span className="tabular">{l.osvFixed || "?"}</span> (OSV)</li>)}
        </ul>
      )}
    </li>
  );
}

const STATUS: Record<FixResult["status"], string> = { waiting: "waiting", working: "working", done: "changed", failed: "not fixed", unknown: "unclear", "not-started": "not started" };
const STATE: Record<LibRow["state"], string> = { fixed: "Fixed", gone: "Not in the new code (not proof)", "one-source": "Only one source (not proof)", "not-fixed": "Not fixed", unread: "Not read" };

function Proof({ proof, outcome }: { proof: FunctionProof; outcome?: string }) {
  return (
    <div data-testid="function-proof" className="flex flex-col gap-3 rounded-2xl bg-surface-2 p-4">
      <b className="text-lg">Proof of the last fix</b>
      {outcome && <p data-testid="function-proof-outcome" className="font-bold">{outcome}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        <dt className="text-muted">Approved by</dt><dd data-testid="function-proof-approver" className="font-bold">{proof.approver}</dd>
        <dt className="text-muted">Done by</dt><dd className="font-bold">{proof.doer}</dd>
        <dt className="text-muted">Checked by</dt><dd className="font-bold">{proof.reviewer}</dd>
        <dt className="text-muted">Finished</dt><dd className="tabular font-bold">{when(proof.finishedAt)}</dd>
      </dl>
      {proof.functions.map((f) => (
        <div key={f.name} data-testid="function-proof-item" data-name={f.name} className="flex flex-col gap-1">
          <span><b>{f.name}</b> <span className="text-muted">· code {f.oldSha} → {f.newSha} · {f.left} known vulnerabilities left · {f.feed}</span></span>
          {f.runtime && (
            <span data-testid="function-proof-runtime" data-state={f.runtime.state}>
              Runtime: was {f.runtime.was}, AWS says {f.runtime.now || "-"}, the function says it runs Python {f.runtime.inside || "-"} · <b className={f.runtime.state === "fixed" ? "text-ok" : "text-warn"}>{f.runtime.state === "fixed" ? "Fixed" : f.runtime.state === "unread" ? "Not read" : "Not fixed"}</b>
            </span>
          )}
          {f.libs.length > 0 && (
            <table className="w-full text-left text-sm">
              <thead><tr className="text-muted"><th>Library</th><th>Was</th><th>Now</th><th>The function says</th><th>Trivy fixed in</th><th>OSV fixed in</th><th>State</th></tr></thead>
              <tbody>
                {f.libs.map((r) => (
                  <tr key={r.name} data-testid="function-proof-row" data-name={r.name} data-state={r.state} className="border-t border-line">
                    <td>{r.name}</td><td className="tabular">{r.was}</td><td className="tabular">{r.now || "-"}</td><td className="tabular">{r.inside || "-"}</td><td className="tabular">{r.trivy || "-"}</td><td className="tabular">{r.osv || "-"}</td>
                    <td className={r.state === "fixed" ? "text-ok" : "text-warn"}>{STATE[r.state]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  );
}

export function LambdaFunctions({ onLedger }: { onLedger: () => void }) {
  const [now, setNow] = useState<Functions | null>(null);
  const [problem, setProblem] = useState("");
  const [checking, setChecking] = useState(false);
  const [job, setJob] = useState<FunctionJob | null>(null);
  const following = useRef("");
  /** False once this tab is gone: a follower stops reading then (the work goes on in the bridge) and a new tab starts its own. */
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(() => labFunctions().then((c) => { setNow(c); return c; }, (e: Error) => { setProblem(e.message); return null; }), []);

  const follow = useCallback(async (id: string) => {
    if (following.current === id) return;
    following.current = id;
    setChecking(true);
    let misses = 0, error = "";
    for (;;) {
      await new Promise((r) => setTimeout(r, pollWait(misses)));
      if (!alive.current) return;
      try {
        const j = await labFunctionJob(id);
        if (!alive.current) return;
        misses = 0;
        setJob(j);
        if (j.state === "done") { error = j.error ?? ""; break; }
      } catch (e) {
        if (lostContact(++misses)) { error = `The page lost contact with the check. Look in Audit before doing anything else. (${(e as Error).message})`; break; }
      }
    }
    following.current = "";
    setChecking(false);
    if (error) setProblem(error);
    await load();
    onLedger();
  }, [load, onLedger]);

  useEffect(() => { void load().then((c) => { if (c?.job) void follow(c.job.id); }); }, [load, follow]);

  async function check() {
    setProblem("");
    setChecking(true); // at once: an Approve from an older check must not be pressable while this one starts
    try { const { jobId } = await labFunctionCheck(); setJob({ state: "running", kind: "check" }); void follow(jobId); } catch (e) { setChecking(false); setProblem((e as Error).message); }
  }
  async function fix() {
    setProblem("");
    try {
      const { jobId } = await labFunctionFix(now!.set!);
      setJob({ state: "running", kind: "fix", results: offers.map((o) => ({ name: o.name, status: "waiting", note: "" })) });
      void follow(jobId);
    } catch (e) { setProblem((e as Error).message); }
  }

  const fns = now?.functions ?? [];
  const offers = now?.offers ?? [];
  const proof = job?.proof ?? now?.proof;
  return (
    <Card data-testid="functions" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-4xl leading-none" aria-hidden="true">λ</span>
          <div>
            <b className="text-2xl">Functions</b>
            <p className="text-muted">Which Lambda functions of this lab run an old runtime or hold a vulnerable library.</p>
          </div>
        </div>
        <OriginPill mode={opsMode()} />
      </div>

      {!now && !problem && <p className="text-muted">Reading…</p>}
      {now && !now.checked && <p data-testid="function-summary" className="text-2xl font-bold">No function check yet.</p>}
      {now?.checked && <p data-testid="function-summary" data-functions={fns.length} data-others={now.otherFunctions ?? 0} className="text-2xl font-bold">{now.summary}</p>}

      {now && (
        <dl data-testid="function-rhythm" className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="text-muted">Last check</dt><dd data-testid="function-last" className="tabular font-bold">{now.at ? when(now.at) : "None yet"}</dd>
          <dt className="text-muted">Next check due</dt><dd data-testid="function-due" data-overdue={String(now.due.overdue)} className="tabular font-bold">{now.due.overdue ? "Now" : when(now.due.at)}</dd>
          <dt className="text-muted">Scope</dt><dd className="font-bold">This lab's own functions only. Other functions are counted, never touched.</dd>
          <dt className="text-muted">Scanners</dt><dd className="font-bold">Trivy is the scanner. OSV is the second check.</dd>
          <dt className="text-muted">Limit</dt><dd data-testid="function-limit" className="font-bold">Only the function's own code ($LATEST) is read. Layers and older published versions are not scanned. A library fix is for Python functions only.</dd>
        </dl>
      )}

      {now?.checked && (fns.length === 0
        ? <p data-testid="function-none" className="text-muted">This lab has no sample functions yet. <code>lab/lab.sh functions plant</code> makes two.</p>
        : <ul className="flex flex-col gap-2">{fns.map((f) => <Row key={f.name} f={f} />)}</ul>)}

      {checking && job?.kind === "fix" && (
        <div data-testid="function-running" className="flex flex-col gap-2 rounded-2xl bg-brand-soft p-4">
          <b>⚙️ Fixing. One function at a time. Then AWS is read back, the function is run, and the new code is scanned and checked with OSV.</b>
          {job.results?.map((r) => <span key={r.name} data-testid="function-result" data-name={r.name} data-status={r.status}>{r.name}: {r.status === "done" ? resultWord(r, job.proof?.functions.find((x) => x.name === r.name)) : STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</span>)}
        </div>
      )}
      {!checking && job?.kind === "fix" && job.outcome && (
        <div data-testid="function-done" data-ok={String(!!job.ok)} className={`flex flex-col gap-2 rounded-2xl p-4 ${job.ok ? "bg-ok-bg" : "bg-warn-bg"}`}>
          <b className={job.ok ? "text-ok" : "text-warn"}>{job.outcome}</b>
          {job.results?.map((r) => <span key={r.name} data-testid="function-result" data-name={r.name} data-status={r.status}>{r.name}: {r.status === "done" ? resultWord(r, job.proof?.functions.find((x) => x.name === r.name)) : STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</span>)}
        </div>
      )}

      {now?.checked && offers.length > 0 && (
        <div className="flex flex-col gap-2">
          {now.fresh && (
            <Button variant="go" size="lg" data-testid="function-approve" disabled={checking} onClick={() => void fix()}>
              ✅ Approve: fix {plural(offers.length, "function")}
            </Button>
          )}
          {!now.fresh && <p data-testid="function-stale" className="text-sm text-muted">The last check is more than an hour old. Check again, then approve.</p>}
          {now.fresh && <p className="text-sm text-muted">Approve covers {offers.map((o) => o.name).join(", ")}: an old runtime moves to {now.target}, a library with a finding moves to its newest release, which can be a major change (a new zip of the same code). One function at a time, on this lab's own functions only. Then AWS is read back, the function runs and says its own versions, and Trivy and OSV look at the new code.</p>}
        </div>
      )}
      {proof && <Proof proof={proof} outcome={job?.proof ? job.outcome : undefined} />}

      <div className="flex flex-wrap items-center gap-3">
        <Button data-testid="function-check" disabled={checking} onClick={() => void check()}>{checking ? "Scanning…" : "🔍 Check now"}</Button>
      </div>
      {problem && <p data-testid="function-problem" className="text-crit">⚠️ {problem}</p>}
    </Card>
  );
}
