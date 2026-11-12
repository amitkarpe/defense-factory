// The Operations tab's Container images card (Goal 12). It reads this lab's own ECR repo and scans each image (Trivy, read-only).
// Other repos of the account are counted and not scanned. A scan that failed says so: it is never shown as a clean image.

import { useCallback, useEffect, useRef, useState } from "react";
import { labContainerCheck, labContainerJob, labContainerRebuild, labContainers, opsMode, type ContainerJob, type Containers, lostContact, pollWait } from "../backend.ts";
import { advisoryUrl } from "../core/alas.ts";
import { holding, provenImages, type ContainerProof, type ImageScan, type PackageRow, type RebuildResult, type Sev } from "../core/containers.ts";
import { plural } from "../core/plural.ts";
import { Button, Card, when } from "../ui.tsx";
import { OriginPill } from "./Other.tsx";

const SEV: Record<Sev, string> = { CRITICAL: "critical", HIGH: "high", MEDIUM: "medium", LOW: "low", UNKNOWN: "unknown" };
const counts = (i: ImageScan) => (["CRITICAL", "HIGH", "MEDIUM", "LOW"] as Sev[]).filter((s) => i.counts[s]).map((s) => `${i.counts[s]} ${SEV[s]}`).join(", ");

function Row({ i, library, both }: { i: ImageScan; library: string; both: boolean }) {
  const shown = library.trim() ? i.packages.filter((p) => p.name.toLowerCase().includes(library.trim().toLowerCase())) : i.packages.slice(0, 3);
  return (
    <li data-testid="container-image" data-tag={i.tag} data-scanned={String(i.scanned)} data-total={i.total} className="flex flex-col gap-1 rounded-2xl bg-surface-2 px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span><b>{i.tag}</b> <span className="text-muted">· {i.os || "base not read"} · pushed {when(i.pushed)} · digest {i.digest}</span></span>
        {i.scanned
          ? <b data-testid="container-count" className={`tabular ${i.total ? "text-warn" : ""}`}>{i.total ? `${`${i.total} known ${i.total === 1 ? "vulnerability" : "vulnerabilities"}`}${counts(i) ? ` (${counts(i)})` : ""}` : (both ? "Both checks agree: none known" : "Trivy found none (one source; not an all-clear yet)")}</b>
          : <b data-testid="container-count" className="text-crit">Could not be scanned. This is not an all-clear.</b>}
      </div>
      {!i.scanned && i.error && <span className="text-sm text-muted">{i.error}</span>}
      {i.scanned && shown.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-sm">
          {shown.map((p) => <li key={`${p.name}|${p.installed}`} data-testid="container-package" data-name={p.name}>{p.name} <span className="text-muted">{p.installed}</span> · {plural(p.count, "finding")}{p.fixed ? <> · fixed in <span className="tabular">{p.fixed}</span></> : <> · no fix yet</>}</li>)}
        </ul>
      )}
    </li>
  );
}

const STATUS: Record<RebuildResult["status"], string> = { waiting: "waiting", building: "building", rebuilt: "rebuilt", failed: "not rebuilt", unknown: "unclear", "not-started": "not started" };
const STATE: Record<PackageRow["state"], string> = { fixed: "Fixed", gone: "Not in the new image (not proof)", "one-source": "Only one source (not proof)", "not-fixed": "Not fixed", unread: "Not read", unclear: "Version not readable (not proof)" };

