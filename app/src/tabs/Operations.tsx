// The Operations tab: routine work. Weekly patching (Goal 6), the monthly image (Goal 7, in Images.tsx) and rule checks (Goal 9, in Rules.tsx), cost and tidy-up (Goal 10, in Costs.tsx).
// Same pattern as the Security tab: prepare (a scan), approve, proof.

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { labPatchInstall, labPatchJob, labPatchScan, labPatching, type PatchJob, type Patching, opsMode, proofMode, lostContact, pollWait } from "../backend.ts";
import { WINDOW_CLOSED } from "../core/fleet.ts";
import { patchOutcome, showSchedule, type PatchProof, type PatchResult, type PatchState } from "../core/patching.ts";
import { Button, Card, Check, PHONE, Pill, when } from "../ui.tsx";
import { OriginPill } from "./Other.tsx";
import { MonthlyImage } from "./Images.tsx";
import type { ImageProof } from "../core/images.ts";
import { RuleChecks } from "./Rules.tsx";
import type { RuleProof } from "../core/rules.ts";
import { CostTidy } from "./Costs.tsx";
import { ContainerImages } from "./Containers.tsx";
import { LambdaFunctions } from "./Functions.tsx";
import { EarnedAutomation } from "./Earned.tsx";
import { FleetSettingsCard } from "./Fleet.tsx";
import type { TidyProof } from "../core/costs.ts";
import { plural } from "../core/plural.ts";


const STATUS: Record<PatchResult["status"], string> = {
  waiting: "⏳ Waiting", installing: "⚙️ Working", installed: "✅ Done", failed: "⚠️ Did not complete", unknown: "🙋 Unknown. A person checks", "not-started": "⏸️ Not started",
};

function ServerRow({ s }: { s: PatchState }) {
  return (
    <li data-testid={`patch-server-${s.server}`} data-missing={s.missing} data-security={s.security} data-pending={s.restartPending} data-failed={s.failed} data-operation={s.operation ?? ""}
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-2 px-4 py-3">
      <b>{s.server}</b>
      {!s.operation ? <span className="text-muted">Not scanned yet</span> : (
        <span className="flex flex-wrap items-center gap-2">
          {s.missing > 0
            ? <Pill className="bg-warn-bg text-warn">{plural(s.missing, "patch")} missing{s.security ? ` · ${s.security} security` : ""}</Pill>
            : <Pill className="bg-ok-bg text-ok">Every approved patch is installed</Pill>}
          {s.restartPending > 0 && <Pill className="bg-warn-bg text-warn">Restart pending for {plural(s.restartPending, "patch")}</Pill>}
          {s.failed > 0 && <Pill className="bg-crit-bg text-crit">{s.failed} failed</Pill>}
          <span className="text-sm text-muted">{s.operation === "Install" ? "Installed" : "Scanned"} {s.at ? when(s.at) : ""}</span>
        </span>
      )}
    </li>
  );
}

