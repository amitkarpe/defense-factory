// The Operations tab's cost and tidy-up card (Goal 10), and the proof page of one approved tidy-up.
// The page reads the lab account. It deletes only this project's own leftovers. The rest is a list for the owner.

import { useCallback, useEffect, useRef, useState } from "react";
import { labCostCheck, labCostJob, labCosts, labTidy, type CostJob, type Costs, type ShownWaste, opsMode, proofMode, lostContact, pollWait } from "../backend.ts";
import { saved, tidyOutcome, usd, wasteLabel, type TidyProof, type TidyResult } from "../core/costs.ts";
import { Button, Card, PHONE, Pill, when } from "../ui.tsx";
import { OriginPill } from "./Other.tsx";
import { plural } from "../core/plural.ts";

const STATUS: Record<TidyResult["status"], string> = {
  waiting: "⏳ Waiting", deleting: "⚙️ Deleting", deleted: "✅ Deleted", failed: "⚠️ Did not complete", unknown: "🙋 Unknown. A person checks", "not-started": "⏸️ Not started",
};
const cost = (w: { monthly: number; upTo?: boolean }) => `${w.upTo ? "up to " : ""}${usd(w.monthly)} a month`;

function Row({ w, testid }: { w: ShownWaste; testid: string }) {
  return (
    <li data-testid={testid} data-kind={w.kind} data-name={w.name} data-monthly={w.monthly} className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-surface-2 px-4 py-3">
      <span><b>{w.name}</b> <span className="text-muted">· {wasteLabel(w.kind)}{w.size ? ` · ${w.size} GiB${w.type ? ` ${w.type}` : ""}` : ""}{w.created ? ` · since ${when(w.created)}` : ""}</span></span>
      <b className="tabular">{cost(w)}</b>
    </li>
  );
}

