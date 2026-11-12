// The Operations tab's monthly image card (Goal 7), and the proof page of one replace or roll-back.
// Same pattern as the rest: prepare (make the image), approve (replace the servers), proof.

import { useCallback, useEffect, useRef, useState } from "react";
import { labImageDelete, labImageJob, labImageMake, labImageReplace, labImageRollback, labImages, type ImageJob, type Images, opsMode, proofMode, lostContact, pollWait } from "../backend.ts";
import { BASE, imageOutcome, type ImageProof, type ReplaceResult } from "../core/images.ts";
import { Button, Card, PHONE, Pill, when } from "../ui.tsx";
import { OriginPill } from "./Other.tsx";
import { plural } from "../core/plural.ts";
import { isSampleProof } from "../core/sample.ts";

const STATUS: Record<ReplaceResult["status"], string> = {
  waiting: "⏳ Waiting", replacing: "🔁 Starting the new server", checking: "🔍 Checking the new server", replaced: "✅ Done", failed: "⚠️ Did not complete",
  unknown: "🙋 Unknown. A person checks", "not-started": "⏸️ Not started",
};
const WORK: Record<ImageJob["kind"], string> = {
  make: "📸 Making the image. Lab server a restarts once. About 5 minutes in the lab.", replace: "🔁 Replacing. One server at a time, a check after each.",
  "roll-back": "↩️ Rolling back. One server at a time, a check after each.", delete: "🗑️ Deleting old images and their snapshots.",
};
/** A short name for an image: the date and time it was made, in the reader's time. */
const short = (name: string) => {
  const m = /^defense-factory-image-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(name);
  if (m) return `image of ${when(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`)}`;
  const ib = /^defense-factory-image-ib-(.+)$/.exec(name); // made by EC2 Image Builder (tested before it was made)
  return ib ? `Image Builder image ${ib[1]}` : name;
};

export function MonthlyImage({ onLedger, onOpenProof, reload }: { onLedger: () => void; onOpenProof: (p: ImageProof) => void; /** Changes when weekly patching ended: read the lab again. */ reload: number }) {
  const [now, setNow] = useState<Images | null>(null);
  const [problem, setProblem] = useState("");
  const [job, setJob] = useState<ImageJob | null>(null);
  const following = useRef("");
  /** False once this tab is gone: a follower stops reading then (the work goes on in the bridge) and a new tab starts its own. */
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(() => labImages().then((i) => { setNow(i); return i; }, (e: Error) => { setProblem(e.message); return null; }), []);

  /** Follows one piece of image work until it is done. The work goes on in the bridge even if the page loses it. */
  const follow = useCallback(async (id: string) => {
    if (following.current === id) return;
    following.current = id;
    let misses = 0;
    for (;;) {
      await new Promise((r) => setTimeout(r, pollWait(misses, 3000)));
      if (!alive.current) return;
      try {
        const j = await labImageJob(id);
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

  useEffect(() => { void load().then((i) => { if (i?.job) { setJob({ kind: i.job.kind, state: "running", note: "", results: [], entryId: "" }); void follow(i.job.id); } }); }, [load, follow, reload]);

  async function start(kind: ImageJob["kind"]) {
    setProblem("");
    try {
      const { jobId } = kind === "make" ? await labImageMake() : kind === "replace" ? await labImageReplace(now!.newest!) : kind === "roll-back" ? await labImageRollback() : await labImageDelete();
      setJob({ kind, state: "running", note: "", results: [], entryId: "" });
      void follow(jobId);
    } catch (e) { setProblem((e as Error).message); void load(); }
  }

  const running = job?.state === "running";
  return (
    <Card data-testid="images" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-4xl leading-none" aria-hidden="true">🗓️</span>
          <div>
            <b className="text-2xl">Monthly image</b>
            <p className="text-muted">A fully patched copy of lab server a. New servers start from it.</p>
          </div>
        </div>
        <OriginPill mode={opsMode()} />
      </div>

      {!now && !problem && <p className="text-muted">Reading the lab…</p>}
      {now && now.servers.length === 0 && <p className="text-muted">No lab server is running.</p>}
      {now && now.servers.length > 0 && (
        <>
          <p data-testid="image-summary" className="text-2xl font-bold">{now.summary}</p>
          <ul className="flex flex-col gap-2">
            {now.servers.map((s) => (
              <li key={s.server} data-testid={`image-server-${s.server}`} data-image={s.image} data-newest={String(!!now.newest && s.image === now.newest)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-2 px-4 py-3">
                <b>{s.server}</b>
                <span className="flex flex-wrap items-center gap-2">
                  {now.newest && s.image === now.newest ? <Pill className="bg-ok-bg text-ok">Newest image</Pill>
                    : <Pill className="bg-warn-bg text-warn">{s.image === BASE ? "Base image" : s.image.startsWith("defense-factory-image-") ? "Older image" : "Another image"}</Pill>}
                  <span className="text-sm text-muted">{s.image === BASE ? now.baseName || "the image the lab starts from" : short(s.image)}{s.launched ? ` · started ${when(s.launched)}` : ""}</span>
                </span>
              </li>
            ))}
          </ul>

          {now.images.length > 0 && (
            <ul data-testid="image-list" className="flex flex-col gap-1 rounded-2xl border border-line p-3 text-sm">
              {now.images.map((i) => (
                <li key={i.name} data-testid="image-item" data-name={i.name} data-state={i.state} data-used={i.usedBy.length} data-newest={String(i.name === now.newest)}
                  className="flex flex-wrap items-baseline justify-between gap-2">
                  <span><b>{i.name}</b>{i.name === now.newest ? " · newest" : ""}</span>
                  <span className="text-muted">
                    {i.state === "available" ? `${i.installed} approved patches installed, none missing` : i.state === "pending" ? "being made" : "failed"}
                    {" · "}{i.usedBy.length ? `used by ${i.usedBy.join(", ")}` : "no server runs from it"}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <dl data-testid="image-rhythm" className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            <dt className="text-muted">Newest image</dt><dd className="tabular font-bold">{now.newest ? when(now.images.find((i) => i.name === now.newest)!.createdAt) : "None yet"}</dd>
            <dt className="text-muted">Next image due</dt>
            <dd data-testid="image-due" data-overdue={String(now.due.overdue)} className="tabular font-bold">{now.due.overdue ? "Now" : when(now.due.at)}</dd>
            <dt className="text-muted">Rhythm</dt><dd className="font-bold">Every 30 days, after the weekly patching. A replace always waits for Approve.</dd>
          </dl>

          {running && (
            <div data-testid="image-running" data-kind={job?.kind} className="flex flex-col gap-2 rounded-2xl bg-brand-soft p-4">
              <b>{job ? WORK[job.kind] : ""}</b>
              {job?.note && <span>{job.note}</span>}
              {job?.results.map((r) => <span key={r.server} data-testid={`image-result-${r.server}`} data-status={r.status}>{r.server}: {STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</span>)}
            </div>
          )}
          {!running && job?.outcome && (
            <div data-testid="image-done" data-kind={job.kind} data-ok={String(!!job.ok)} className={`flex flex-col gap-2 rounded-2xl p-4 ${job.ok ? "bg-ok-bg" : "bg-warn-bg"}`}>
              <b className={job.ok ? "text-ok" : "text-warn"}>{job.outcome}</b>
              {job.results.map((r) => <span key={r.server} data-testid={`image-result-${r.server}`} data-status={r.status}>{r.server}: {STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</span>)}
              {job.proof && <Button className="self-start" data-testid="image-proof-open" onClick={() => onOpenProof(job.proof!)}>Open proof</Button>}
            </div>
          )}

          {!running && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {now.newest && now.replace.length > 0 && (
                  <Button variant="go" size="lg" data-testid="image-approve" onClick={() => void start("replace")}>
                    ✅ Approve: replace {plural(now.replace.length, "server")} with the newest image
                  </Button>
                )}
                <Button data-testid="image-make" disabled={!!now.cannotMake} className={now.cannotMake ? "opacity-50" : undefined} onClick={() => void start("make")}>📸 Make this month's image</Button>
                {now.rollback.length > 0 && <Button data-testid="image-rollback" onClick={() => void start("roll-back")}>↩️ Roll back {plural(now.rollback.length, "server")}</Button>}
                {now.old.length > 0 && <Button data-testid="image-delete" onClick={() => void start("delete")}>🗑️ Delete {plural(now.old.length, "old image")}</Button>}
                {now.lastProof && !job?.proof && <Button variant="quiet" data-testid="image-last-proof" onClick={() => onOpenProof(now.lastProof!)}>Open the last proof</Button>}
              </div>
              {now.cannotMake && <p data-testid="image-cannot-make" className="text-sm text-muted">No new image now: {now.cannotMake}</p>}
              {now.newest && now.replace.length > 0 && (
                <p className="text-sm text-muted">Approve covers {now.newest}. Order: {now.replace.join(", then ")}. Each new server is checked before the next one starts. It stops at the first problem.</p>
              )}
              {now.rollback.length > 0 && <p className="text-sm text-muted">Roll back: {now.rollback.map((t) => `${t.server} goes back to ${t.to === BASE ? "the base image" : t.to}`).join("; ")}.</p>}
              {now.old.length > 0 && <p className="text-sm text-muted">Old images: no server runs from them, and they are not the newest. After the delete a roll-back to them is not possible.</p>}
            </div>
          )}
        </>
      )}
      {problem && <p data-testid="image-problem" className="text-crit">⚠️ {problem}</p>}
    </Card>
  );
}

/** The proof of one approved replace or roll-back: each server's image and patch state, before and after, and who approved. */
export function ImageProofPage({ proof, onBack }: { proof: ImageProof; onBack: () => void }) {
  const beforeOf = new Map(proof.before.map((s) => [s.server, s]));
  const afterOf = new Map(proof.after.map((s) => [s.server, s]));
  const show = (image: string | undefined) => (!image ? "?" : image === BASE ? "Base image" : image);
  return (
    <div className="flex flex-col gap-5">
      <div className="no-print flex flex-wrap gap-3">
        <Button onClick={onBack}>← Back</Button>
        <Button onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
      <Card data-testid="image-proof" data-kind={proof.kind} className="print-plain flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-muted">Defense Factory</p>
            <h2 className="text-4xl font-bold leading-tight">{proof.kind === "replace" ? "Proof of the image replace" : "Proof of the image roll-back"}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2"><OriginPill mode={proofMode(proof)} approval={proof.approval} /></div>
        </div>
        <p data-testid="image-proof-outcome" className="text-2xl font-bold">{imageOutcome(proof)}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          <dt className="text-muted">{proof.kind === "replace" ? "Approved image" : "Back to"}</dt><dd data-testid="image-proof-image" className="font-bold">{show(proof.image)}</dd>
          <dt className="text-muted">Approved by</dt><dd data-testid="image-proof-approver" className="font-bold">{proof.approver}</dd>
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
                <tr key={r.server} data-testid={`image-proof-${r.server}`} data-from={r.from} data-to={r.to} data-after={a?.image ?? ""} data-status={r.status}
                  data-before-missing={b?.patch?.missing ?? ""} data-after-missing={a?.patch?.missing ?? ""} data-after-pending={a?.patch?.restartPending ?? ""} className={`border-t border-line align-top ${PHONE.row}`}>
                  <td className={`py-2 font-bold ${PHONE.cell}`}>{r.server}</td>
                  <td data-label="Before" className={PHONE.cell}>{show(b?.image ?? r.from)}{b?.patch?.operation ? `: ${b.patch.missing} missing, ${b.patch.restartPending} waiting for a restart` : ""}</td>
                  <td data-label="After" className={PHONE.cell}>{show(a?.image)}{a?.patch?.operation ? `: ${a.patch.missing} missing, ${a.patch.restartPending} waiting for a restart` : ""}</td>
                  <td data-label="Result" className={PHONE.cell}>{STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-sm text-muted">{isSampleProof(proof)
          ? "Sample data: the servers were replaced on this page only. Nothing was removed, and nothing was read back from AWS."
          : "Each server was replaced by a new server from the image. The old server was removed by the lab stack. The patch state is read back from AWS Patch Manager."}</p>
      </Card>
    </div>
  );
}