function WeeklyPatching({ onLedger, onOpenProof, reload }: { onLedger: () => void; onOpenProof: (p: PatchProof) => void; /** Changes when other work replaced or restarted the servers: read the lab again. */ reload: number }) {
  const [now, setNow] = useState<Patching | null>(null);
  const [problem, setProblem] = useState("");
  const [job, setJob] = useState<PatchJob | null>(null);
  const [restart, setRestart] = useState(false);
  /** The reason a manager gives to restart outside the restart window (Goal 33). */
  const [reason, setReason] = useState("");
  const [showList, setShowList] = useState(false);
  const following = useRef("");
  /** False once this tab is gone: a follower stops reading then (the work goes on in the bridge) and a new tab starts its own. */
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(() => labPatching().then((p) => { setNow(p); return p; }, (e: Error) => { setProblem(e.message); return null; }), []);

  /** Follows one scan or install until it is done. The work goes on in the bridge even if the page loses it. */
  const follow = useCallback(async (id: string) => {
    if (following.current === id) return;
    following.current = id;
    let misses = 0;
    for (;;) {
      await new Promise((r) => setTimeout(r, pollWait(misses, 2500)));
      if (!alive.current) return;
      try {
        const j = await labPatchJob(id);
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

  useEffect(() => { void load().then((p) => { if (p?.job) void follow(p.job.id); }); }, [load, follow, reload]);
  // Patch Manager gives the counts first and the list a little later. While they disagree, read again (a few times).
  const rereads = useRef(0);
  const listBehind = !!now && now.servers.some((s) => s.missing > 0) && now.patches === 0;
  useEffect(() => {
    if (!listBehind || rereads.current >= 12) return;
    const timer = setTimeout(() => { rereads.current += 1; void load(); }, 5000);
    return () => clearTimeout(timer);
  }, [listBehind, now, load]);

  async function start(kind: "scan" | "install", windowReason?: string) {
    setProblem("");
    try {
      const { jobId } = kind === "scan" ? await labPatchScan() : await labPatchInstall(now!.set, restart, windowReason);
      setJob({ kind, state: "running", results: [], entryId: "" });
      setShowList(false);
      void follow(jobId);
    } catch (e) { setProblem((e as Error).message); void load(); }
  }

  const running = job?.state === "running";
  const scanned = !!now && now.servers.length > 0 && now.servers.every((s) => s.operation);
  const behind = now?.servers.filter((s) => s.missing > 0 || s.failed > 0).length ?? 0;
  return (
    <Card data-testid="patching" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-4xl leading-none" aria-hidden="true">🩹</span>
          <div>
            <b className="text-2xl">Weekly patching</b>
            <p className="text-muted">AWS Patch Manager. The approved patches of the AWS default list.</p>
          </div>
        </div>
        <OriginPill mode={opsMode()} />
      </div>

      {!now && !problem && <p className="text-muted">Reading the lab…</p>}
      {now && now.servers.length === 0 && <p className="text-muted">No lab server is running.</p>}
      {now && now.servers.length > 0 && (
        <>
          <p data-testid="patch-summary" className="text-2xl font-bold">{now.summary}</p>
          <ul className="flex flex-col gap-2">{now.servers.map((s) => <ServerRow key={s.server} s={s} />)}</ul>

          <dl data-testid="patch-rhythm" className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            <dt className="text-muted">Last scan</dt><dd className="tabular font-bold">{now.lastScanAt ? when(now.lastScanAt) : "None yet"}</dd>
            <dt className="text-muted">Last install</dt><dd className="tabular font-bold">{now.lastInstallAt ? when(now.lastInstallAt) : "None yet"}</dd>
            <dt className="text-muted">Next install due</dt>
            <dd data-testid="patch-due" data-overdue={String(now.due.overdue)} className="tabular font-bold">{now.due.overdue ? "Now" : when(now.due.at)}</dd>
            <dt className="text-muted">Schedule</dt>
            <dd data-testid="patch-schedule" data-found={String(!!now.schedule)} className="font-bold">
              {now.schedule ? `Scan only, ${showSchedule(now.schedule.expression)}. Owned by this project. An install always waits for Approve.`
                : "No weekly scan in the lab. Scan with the button."}
            </dd>
          </dl>

          {running && (
            <div data-testid="patch-running" className="flex flex-col gap-2 rounded-2xl bg-brand-soft p-4">
              <b>{job?.kind === "install" ? "⚙️ Installing. One server at a time." : "🔍 Scanning. Nothing on the servers changes."}</b>
              {job?.results.map((r) => <span key={r.server} data-testid={`patch-result-${r.server}`} data-status={r.status}>{r.server}: {STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</span>)}
            </div>
          )}
          {!running && job?.kind === "install" && job.proof && (
            <div data-testid="patch-done" className="flex flex-col gap-2 rounded-2xl bg-ok-bg p-4">
              <b className="text-ok">{patchOutcome(job.proof)}</b>
              {job.results.map((r) => <span key={r.server} data-testid={`patch-result-${r.server}`} data-status={r.status}>{r.server}: {STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</span>)}
              <Button className="self-start" data-testid="patch-proof-open" onClick={() => onOpenProof(job.proof!)}>Open proof</Button>
            </div>
          )}
          {!running && job?.kind === "scan" && job.results.some((r) => r.status !== "installed") && (
            <p data-testid="patch-scan-problem" className="text-crit">⚠️ The scan did not complete on {job.results.filter((r) => r.status !== "installed").map((r) => r.server).join(", ")}.</p>
          )}

          {!running && (
            <div className="flex flex-col gap-3">
              {scanned && now.patches > 0 && (
                <>
                  <button type="button" className="self-start text-left font-bold text-brand underline" onClick={() => setShowList(!showList)}>
                    {showList ? "Hide the list" : `Show the ${plural(now.patches, "patch")}`}
                  </button>
                  {showList && (
                    <ul data-testid="patch-list" className="flex max-h-96 flex-col gap-1 overflow-y-auto rounded-2xl border border-line p-3 text-sm">
                      {now.missing.map((p) => (
                        <li key={`${p.name}|${p.version}`} className="flex flex-wrap items-baseline justify-between gap-2">
                          <span><b>{p.name}</b> → {p.version}{p.cves.length ? ` · ${plural(p.cves.length, "CVE")}` : ""}</span>
                          <span className="text-muted">{p.security ? "Security" : "Bug fix"}{p.severity ? `, ${p.severity}` : ""} · {p.servers.join(", ")}</span>
                        </li>
                      ))}
                      {now.patches > now.missing.length && <li className="text-muted">…and {now.patches - now.missing.length} more. Approve covers all {now.patches}.</li>}
                    </ul>
                  )}
                  <label className="flex items-center gap-3">
                    <Check checked={restart} onChange={setRestart} label="Restart the servers after the install" />
                    <span><b>Restart the servers after the install.</b> <span className="text-muted">Off: the patches are installed, and some wait for the next restart.</span></span>
                  </label>
                </>
              )}
              {listBehind && <p className="text-muted">Reading the list of patches…</p>}
              <div className="flex flex-wrap items-center gap-3">
                {scanned && now.patches > 0 && (
                  <Button variant="go" size="lg" data-testid="patch-approve" onClick={() => void start("install")}>
                    ✅ Approve: install {plural(now.patches, "patch")} on {plural(behind, "server")}
                  </Button>
                )}
                <Button data-testid="patch-scan" onClick={() => void start("scan")}>🔍 Scan now</Button>
                {now.lastProof && !job?.proof && <Button variant="quiet" data-testid="patch-last-proof" onClick={() => onOpenProof(now.lastProof!)}>Open the last proof</Button>}
              </div>
              {scanned && now.patches > 0 && <p className="text-sm text-muted">Approve covers this exact list. One server at a time. It stops at the first problem. An install is sent once, never twice.</p>}
            </div>
          )}
        </>
      )}
      {problem && <p data-testid="patch-problem" className="text-crit">⚠️ {problem}</p>}
      {problem.startsWith(WINDOW_CLOSED) && (
        <div data-testid="window-override" className="flex flex-wrap items-center gap-3">
          <input data-testid="window-reason" className="min-w-64 flex-1 rounded-xl border border-line bg-card px-3 py-2" placeholder="Why now? (a manager, with a reason)" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
          <Button variant="outline" data-testid="window-start-now" disabled={!reason.trim()} onClick={() => void start("install", reason)}>Start now, outside the window</Button>
        </div>
      )}
    </Card>
  );
}

export function Operations({ lab, bridge = false, onLedger, onOpenPatchProof, onOpenImageProof, onOpenRuleProof, onOpenTidyProof }: { lab: boolean; /** True when the lab bridge answers. */ bridge?: boolean; onLedger: () => void; onOpenPatchProof: (p: PatchProof) => void; onOpenImageProof: (p: ImageProof) => void; onOpenRuleProof: (p: RuleProof) => void; onOpenTidyProof: (p: TidyProof) => void }) {
  // Image work replaces servers, so the patching card reads the lab again when it ends. Patching changes what an image may hold, so the image card does the same.
  const [imageWork, setImageWork] = useState(0);
  const [patchWork, setPatchWork] = useState(0);
  const afterPatching = useCallback(() => { onLedger(); setPatchWork((n) => n + 1); }, [onLedger]);
  const afterImages = useCallback(() => { onLedger(); setImageWork((n) => n + 1); }, [onLedger]);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-4xl font-bold leading-tight">Routine work</h2>
        <p className="text-muted">Same pattern as Security: prepare, approve, proof.</p>
      </div>
      {!lab && <p data-testid="ops-sample" className="rounded-2xl bg-surface-2 p-4">🧪 Sample data. Nothing real runs. The five cards work on two invented servers, so you can try prepare, approve and proof. For the real lab, {bridge ? <>press “Use the lab” at the top.</> : <>start the page with <code>npm run lab</code> (it starts the lab bridge too).</>}</p>}
      {/* The cards read again when the page changes between sample data and the lab. */}
      <Fragment key={String(lab)}>
        <WeeklyPatching onLedger={afterPatching} onOpenProof={onOpenPatchProof} reload={imageWork} />
        <MonthlyImage onLedger={afterImages} onOpenProof={onOpenImageProof} reload={patchWork} />
        <RuleChecks onLedger={onLedger} onOpenProof={onOpenRuleProof} />
        <ContainerImages onLedger={onLedger} />
        <LambdaFunctions onLedger={onLedger} />
        <CostTidy onLedger={onLedger} onOpenProof={onOpenTidyProof} />
        <FleetSettingsCard onLedger={onLedger} />
        <EarnedAutomation onLedger={onLedger} />
      </Fragment>
    </div>
  );
}

/** The proof of one approved install: the patch state before and after, who approved, and which servers wait for a restart. */
export function PatchProofPage({ proof, onBack }: { proof: PatchProof; onBack: () => void }) {
  const beforeOf = new Map(proof.before.map((s) => [s.server, s]));
  const afterOf = new Map(proof.after.map((s) => [s.server, s]));
  const pending = proof.after.filter((s) => s.restartPending > 0);
  return (
    <div className="flex flex-col gap-5">
      <div className="no-print flex flex-wrap gap-3">
        <Button onClick={onBack}>← Back</Button>
        <Button onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
      <Card data-testid="patch-proof" className="print-plain flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-muted">Defense Factory</p>
            <h2 className="text-4xl font-bold leading-tight">Proof of patching</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2"><OriginPill mode={proofMode(proof)} approval={proof.approval} /></div>
        </div>
        <p data-testid="patch-proof-outcome" className="text-2xl font-bold">{patchOutcome(proof)}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          <dt className="text-muted">Approved set</dt><dd className="font-bold">{plural(proof.patches, "patch")}, {proof.restart ? "with a restart" : "no restart"}</dd>
          <dt className="text-muted">Approved by</dt><dd data-testid="patch-proof-approver" className="font-bold">{proof.approver}</dd>
          <dt className="text-muted">Done by</dt><dd className="font-bold">{proof.doer}</dd>
          <dt className="text-muted">Checked by</dt><dd className="font-bold">{proof.reviewer}</dd>
          <dt className="text-muted">Approved</dt><dd className="tabular font-bold">{when(proof.startedAt)}</dd>
          <dt className="text-muted">Finished</dt><dd className="tabular font-bold">{when(proof.finishedAt)}</dd>
        </dl>
        <table className={`w-full text-left ${PHONE.table}`}>
          <thead className={PHONE.head}><tr className="text-sm text-muted"><th className="py-1">Server</th><th>Before</th><th>After</th><th>Result</th></tr></thead>
          <tbody className={PHONE.body}>
            {proof.results.map((r) => {
              const b = beforeOf.get(r.server), a = afterOf.get(r.server);
              return (
                <tr key={r.server} data-testid={`patch-proof-${r.server}`} data-before={b?.missing ?? ""} data-after={a?.missing ?? ""} data-pending={a?.restartPending ?? ""} data-status={r.status} className={`border-t border-line align-top ${PHONE.row}`}>
                  <td className={`py-2 font-bold ${PHONE.cell}`}>{r.server}</td>
                  <td data-label="Before" className={PHONE.cell}>{b ? `${b.missing} missing` : "?"}</td>
                  <td data-label="After" className={PHONE.cell}>{a ? `${a.missing} missing${a.restartPending ? `, restart pending for ${a.restartPending}` : ""}${a.failed ? `, ${a.failed} failed` : ""}` : "?"}</td>
                  <td data-label="Result" className={PHONE.cell}>{STATUS[r.status]}{r.status !== "installed" && r.note ? `. ${r.note}` : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {pending.length > 0 && (
          <p data-testid="patch-proof-pending" className="rounded-2xl bg-warn-bg p-4 text-warn">
            <b>Restart pending: {pending.map((s) => s.server).join(", ")}.</b> The patches are installed. Some take effect only after the next restart of the server.
          </p>
        )}
      </Card>
    </div>
  );
}
