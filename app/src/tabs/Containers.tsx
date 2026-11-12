// The Operations tab's Container images card (Goal 12). It reads this lab's own ECR repo and scans each image (Trivy, read-only).
// Other repos of the account are counted and not scanned. A scan that failed says so: it is never shown as a clean image.

import { useCallback, useEffect, useRef, useState } from "react";
import { labContainerCheck, labContainerJob, labContainers, opsMode, type Containers } from "../backend.ts";
import { holding, type ImageScan, type Sev } from "../core/containers.ts";
import { plural } from "../core/plural.ts";
import { Button, Card, when } from "../ui.tsx";
import { OriginPill } from "./Other.tsx";

const SEV: Record<Sev, string> = { CRITICAL: "critical", HIGH: "high", MEDIUM: "medium", LOW: "low", UNKNOWN: "unknown" };
const counts = (i: ImageScan) => (["CRITICAL", "HIGH", "MEDIUM", "LOW"] as Sev[]).filter((s) => i.counts[s]).map((s) => `${i.counts[s]} ${SEV[s]}`).join(", ");

function Row({ i, library }: { i: ImageScan; library: string }) {
  const shown = library.trim() ? i.packages.filter((p) => p.name.toLowerCase().includes(library.trim().toLowerCase())) : i.packages.slice(0, 3);
  return (
    <li data-testid="container-image" data-tag={i.tag} data-scanned={String(i.scanned)} data-total={i.total} className="flex flex-col gap-1 rounded-2xl bg-surface-2 px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span><b>{i.tag}</b> <span className="text-muted">· {i.os || "base not read"} · pushed {when(i.pushed)} · {i.digest}</span></span>
        {i.scanned
          ? <b data-testid="container-count" className={`tabular ${i.total ? "text-warn" : ""}`}>{i.total ? `${`${i.total} known ${i.total === 1 ? "vulnerability" : "vulnerabilities"}`}${counts(i) ? ` (${counts(i)})` : ""}` : "Trivy found none (one source; not an all-clear yet)"}</b>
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

export function ContainerImages({ onLedger }: { onLedger: () => void }) {
  const [now, setNow] = useState<Containers | null>(null);
  const [problem, setProblem] = useState("");
  const [checking, setChecking] = useState(false);
  const [library, setLibrary] = useState("");
  const following = useRef("");

  const load = useCallback(() => labContainers().then((c) => { setNow(c); return c; }, (e: Error) => { setProblem(e.message); return null; }), []);

  /** Follows one check until it is done. The work goes on in the bridge even if the page loses it. */
  const follow = useCallback(async (id: string) => {
    if (following.current === id) return;
    following.current = id;
    setChecking(true);
    let misses = 0, error = "";
    for (;;) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const j = await labContainerJob(id);
        misses = 0;
        if (j.state === "done") { error = j.error ?? ""; break; }
      } catch (e) {
        if (++misses >= 60) { error = `The page lost contact with the check. Look in Audit before doing anything else. (${(e as Error).message})`; break; }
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
    try { const { jobId } = await labContainerCheck(); void follow(jobId); } catch (e) { setProblem((e as Error).message); }
  }

  const images = now?.images ?? [];
  const found = library.trim() ? holding(images, library) : [];
  return (
    <Card data-testid="containers" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-4xl leading-none" aria-hidden="true">📦</span>
          <div>
            <b className="text-2xl">Container images</b>
            <p className="text-muted">Which images of this lab hold a vulnerable library, and which version fixes it.</p>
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
        </dl>
      )}

      {now?.checked && (
        <div className="flex flex-col gap-3">
          {images.length === 0 ? <p data-testid="container-none" className="text-muted">This lab has no sample images yet. <code>lab/lab.sh containers plant</code> makes two.</p>
            : <ul className="flex flex-col gap-2">{images.map((i) => <Row key={i.tag} i={i} library={library} />)}</ul>}
          {images.length > 0 && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-bold">Which images hold a library?</span>
              <input data-testid="container-library" value={library} onChange={(e) => setLibrary(e.target.value)} placeholder="for example openssl" className="rounded-xl border border-line bg-surface px-3 py-2 text-base" />
              {library.trim() && <span data-testid="container-holding" data-count={found.length} className="text-muted">{found.length ? `Held by ${found.map((f) => f.image.tag).join(", ")}.` : "No scanned image has a known vulnerability in a library with that name. An image that could not be scanned cannot say."}</span>}
            </label>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button data-testid="container-check" disabled={checking} onClick={() => void check()}>{checking ? "Scanning…" : "🔍 Check now"}</Button>
      </div>
      {problem && <p data-testid="container-problem" className="text-crit">⚠️ {problem}</p>}
    </Card>
  );
}
