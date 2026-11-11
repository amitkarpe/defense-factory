// The Operations tab's earned automation card (Goal 11).
// A fix type with a clean record can be promoted. A promoted type starts with no Approve when its notice is dropped (in the lab; on sample data nothing starts by itself).
// One fix that does not hold ends the promotion at once. Any person can stop it.

import { useCallback, useEffect, useState } from "react";
import { labDemote, labEarned, labPromote, type Earned, opsMode } from "../backend.ts";
import { SAMPLE_CARD_INTRO, SAMPLE_NO_AUTO, SAMPLE_PROMOTE_BULLET, SAMPLE_PROMOTE_BUTTON, SAMPLE_PROMOTE_WHY, SAMPLE_PROMOTED_PILL, SAMPLE_STOP_ASK } from "../core/sample.ts";
import { recordText, type TypeRecord } from "../core/earned.ts";
import { timingLine } from "../core/timing.ts";
import { Button, Card, Pill, when } from "../ui.tsx";
import { OriginPill } from "./Other.tsx";
import { plural } from "../core/plural.ts";

type State = "promoted" | "ready" | "earning" | "never";
const stateOf = (t: TypeRecord): State => (t.promoted ? "promoted" : t.never ? "never" : t.clean ? "ready" : "earning");

export function EarnedAutomation({ onLedger }: { onLedger: () => void }) {
  const [now, setNow] = useState<Earned | null>(null);
  const [problem, setProblem] = useState("");
  const [asking, setAsking] = useState<{ type: string; what: "promote" | "stop" } | null>(null);
  const [limit, setLimit] = useState(2);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => labEarned().then((e) => { setNow(e); return e; }, (e: Error) => { setProblem(e.message); return null; }), []);
  // The record changes when a fix ends or the scanner answers, so the card reads the log again every 15 seconds. Reads only.
  useEffect(() => { void load(); const timer = setInterval(() => void load(), 15_000); return () => clearInterval(timer); }, [load]);

  async function decide(t: TypeRecord, what: "promote" | "stop") {
    if (busy) return;
    setBusy(true); setProblem("");
    try {
      if (what === "promote") await labPromote(t.id, limit); else await labDemote(t.id);
      setAsking(null);
    } catch (e) { setProblem((e as Error).message); }
    await load();
    onLedger();
    setBusy(false);
  }

  return (
    <Card className="flex flex-col gap-4" data-testid="earned">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-4xl leading-none" aria-hidden="true">⚡</span>
          <div>
            <b className="text-2xl">Earned automation</b>
            <p className="text-muted">{opsMode() === "MOCK" ? SAMPLE_CARD_INTRO : "A fix type with a clean record can run with no Approve."} One fix that does not hold takes that away at once.</p>
          </div>
        </div>
        <OriginPill mode={opsMode()} />
      </div>
      {problem && <p data-testid="earned-problem" role="alert" className="rounded-2xl bg-warn-bg p-3 text-warn">⚠️ {problem}</p>}
      {!now && !problem && <p className="text-muted">Reading the log…</p>}
      {now && (
        <ul className="flex flex-col gap-3">
          {now.types.map((t) => {
            const sample = opsMode() === "MOCK";
            const state = stateOf(t);
            const ask = asking?.type === t.id ? asking.what : null;
            return (
              <li key={t.id} data-testid="earned-type" data-type={t.id} data-state={state} data-streak={t.streak} className="flex flex-col gap-2 rounded-2xl bg-surface-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b className="text-lg">{t.name}</b>
                  {state === "promoted" && <Pill className="bg-ok-bg font-bold text-ok">{sample ? SAMPLE_PROMOTED_PILL : "⚡ Runs with no Approve"}</Pill>}
                  {state === "ready" && <Pill className="bg-brand-soft font-bold">⭐ Clean record. Can be promoted</Pill>}
                  {state === "earning" && <Pill className="border border-line text-muted">{Math.min(t.streak, now.rule.fixes)} of {now.rule.fixes} fixes in a row</Pill>}
                  {state === "never" && <Pill className="border border-line text-muted">Always waits for Approve</Pill>}
                </div>
                <span className="text-sm text-muted">{t.what}</span>
                <span data-testid="earned-record">{recordText(t, sample)}{t.open ? ` ${plural(t.open, "more fix")} wait${t.open === 1 ? "s" : ""} for the scanner.` : ""}</span>
                <span data-testid="earned-all-time" className="text-sm text-muted">
                  {sample ? "Sample numbers, invented: " : "All time: "}{plural(t.fixes, "fix")} in {plural(t.runs, "run")} · {plural(t.failures, "run")} did not complete · {plural(t.rollbacks, "roll-back")}
                  {sample ? "" : ` · the scanner agreed ${plural(t.agreed, "time")}${t.disagreed ? `, disagreed ${plural(t.disagreed, "time")}` : ""}`}
                </span>
                <span data-testid="earned-timing" className="text-sm text-muted">⏱️ {sample ? "Scanner timing: no scanner runs on sample data. In the lab the page learns it from the log." : timingLine(t.id, now.timings ?? [])}</span>
                {state === "earning" && <span className="text-sm text-muted">The rule: {now.rule.fixes} fixes in a row from at least {now.rule.runs} runs. Each one is read back from the server and confirmed by the scanner.</span>}
                {state === "never" && <span className="text-sm text-muted">{t.never}</span>}
                {t.demoted && !t.promoted && <span data-testid="earned-demoted" className="rounded-xl bg-warn-bg p-3 text-sm text-warn">⛔ Demoted {when(t.demoted.at)} by {t.demoted.who}. {t.demoted.why}</span>}
                {t.promoted && (
                  <span data-testid="earned-promoted" className="text-sm">
                    Promoted {when(t.promoted.at)} by <b>{t.promoted.who}</b>. Limit: at most {plural(t.promoted.limit, "server")} in one run. Never a critical fix. Never a restart. {sample ? SAMPLE_NO_AUTO : `Started with no Approve since: ${plural(t.promoted.runs, "fix run")}.`}
                  </span>
                )}

                {state === "ready" && !ask && (
                  <div><Button data-testid="earned-promote" onClick={() => { setLimit(now.defaultLimit); setProblem(""); setAsking({ type: t.id, what: "promote" }); }}>⭐ Promote…</Button></div>
                )}
                {state === "ready" && ask === "promote" && (
                  <div data-testid="earned-confirm" className="flex flex-col gap-3 rounded-2xl border-2 border-brand p-4">
                    <b>Promote “{t.name}”?</b>
                    <ul className="list-disc pl-5 text-sm">
                      <li>{opsMode() === "MOCK" ? SAMPLE_PROMOTE_BULLET : <>From now on, a fix of this type <b>starts when its notice is dropped</b>. Nobody presses Approve.</>}</li>
                      <li>Same fixed command, the same batches with a health check, the same read-back, scanner check, proof and Audit line.</li>
                      <li>Never a critical fix. Never a fix that needs a restart. Never while other work runs on the servers.</li>
                      <li>One fix that does not hold ends the promotion at once. Any person can stop it here.</li>
                    </ul>
                    <label className="flex flex-wrap items-center gap-2 text-sm">
                      At most
                      <input data-testid="earned-limit" type="number" min={1} max={now.maxLimit} value={limit} onChange={(e) => setLimit(Number(e.target.value))}
                        className="w-20 rounded-xl border border-line bg-surface px-3 py-2" />
                      servers in one run
                    </label>
                    {opsMode() === "MOCK" && <span data-testid="earned-why-manager" className="text-sm text-muted">{SAMPLE_PROMOTE_WHY}</span>}
                    {opsMode() === "MOCK" && <span data-testid="earned-no-auto" className="text-sm text-muted">{SAMPLE_NO_AUTO}</span>}
                    {now.named && <span className="text-sm text-muted">Only a manager can promote: {now.managers.join(", ") || "the people list has no manager"}. Pick your name at the top of the page.</span>}
                    <div className="flex flex-wrap gap-2">
                      <Button variant="go" data-testid="earned-promote-yes" disabled={busy} onClick={() => void decide(t, "promote")}>{opsMode() === "MOCK" ? SAMPLE_PROMOTE_BUTTON : "⭐ Promote: run with no Approve"}</Button>
                      <Button variant="quiet" disabled={busy} onClick={() => setAsking(null)}>Cancel</Button>
                    </div>
                  </div>
                )}
                {state === "promoted" && !ask && (
                  <div><Button data-testid="earned-stop" onClick={() => { setProblem(""); setAsking({ type: t.id, what: "stop" }); }}>⛔ Stop automation…</Button></div>
                )}
                {state === "promoted" && ask === "stop" && (
                  <div className="flex flex-wrap items-center gap-2 rounded-2xl border-2 border-warn p-4">
                    <span>{opsMode() === "MOCK" ? SAMPLE_STOP_ASK : "Stop it? A fix of this type then waits for Approve again."}</span>
                    <Button variant="go" data-testid="earned-stop-yes" disabled={busy} onClick={() => void decide(t, "stop")}>Yes, stop</Button>
                    <Button variant="quiet" disabled={busy} onClick={() => setAsking(null)}>Cancel</Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
