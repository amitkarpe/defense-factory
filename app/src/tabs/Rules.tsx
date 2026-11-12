// The Operations tab's rule checks card (Goal 9), and the proof page of one approved set of rule fixes.
// Prowler reads the lab account. Fixes run only on this project's own resources. The rest is report only.

import { useCallback, useEffect, useRef, useState } from "react";
import { labRuleCheck, labRuleFix, labRuleJob, labRules, type RuleJob, type Rules, opsMode, proofMode, lostContact, pollWait } from "../backend.ts";
import { FIX, fixCountText, ruleOutcome, type FixId, type RuleFixResult, type RuleProof, type RuleSeverity } from "../core/rules.ts";
import { Button, Card, Check, PHONE, Pill, when } from "../ui.tsx";
import { OriginPill } from "./Other.tsx";
import { plural } from "../core/plural.ts";
import { isSampleProof } from "../core/sample.ts";

const STATUS: Record<RuleFixResult["status"], string> = {
  waiting: "⏳ Waiting", fixing: "⚙️ Working", fixed: "✅ Done", failed: "⚠️ Did not complete", unknown: "🙋 Unknown. A person checks", "not-started": "⏸️ Not started",
};
const SEVERITY: Record<RuleSeverity, string> = { critical: "bg-crit-bg text-crit", high: "bg-crit-bg text-crit", medium: "bg-warn-bg text-warn", low: "bg-surface-2 text-muted", info: "bg-surface-2 text-muted" };
const Severity = ({ s }: { s: RuleSeverity }) => <Pill className={SEVERITY[s]}>{s[0].toUpperCase() + s.slice(1)}</Pill>;