export function CostTidy({ onLedger, onOpenProof }: { onLedger: () => void; onOpenProof: (p: TidyProof) => void }) {
  const [now, setNow] = useState<Costs | null>(null);
  const [problem, setProblem] = useState("");
  const [job, setJob] = useState<CostJob | null>(null);
  const [checking, setChecking] = useState(false);
  const following = useRef("");
  /** False once this tab is gone: a follower stops reading then (the work goes on in the bridge) and a new tab starts its own. */
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(() => labCosts().then((c) => { setNow(c); return c; }, (e: Error) => { setProblem(e.message); return null; }), []);

  /** Follows one tidy-up until it is done. The work goes on in the bridge even if the page loses it. */
  const follow = useCallback(async (id: string) => {
    if (following.current === id) return;
    following.current = id;
    let misses = 0;
    for (;;) {
      await new Promise((r) => setTimeout(r, pollWait(misses)));
      if (!alive.current) return;
      try {
        const j = await labCostJob(id);
        if (!alive.current) return;
        misses = 0;
        setJob(j);
        if (j.state === "done") break;
      } catch (e) {
        if (lostContact(++misses)) { setProblem(`The page lost contact with the work. Look in Audit before doing anything else. (${(e as Error).message})`); break; }
      }
    }
    following.current = "";
    await load();
    onLedger();
  }, [load, onLedger]);

  useEffect(() => { void load().then((c) => { if (c?.job) { setJob({ state: "running", results: [], entryId: "" }); void follow(c.job.id); } }); }, [load, follow]);

  async function check() {
    setProblem(""); setChecking(true); setJob(null);
    try { setNow(await labCostCheck()); onLedger(); } catch (e) { setProblem((e as Error).message); }
    setChecking(false);
  }
  async function tidy() {
    setProblem("");
    try { const { jobId } = await labTidy(now!.set!); setJob({ state: "running", results: [], entryId: "" }); void follow(jobId); }
    catch (e) { setProblem((e as Error).message); void load(); }
  }

  const running = job?.state === "running";
  const mine = now?.mine ?? [], others = now?.others ?? [];
  return (
    <Card data-testid="costs" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-4xl leading-none" aria-hidden="true">💰</span>
          <div>
            <b className="text-2xl">Cost and tidy-up</b>
            <p className="text-muted">What costs money for nothing: unused disks, snapshots, stopped servers, addresses.</p>
          </div>
        </div>
        <OriginPill mode={opsMode()} />
      </div>

      {!now && !problem && <p className="text-muted">Reading…</p>}
      {now && !now.checked && <p data-testid="cost-summary" className="text-2xl font-bold">No cost check yet.</p>}
      {now?.checked && <p data-testid="cost-summary" data-total={now.total} data-mine={mine.length} data-mine-total={now.mineTotal} className="text-2xl font-bold">{now.summary}</p>}

      {now && (
        <dl data-testid="cost-rhythm" className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="text-muted">Last check</dt><dd data-testid="cost-last" className="tabular font-bold">{now.at ? when(now.at) : "None yet"}</dd>
          <dt className="text-muted">Next check due</dt><dd data-testid="cost-due" data-overdue={String(now.due.overdue)} className="tabular font-bold">{now.due.overdue ? "Now" : when(now.due.at)}</dd>
          <dt className="text-muted">Rhythm</dt><dd className="font-bold">Every 7 days. A check is one click and changes nothing. A delete always waits for Approve.</dd>
        </dl>
      )}

      {running && (
        <div data-testid="cost-running" className="flex flex-col gap-2 rounded-2xl bg-brand-soft p-4">
          <b>🧹 Tidying up. One at a time. Then {opsMode() === "MOCK" ? "the sample is read back" : "AWS is read back"}.</b>
          {job?.results.map((r) => <span key={`${r.kind}|${r.name}`} data-testid="cost-result" data-kind={r.kind} data-status={r.status}>{r.name}: {STATUS[r.status]}{r.note && r.status !== "deleted" ? `. ${r.note}` : ""}</span>)}
        </div>
      )}
      {!running && job?.outcome && (
        <div data-testid="cost-done" data-ok={String(!!job.ok)} className={`flex flex-col gap-2 rounded-2xl p-4 ${job.ok ? "bg-ok-bg" : "bg-warn-bg"}`}>
          <b className={job.ok ? "text-ok" : "text-warn"}>{job.outcome}</b>
          {job.results.map((r) => <span key={`${r.kind}|${r.name}`} data-testid="cost-result" data-kind={r.kind} data-status={r.status}>{r.name}: {STATUS[r.status]}{r.note && r.status !== "deleted" ? `. ${r.note}` : ""}</span>)}
          {job.proof && <Button className="self-start" data-testid="cost-proof-open" onClick={() => onOpenProof(job.proof!)}>Open proof</Button>}
        </div>
      )}

      {now?.checked && !running && (
        <>
          <div className="flex flex-col gap-2">
            <b className="text-xl">This project's leftovers</b>
            {mine.length === 0 ? <p data-testid="cost-mine-clean" className="text-ok">None. This project left nothing behind.</p>
              : <ul className="flex flex-col gap-2">{mine.map((w) => <Row key={`${w.kind}|${w.name}|${w.created}`} w={w} testid="cost-mine" />)}</ul>}
          </div>
          <div className="flex flex-col gap-2">
            <b className="text-xl">Other work: a list for the owner</b>
            {others.length === 0 ? <p className="text-muted">Nothing of other work looks unused.</p> : (
              <>
                <p className="text-sm text-muted">Not this project's. The page shows them and changes nothing there: {cost({ monthly: now.othersTotal ?? 0, upTo: true })}. The same list, with the identifiers, is in a file on this Mac: <code>{now.listFile}</code></p>
                <ul data-testid="cost-others" className="flex flex-col gap-2">{others.map((w) => <Row key={`${w.kind}|${w.name}|${w.created}`} w={w} testid="cost-other" />)}</ul>
              </>
            )}
          </div>
          <div data-testid="cost-gaps" className="flex flex-col gap-1 text-sm">
            <b>No owner tag or no project tag</b>
            <span className="text-muted">{(now.gaps ?? []).map((g) => `${g.missing} of ${g.of} ${g.kind}`).join(" · ")}. Such a resource has no owner to ask.</span>
          </div>
        </>
      )}

      {now && !running && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {now.checked && mine.length > 0 && now.fresh && (
              <Button variant="go" size="lg" data-testid="cost-approve" onClick={() => void tidy()}>✅ Approve: delete {plural(mine.length, "leftover")}, save {usd(now.mineTotal ?? 0)} a month</Button>
            )}
            <Button data-testid="cost-check" disabled={checking} onClick={() => void check()}>{checking ? "Checking…" : "🔍 Check now"}</Button>
            {now.lastProof && !job?.proof && <Button variant="quiet" data-testid="cost-last-proof" onClick={() => onOpenProof(now.lastProof!)}>Open the last proof</Button>}
          </div>
          {now.checked && mine.length > 0 && !now.fresh && <p data-testid="cost-stale" className="text-sm text-muted">The last check is more than an hour old. Check again, then approve.</p>}
          {now.checked && mine.length > 0 && now.fresh && <p className="text-sm text-muted">Approve covers exactly these leftovers. Each one carries this project's tag; that is checked again right before the delete. A delete cannot be taken back.</p>}
          <p className="text-sm text-muted">Dollar amounts are AWS list prices for this Region. A snapshot costs at most the amount shown.</p>
        </div>
      )}
      {problem && <p data-testid="cost-problem" className="text-crit">⚠️ {problem}</p>}
    </Card>
  );
}