/** What was proven for each rebuilt image: every library that had a finding, the version now, and what the two sources (Trivy and the Amazon Linux advisories) say. */
function Proof({ proof, outcome }: { proof: ContainerProof; outcome?: string }) {
  return (
    <div data-testid="container-proof" className="flex flex-col gap-3 rounded-2xl bg-surface-2 p-4">
      <b className="text-lg">Proof of the last rebuild</b>
      {outcome && <p data-testid="container-proof-outcome" className="font-bold">{outcome}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        <dt className="text-muted">Approved by</dt><dd data-testid="container-proof-approver" className="font-bold">{proof.approver}</dd>
        <dt className="text-muted">Done by</dt><dd className="font-bold">{proof.doer}</dd>
        <dt className="text-muted">Checked by</dt><dd className="font-bold">{proof.reviewer}</dd>
        <dt className="text-muted">Finished</dt><dd className="tabular font-bold">{when(proof.finishedAt)}</dd>
      </dl>
      {proof.images.map((i) => (
        <div key={i.newTag} data-testid="container-proof-image" data-tag={i.newTag} className="flex flex-col gap-1">
          <span><b>{i.newTag}</b> <span className="text-muted">· was {i.tag} · {i.before} → {i.after} known vulnerabilities · base {i.baseNow || "not read"}{i.baseOk ? "" : " (not the newest base)"} · {i.feed}</span></span>
          <table className="w-full text-left text-sm">
            <thead><tr className="text-muted"><th>Library</th><th>Was</th><th>Now</th><th>Trivy fixed in</th><th>Amazon Linux fixed in</th><th>State</th></tr></thead>
            <tbody>
              {i.rows.map((r) => (
                <tr key={r.name} data-testid="container-proof-row" data-name={r.name} data-state={r.state} className="border-t border-line">
                  <td>{r.name}</td><td className="tabular">{r.was}</td><td className="tabular">{r.now || "-"}</td><td className="tabular">{r.trivy || "-"}</td>
                  <td className="tabular">{r.alas || "-"}{r.advisory && <> <a className="underline" href={advisoryUrl(r.advisory)} target="_blank" rel="noreferrer">{r.advisory}</a></>}</td>
                  <td className={r.state === "fixed" ? "text-ok" : "text-warn"}>{STATE[r.state]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

export function ContainerImages({ onLedger }: { onLedger: () => void }) {
  const [now, setNow] = useState<Containers | null>(null);
  const [problem, setProblem] = useState("");
  const [checking, setChecking] = useState(false);
  const [library, setLibrary] = useState("");
  const [job, setJob] = useState<ContainerJob | null>(null);
  const following = useRef("");
  /** False once this tab is gone: a follower stops reading then (the work goes on in the bridge) and a new tab starts its own. */
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(() => labContainers().then((c) => { setNow(c); return c; }, (e: Error) => { setProblem(e.message); return null; }), []);

  /** Follows one check until it is done. The work goes on in the bridge even if the page loses it. */
  const follow = useCallback(async (id: string) => {
    if (following.current === id) return;
    following.current = id;
    setChecking(true);
    let misses = 0, error = "";
    for (;;) {
      await new Promise((r) => setTimeout(r, pollWait(misses)));
      if (!alive.current) return;
      try {
        const j = await labContainerJob(id);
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
    try { const { jobId } = await labContainerCheck(); setJob({ state: "running", kind: "check" }); void follow(jobId); } catch (e) { setChecking(false); setProblem((e as Error).message); }
  }
  async function rebuild() {
    setProblem("");
    try {
      const { jobId } = await labContainerRebuild(now!.set!);
      setJob({ state: "running", kind: "rebuild", results: offers.map((o) => ({ tag: o.tag, newTag: o.newTag, status: "waiting", note: "" })) });
      void follow(jobId);
    } catch (e) { setProblem((e as Error).message); }
  }

  const images = now?.images ?? [];
  const offers = now?.offers ?? [];
  const proof = job?.proof ?? now?.proof;
  const found = library.trim() ? holding(images, library) : [];
  return (
    <Card data-testid="containers" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-4xl leading-none" aria-hidden="true">📦</span>
          <div>
            <b className="text-2xl">Container images</b>
            <p className="text-muted">Which images of this lab hold a vulnerable library, and which version fixes it. Trivy is the scanner. Amazon's advisories are the second check.</p>
          </div>
        </div>
        <OriginPill mode={opsMode()} />
      </div>

      {!now && !problem && <p className="text-muted">Reading…</p>}
      {now && !now.checked && <p data-testid="container-summary" className="text-2xl font-bold">No image check yet.</p>}
      {now?.checked && <p data-testid="container-summary" data-images={images.length} data-others={now.otherRepos ?? 0} className="text-2xl font-bold">{now.summary}</p>}

      {now && (
        <dl data-testid="container-rhythm" className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="text-muted">Last check</dt><dd data-testid="container-last" className="tabular font-bold">{now.at ? when(now.at) : "None yet"}</dd>
          <dt className="text-muted">Next check due</dt><dd data-testid="container-due" data-overdue={String(now.due.overdue)} className="tabular font-bold">{now.due.overdue ? "Now" : when(now.due.at)}</dd>
          <dt className="text-muted">Scope</dt><dd className="font-bold">This lab's own repo only. Other repos are counted, not scanned, and nothing in them is changed.</dd>
          <dt className="text-muted">Limit</dt><dd data-testid="container-limit" className="font-bold">A new repo of this lab refuses to overwrite any tag. A repo made before that may allow it: a new tag that someone makes just before the push would be replaced, and we would not see it. Old tags are checked again after the push.</dd>
        </dl>
      )}

      {now?.checked && (
        <div className="flex flex-col gap-3">
          {images.length === 0 ? <p data-testid="container-none" className="text-muted">This lab has no sample images yet. <code>lab/lab.sh containers plant</code> makes two.</p>
            : <ul className="flex flex-col gap-2">{images.map((i) => <Row key={i.tag} i={i} library={library} both={provenImages(proof).some((p) => p.tag === i.tag && p.digest === i.digest)} />)}</ul>}
          {images.length > 0 && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-bold">Which images hold a library?</span>
              <input data-testid="container-library" value={library} onChange={(e) => setLibrary(e.target.value)} placeholder="for example openssl" className="rounded-xl border border-line bg-surface px-3 py-2 text-base" />
              {library.trim() && <span data-testid="container-holding" data-count={found.length} className="text-muted">{found.length ? `Held by ${found.map((f) => f.image.tag).join(", ")}.` : "No scanned image has a known vulnerability in a library with that name. An image that could not be scanned cannot say."}</span>}
            </label>
          )}
        </div>
      )}

      {checking && job?.kind === "rebuild" && (
        <div data-testid="container-running" className="flex flex-col gap-2 rounded-2xl bg-brand-soft p-4">
          <b>⚙️ Rebuilding. One image at a time. Then the new image is scanned and compared with the Amazon Linux advisories.</b>
          {job.results?.map((r) => <span key={r.tag} data-testid="container-result" data-tag={r.tag} data-status={r.status}>{r.tag} as {r.newTag}: {STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</span>)}
        </div>
      )}
      {!checking && job?.kind === "rebuild" && job.outcome && (
        <div data-testid="container-done" data-ok={String(!!job.ok)} className={`flex flex-col gap-2 rounded-2xl p-4 ${job.ok ? "bg-ok-bg" : "bg-warn-bg"}`}>
          <b className={job.ok ? "text-ok" : "text-warn"}>{job.outcome}</b>
          {job.results?.map((r) => <span key={r.tag} data-testid="container-result" data-tag={r.tag} data-status={r.status}>{r.tag} as {r.newTag}: {STATUS[r.status]}{r.note ? `. ${r.note}` : ""}</span>)}
        </div>
      )}

      {now?.checked && offers.length > 0 && (
        <div className="flex flex-col gap-2">
          {now.fresh && (
            <Button variant="go" size="lg" data-testid="container-approve" disabled={checking} onClick={() => void rebuild()}>
              ✅ Approve: rebuild {plural(offers.length, "image")} on the newest base
            </Button>
          )}
          {!now.fresh && <p data-testid="container-stale" className="text-sm text-muted">The last check is more than an hour old. Check again, then approve.</p>}
          {now.fresh && <p className="text-sm text-muted">Approve covers {offers.map((o) => o.tag).join(", ")}, rebuilt on Amazon Linux {now.base}, each as a new tag. The old tags stay. One image at a time, on this lab's own repo only. Then the new image is scanned again and compared with the Amazon Linux advisories.</p>}
        </div>
      )}
      {proof && <Proof proof={proof} outcome={job?.proof ? job.outcome : undefined} />}

      <div className="flex flex-wrap items-center gap-3">
        <Button data-testid="container-check" disabled={checking} onClick={() => void check()}>{checking ? "Scanning…" : "🔍 Check now"}</Button>
      </div>
      {problem && <p data-testid="container-problem" className="text-crit">⚠️ {problem}</p>}
    </Card>
  );
}