export function RuleChecks({ onLedger, onOpenProof }: { onLedger: () => void; onOpenProof: (p: RuleProof) => void }) {
  const [now, setNow] = useState<Rules | null>(null);
  const [problem, setProblem] = useState("");
  const [job, setJob] = useState<RuleJob | null>(null);
  const [ticked, setTicked] = useState<Partial<Record<FixId, boolean>>>({});
  const [showRest, setShowRest] = useState(false);
  const following = useRef("");
  /** False once this tab is gone: a follower stops reading then (the work goes on in the bridge) and a new tab starts its own. */
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(() => labRules().then((r) => { setNow(r); return r; }, (e: Error) => { setProblem(e.message); return null; }), []);

  /** Follows one check or one set of fixes until it is done. The work goes on in the bridge even if the page loses it. */
  const follow = useCallback(async (id: string) => {
    if (following.current === id) return;
    following.current = id;
    let misses = 0;
    for (;;) {
      await new Promise((r) => setTimeout(r, pollWait(misses, 3000)));
      if (!alive.current) return;
      try {
        const j = await labRuleJob(id);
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

  useEffect(() => { void load().then((r) => { if (r?.job) { setJob({ kind: r.job.kind, state: "running", note: "", results: [], entryId: "" }); void follow(r.job.id); } }); }, [load, follow]);

  const offers = now?.offers ?? [];
  const isTicked = (fix: FixId) => ticked[fix] ?? FIX[fix].ticked;
  const chosen = offers.filter((o) => isTicked(o.fix));

  async function start(kind: RuleJob["kind"]) {
    setProblem("");
    try {
      const { jobId } = kind === "check" ? await labRuleCheck() : await labRuleFix(now!.set!, chosen.map((o) => o.fix));
      setJob({ kind, state: "running", note: "", results: [], entryId: "" });
      void follow(jobId);
    } catch (e) { setProblem((e as Error).message); void load(); }
  }

  const running = job?.state === "running";
  const c = now?.counts;
  return (
    <Card data-testid="rules" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-4xl leading-none" aria-hidden="true">📏</span>
          <div>
            <b className="text-2xl">Rule checks</b>
            <p className="text-muted">Open ports, encryption, logging. {opsMode() === "MOCK" ? "This is a sample: the findings are invented and nothing is changed." : "Prowler reads the lab account and changes nothing."}</p>
          </div>
        </div>
        <OriginPill mode={opsMode()} />
      </div>

      {!now && !problem && <p className="text-muted">Reading…</p>}
      {now && !now.installed && <p data-testid="rule-not-installed" className="text-warn">Prowler is not installed on this Mac. Install it: <code>uv tool install --python 3.12 prowler</code></p>}
      {now && !now.checked && !running && <p data-testid="rule-summary" className="text-2xl font-bold">No rule check yet.</p>}
      {now?.checked && c && (
        <>
          <p data-testid="rule-summary" data-fail={c.fail} data-ours={c.ours} data-fixable={c.fixable} className="text-2xl font-bold">{now.summary}</p>
          <div className="flex flex-wrap gap-2 text-sm">
            <Pill className={SEVERITY.critical}>{c.critical} critical</Pill><Pill className={SEVERITY.high}>{c.high} high</Pill>
            <Pill className={SEVERITY.medium}>{c.medium} medium</Pill><Pill className={SEVERITY.low}>{c.low} low</Pill>
            <Pill className="bg-ok-bg text-ok">{c.pass} pass</Pill>
          </div>
        </>
      )}

      {now && (
        <dl data-testid="rule-rhythm" className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="text-muted">Last check</dt><dd data-testid="rule-last" className="tabular font-bold">{now.at ? `${when(now.at)} · ${Math.max(1, Math.round((now.seconds ?? 0) / 60))} minutes` : "None yet"}</dd>
          <dt className="text-muted">Next check due</dt><dd data-testid="rule-due" data-overdue={String(now.due.overdue)} className="tabular font-bold">{now.due.overdue ? "Now" : when(now.due.at)}</dd>
          <dt className="text-muted">Rhythm</dt><dd className="font-bold">Every 7 days. A check is one click. A fix always waits for Approve.</dd>
        </dl>
      )}

      {running && (
        <div data-testid="rule-running" data-kind={job?.kind} className="flex flex-col gap-2 rounded-2xl bg-brand-soft p-4">
          <b>{job?.kind === "check" ? (opsMode() === "MOCK" ? "🔍 Checking the sample account. Nothing is changed." : "🔍 Checking. Prowler reads the lab account. About five minutes. Nothing is changed.") : `⚙️ Fixing. One fix at a time. Then ${opsMode() === "MOCK" ? "the sample is checked again" : "Prowler checks again"}.`}</b>
          {job?.kind === "fix" && job.note && <span>{job.note}</span>}
          {job?.results.map((r) => <span key={`${r.fix}|${r.resource}`} data-testid={`rule-result-${r.fix}`} data-resource={r.resource} data-status={r.status}>{r.resource}: {STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</span>)}
        </div>
      )}
      {!running && job?.outcome && (
        <div data-testid="rule-done" data-kind={job.kind} data-ok={String(!!job.ok)} className={`flex flex-col gap-2 rounded-2xl p-4 ${job.ok ? "bg-ok-bg" : "bg-warn-bg"}`}>
          <b className={job.ok ? "text-ok" : "text-warn"}>{job.outcome}</b>
          {job.results.map((r) => <span key={`${r.fix}|${r.resource}`} data-testid={`rule-result-${r.fix}`} data-resource={r.resource} data-status={r.status}>{r.resource}: {STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</span>)}
          {job.proof && <Button className="self-start" data-testid="rule-proof-open" onClick={() => onOpenProof(job.proof!)}>Open proof</Button>}
        </div>
      )}

      {now?.checked && !running && (
        <>
          <div className="flex flex-col gap-2">
            <b className="text-xl">This project's resources</b>
            {offers.length === 0 && (now.person ?? []).length === 0 && <p data-testid="rule-ours-clean" className="text-ok">No failed rule on this project's resources.</p>}
            {offers.map((o) => (
              <label key={o.fix} data-testid={`rule-offer-${o.fix}`} data-targets={o.targets.length} className="flex items-start gap-3 rounded-2xl bg-surface-2 px-4 py-3">
                <Check checked={isTicked(o.fix)} onChange={(v) => setTicked({ ...ticked, [o.fix]: v })} label={o.label} />
                <span className="flex flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2"><b>{o.label}</b><Severity s={o.severity} /></span>
                  <span>{o.targets.join(", ")}</span>
                  <span className="text-sm text-muted">{o.note}</span>
                  <span className="text-sm text-muted">Rule not met: {o.rules.join("; ")}</span>
                </span>
              </label>
            ))}
            {(now.person ?? []).length > 0 && (
              <ul data-testid="rule-person" className="flex flex-col gap-1 rounded-2xl border border-line p-3 text-sm">
                <li className="font-bold">🙋 A person looks: no fix here</li>
                {now.person!.map((g) => (
                  <li key={g.rule} data-testid="rule-person-item" data-rule={g.rule} className="flex flex-wrap items-baseline justify-between gap-2">
                    <span>Rule not met: {g.title}</span><span className="text-muted">{g.severity} · {g.resources.join(", ")}{g.unseen ? " · not seen in the re-check" : ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <button type="button" data-testid="rule-rest-toggle" className="self-start text-left font-bold text-brand underline" onClick={() => setShowRest(!showRest)}>
              {showRest ? "Hide the rest of the account" : `The rest of the account: ${plural(now.restRules ?? 0, "rule")} not met. Report only`}
            </button>
            {showRest && (
              <ul data-testid="rule-rest" className="flex max-h-96 flex-col gap-1 overflow-y-auto rounded-2xl border border-line p-3 text-sm">
                <li className="text-muted">Rules that are not met on other resources. Not this project's: the page shows them and changes nothing there.</li>
                {now.rest!.map((g) => (
                  <li key={g.rule} className="flex flex-wrap items-baseline justify-between gap-2">
                    <span>{g.title}</span><span className="text-muted">{g.severity} · {g.service} · {plural(g.count, "resource")}</span>
                  </li>
                ))}
                {(now.restRules ?? 0) > now.rest!.length && <li className="text-muted">…and {(now.restRules ?? 0) - now.rest!.length} more rules.</li>}
              </ul>
            )}
          </div>
        </>
      )}

      {now && !running && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {now.checked && chosen.length > 0 && now.fresh && (
              <Button variant="go" size="lg" data-testid="rule-approve" onClick={() => void start("fix")}>
                ✅ Approve: {fixCountText(chosen.reduce((n, o) => n + o.targets.length, 0), chosen.flatMap((o) => o.targets))}
              </Button>
            )}
            <Button data-testid="rule-check" disabled={!now.installed} onClick={() => void start("check")}>🔍 Check now</Button>
            {now.lastProof && !job?.proof && <Button variant="quiet" data-testid="rule-last-proof" onClick={() => onOpenProof(now.lastProof!)}>Open the last proof</Button>}
          </div>
          {now.checked && offers.length > 0 && !now.fresh && <p data-testid="rule-stale" className="text-sm text-muted">The last check is more than an hour old. Check again, then approve.</p>}
          {now.checked && chosen.length > 0 && now.fresh && <p className="text-sm text-muted">Approve covers the ticked fixes on the named resources. Each one is a fixed AWS call. One at a time. A fix that is refused is skipped; if AWS gives no clear answer, it stops. Then {opsMode() === "MOCK" ? "the sample is checked again" : "Prowler checks again"}.</p>}
        </div>
      )}
      {problem && <p data-testid="rule-problem" className="text-crit">⚠️ {problem}</p>}
    </Card>
  );
}

/** The proof of one approved set of rule fixes: each fix, and what Prowler said before and after, for every failed finding on this project's resources. */
export function RuleProofPage({ proof, onBack }: { proof: RuleProof; onBack: () => void }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="no-print flex flex-wrap gap-3">
        <Button onClick={onBack}>← Back</Button>
        <Button onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
      <Card data-testid="rule-proof" className="print-plain flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-muted">Defense Factory</p>
            <h2 className="text-4xl font-bold leading-tight">Proof of the rule fixes</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2"><OriginPill mode={proofMode(proof)} approval={proof.approval} /></div>
        </div>
        <p data-testid="rule-proof-outcome" className="text-2xl font-bold">{ruleOutcome(proof)}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          <dt className="text-muted">Approved by</dt><dd data-testid="rule-proof-approver" className="font-bold">{proof.approver}</dd>
          <dt className="text-muted">Done by</dt><dd className="font-bold">{proof.doer}</dd>
          <dt className="text-muted">Checked by</dt><dd className="font-bold">{proof.reviewer}</dd>
          <dt className="text-muted">Approved</dt><dd className="tabular font-bold">{when(proof.startedAt)}</dd>
          <dt className="text-muted">Finished</dt><dd className="tabular font-bold">{when(proof.finishedAt)}</dd>
        </dl>
        <table className={`w-full text-left ${PHONE.table}`}>
          <thead className={PHONE.head}><tr className="text-sm text-muted"><th className="py-1">Fix</th><th>Resource</th><th>Result</th></tr></thead>
          <tbody className={PHONE.body}>
            {proof.results.map((r) => (
              <tr key={`${r.fix}|${r.resource}`} data-testid={`rule-proof-fix-${r.fix}`} data-resource={r.resource} data-status={r.status} className={`border-t border-line align-top ${PHONE.row}`}>
                <td className={`py-2 font-bold ${PHONE.cell}`}>{FIX[r.fix].label}</td><td data-label="Resource" className={PHONE.cell}>{r.resource}</td><td data-label="Result" className={PHONE.cell}>{STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className={`w-full text-left ${PHONE.table}`}>
          <thead className={PHONE.head}><tr className="text-sm text-muted"><th className="py-1">{isSampleProof(proof) ? "Rule" : "Rule (Prowler)"}</th><th>Resource</th><th>Before</th><th>After</th></tr></thead>
          <tbody className={PHONE.body}>
            {proof.rows.map((r) => (
              <tr key={`${r.rule}|${r.resource}`} data-testid="rule-proof-row" data-rule={r.rule} data-resource={r.resource} data-after={r.after} data-picked={String(r.picked)} className={`border-t border-line align-top ${PHONE.row}`}>
                <td className={`py-2 ${PHONE.cell}`}>{r.title} <span className="text-sm text-muted">· {r.severity}{r.picked ? "" : " · not in this approval"}</span></td>
                <td data-label="Resource" className={PHONE.cell}>{r.resource}</td><td data-label="Before" className={`text-crit ${PHONE.cell}`}>Fail</td>
                <td data-label="After" className={`${r.after === "FAIL" ? "text-crit" : "text-ok"} ${PHONE.cell}`}>{r.after === "PASS" ? "Pass" : r.after === "FAIL" ? "Fail" : r.after === "manual" ? "A person looks. Not proven" : "Not seen in the new check. Not proven"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-sm text-muted">Fixes ran only on resources that carry this project's tag. The rest of the account was read, not changed.</p>
      </Card>
    </div>
  );
}