/** The proof of one approved tidy-up: what was deleted, what AWS says after, the money saved each month, and who approved. */
export function TidyProofPage({ proof, onBack }: { proof: TidyProof; onBack: () => void }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="no-print flex flex-wrap gap-3">
        <Button onClick={onBack}>← Back</Button>
        <Button onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
      <Card data-testid="cost-proof" className="print-plain flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-muted">Defense Factory</p>
            <h2 className="text-4xl font-bold leading-tight">Proof of the tidy-up</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2"><OriginPill mode={proofMode(proof)} approval={proof.approval} /></div>
        </div>
        <p data-testid="cost-proof-outcome" className="text-2xl font-bold">{tidyOutcome(proof)}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          <dt className="text-muted">Saved</dt><dd data-testid="cost-proof-saved" data-saved={saved(proof)} className="font-bold">up to {usd(saved(proof))} a month</dd>
          <dt className="text-muted">Approved by</dt><dd data-testid="cost-proof-approver" className="font-bold">{proof.approver}</dd>
          <dt className="text-muted">Done by</dt><dd className="font-bold">{proof.doer}</dd>
          <dt className="text-muted">Checked by</dt><dd className="font-bold">{proof.reviewer}</dd>
          <dt className="text-muted">Approved</dt><dd className="tabular font-bold">{when(proof.startedAt)}</dd>
          <dt className="text-muted">Finished</dt><dd className="tabular font-bold">{when(proof.finishedAt)}</dd>
        </dl>
        <table className={`w-full text-left ${PHONE.table}`}>
          <thead className={PHONE.head}><tr className="text-sm text-muted"><th className="py-1">Leftover</th><th>What</th><th>A month</th><th>Result</th></tr></thead>
          <tbody className={PHONE.body}>
            {proof.results.map((r) => (
              <tr key={`${r.kind}|${r.name}`} data-testid="cost-proof-row" data-kind={r.kind} data-status={r.status} className={`border-t border-line align-top ${PHONE.row}`}>
                <td className={`py-2 pr-4 font-bold ${PHONE.cell}`}>{r.name}</td><td data-label="What" className={PHONE.cell}>{wasteLabel(r.kind)}{r.size ? ` · ${r.size} GiB` : ""}</td><td data-label="A month" className={`tabular pr-4 ${PHONE.cell}`}>{usd(r.monthly)}</td>
                <td data-label="Result" className={PHONE.cell}>{STATUS[r.status]}{r.note && r.status !== "deleted" ? `. ${r.note}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-sm text-muted">Only resources with this project's tag were deleted. Other work was listed, not changed. <Pill className="bg-surface-2 text-muted">A delete cannot be taken back</Pill></p>
      </Card>
    </div>
  );
}
