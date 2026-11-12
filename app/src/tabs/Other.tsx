import { useMemo, useRef, useState } from "react";
import type { LeftOut, LedgerEntry, Proof } from "../core/ledger.ts";
import type { PatchProof } from "../core/patching.ts";
import type { ImageProof } from "../core/images.ts";
import type { RuleProof } from "../core/rules.ts";
import type { TidyProof } from "../core/costs.ts";
import { AUDIT_PAGE, filterLog, namesOn, searchLog, searchWords } from "../core/transfer.ts";
import { labExport, labImport, labTrail } from "../backend.ts";
import type { FeedLine } from "../core/feeds.ts";
import type { Trail } from "../core/trail.ts";
import { afterRollback, leftOutText, NO_APPROVAL, OPERATOR, snapshotLine, summarize, whoShown } from "../core/ledger.ts";
import { span } from "../core/critical.ts";
import { typeName } from "../core/earned.ts";
import { splitTrace } from "../core/agentcost.ts";
import { batchLines } from "../core/batches.ts";
import { SAMPLE_FIRST_KIND, SAMPLE_FIRST_WAITS, SAMPLE_PROMOTED_KIND, SAMPLE_TEAM_LEADER } from "../core/sample.ts";
import { Button, Card, PHONE, Pill, when } from "../ui.tsx";

const KIND: Record<LedgerEntry["kind"], string> = { drop: "📄 Files dropped", approved: "✅ Approved", declined: "🛑 Declined", rollback: "↩️ Roll-back approved", handled: "♻️ Already handled",
  hosted: "☁️ Hosted, no action: confirmed", "not-ours": "🚫 Not ours: confirmed", "patch-scan": "🔍 Patch scan", patched: "🩹 Patches approved",
  "image-made": "📸 Image made", "image-replace": "🔁 Servers replaced: approved", "image-rollback": "↩️ Image roll-back approved", "image-deleted": "🗑️ Old images deleted",
  "rule-check": "📏 Rule check", "rule-fix": "🔧 Rule fixes approved",
  "cost-check": "💰 Cost check", tidied: "🧹 Tidy-up approved", "container-check": "📦 Container image check", "container-fix": "📦 Container rebuilds approved", "function-check": "λ Function check", "function-fix": "λ Function fixes approved",
  "approved-1": "☝️ First approval. Waits for a manager", replied: "📨 Reply sent",
  promoted: "⭐ Fix type promoted: runs with no Approve", demoted: "⛔ Fix type demoted: waits for Approve again", "fleet-setting": "🚢 Fleet setting changed", "window-override": "🚪 Restart outside the window" };
/**
 * The label of one log line. A sample first approval (validation #91/2, #91/4) starts with the kind filter's own name, and
 * says "waits" only while the page still holds it; its outcome says how it ended.
 */
const kindText = (e: LedgerEntry) => (e.kind === "approved-1" && e.mode !== "LAB"
  ? `☝️ ${SAMPLE_FIRST_KIND}${e.outcome === SAMPLE_FIRST_WAITS ? `. Waits for the ${SAMPLE_TEAM_LEADER}` : ""}`
  : e.kind === "promoted" && e.mode !== "LAB" ? `⭐ ${SAMPLE_PROMOTED_KIND}` : KIND[e.kind]);
/** The kind filter's option: the label without its emoji, and the sample name when the log's first approvals are sample lines. */
const kindOption = (k: LedgerEntry["kind"], entries: LedgerEntry[]) => (k === "approved-1" && entries.find((e) => e.kind === k)?.mode === "MOCK" ? SAMPLE_FIRST_KIND
  : k === "promoted" && entries.find((e) => e.kind === k)?.mode === "MOCK" ? SAMPLE_PROMOTED_KIND
  : KIND[k].replace(/^\p{Extended_Pictographic}[\p{Extended_Pictographic}\uFE0F\u200D]*\s+/u, ""));

/** Where a line or proof comes from. The test-approval badge wraps, so it fits a phone (validation #64/2, #66). */
export function OriginPill({ mode, approval }: { mode?: string; approval?: string }) {
  if (mode !== "LAB") return <Pill className="border border-dashed border-muted text-muted">Sample</Pill>;
  return (
    <>
      <Pill className="bg-brand-soft font-bold">🧪 Lab</Pill>
      {approval === "TEST" && <Pill className="whitespace-normal bg-warn-bg text-warn">Test approval by agent. Not a human approval.</Pill>}
    </>
  );
}

/** What the AI agent used for a line. A reading by the AgentCore reader ends with its trace, linked to the AWS console (Goal 38 M4). */
function AgentLine({ agent }: { agent: string }) {
  const { text, id, url } = splitTrace(agent);
  return <span className="text-sm text-muted">🤖 {text}{url && <> · <a data-testid="agent-trace" className="underline" href={url} target="_blank" rel="noreferrer">Trace {id!.slice(0, 8)}</a></>}</span>;
}

export function Audit({ entries, onOpenProof, onOpenPatchProof, onOpenImageProof, onOpenRuleProof, onOpenTidyProof, onOpenReply, onClear, canClear, lab, onChanged, feeds }: {
  entries: LedgerEntry[]; onOpenProof: (p: Proof) => void; onOpenPatchProof: (p: PatchProof) => void; onOpenImageProof: (p: ImageProof) => void; onOpenRuleProof: (p: RuleProof) => void; onOpenTidyProof: (p: TidyProof) => void; onOpenReply: (dropId: string, file: string) => void; onClear: () => void; canClear: boolean;
  /** True when the lab bridge answers: the memory can then be exported and imported. */
  lab?: boolean; onChanged?: () => void;
  /** One line per source of the fixed version: how old it is, or that it cannot be read. */
  feeds?: FeedLine[];
}) {
  const [confirming, setConfirming] = useState(false);
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const [pickedKind, setKind] = useState("");
  const [pickedWho, setWho] = useState("");
  const [shown, setShown] = useState(AUDIT_PAGE);
  const searched = useMemo(() => searchLog(entries, query), [entries, query]);
  const kinds = useMemo(() => [...new Set(entries.map((e) => e.kind))], [entries]);
  const people = useMemo(() => [...new Set(entries.flatMap(namesOn))].sort(), [entries]);
  // A pick that is not in the log any more (after Clear, or the switch between sample data and the lab) counts as "any".
  const kind = kinds.includes(pickedKind as LedgerEntry["kind"]) ? pickedKind : "";
  const who = people.includes(pickedWho) ? pickedWho : "";
  const found = useMemo(() => filterLog(searched, kind, who), [searched, kind, who]);
  const words = searchWords(query);
  const narrow = (set: (v: string) => void) => (e: { target: { value: string } }) => { set(e.target.value); setShown(AUDIT_PAGE); };

  /** Saves the memory (the lab log) as one file on this computer. */
  async function exportMemory() {
    setNote("");
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(await labExport(), null, 1)], { type: "application/json" }));
      const link = Object.assign(document.createElement("a"), { href: url, download: `defense-factory-memory-${new Date().toISOString().slice(0, 10)}.json` });
      link.click();
      URL.revokeObjectURL(url);
      setNote("✅ Saved as a file. It holds names, dates and outcomes; keep it out of Git.");
    } catch (e) { setNote(`⚠️ ${(e as Error).message}`); }
  }
  /** Adds the lines of a memory file to the log. Lines that are already here are skipped. */
  async function importMemory(file: File | undefined) {
    if (!file) return;
    setNote("");
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("The file is larger than 5 MB.");
      let data: unknown;
      try { data = JSON.parse(await file.text()); } catch { throw new Error("This is not a Defense Factory memory file."); }
      const r = await labImport(data);
      setNote(`✅ ${r.added} ${r.added === 1 ? "line" : "lines"} added, ${r.skipped} already here${r.refused ? `, ${r.refused} not usable` : ""}.`);
      onChanged?.();
    } catch (e) { setNote(`⚠️ ${(e as Error).message}`); }
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-4xl font-bold leading-tight">Who approved what</h2>
        <p className="text-muted">Every drop and every decision leaves a line here.</p>
      </div>
      {feeds && feeds.length > 0 && (
        <Card data-testid="feeds" className="flex flex-col gap-1 text-sm">
          <h3 className="font-bold">Where the fixed versions come from</h3>
          <ul className="flex flex-col gap-1">
            {feeds.map((f) => <li key={f.id} data-testid={`feed-${f.id}`} data-problem={f.problem} className={f.problem ? "font-bold" : "text-muted"}>{f.problem ? "⚠️ " : "✓ "}{f.text}</li>)}
          </ul>
        </Card>
      )}
      <div className="flex flex-col gap-2">
        <label htmlFor="memory-search" className="font-bold">🔎 Ask the memory</label>
        <input id="memory-search" type="search" value={query} onChange={(e) => { setQuery(e.target.value.slice(0, 200)); setShown(AUDIT_PAGE); }}
          placeholder="What did we do about OpenSSL?  ·  CVE-2023-22515  ·  Confluence"
          className="w-full rounded-full border-2 border-line bg-surface px-5 py-3" />
        <div className="flex flex-wrap gap-2">
          <select aria-label="Kind of line" data-testid="audit-kind" value={kind} onChange={narrow(setKind)} className="rounded-full border-2 border-line bg-surface px-4 py-2">
            <option value="">All kinds</option>
            {/* The option has no emoji: a test or a reader that looks for a log line by its full label finds the line only, not the filter. */}
            {kinds.map((k) => <option key={k} value={k}>{kindOption(k, entries)}</option>)}
          </select>
          <select aria-label="Person" data-testid="audit-who" value={who} onChange={narrow(setWho)} className="rounded-full border-2 border-line bg-surface px-4 py-2">
            <option value="">Everyone</option>
            {people.map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        </div>
        {words.length > 0 && (
          <p data-testid="search-result" className="text-muted">
            {found.length ? `${found.length} ${found.length === 1 ? "line" : "lines"} for ${words.join(" + ")}. Newest: ${kindText(found[0])}, ${when(found[0].at)}.` : `Nothing in the log for ${words.join(" + ")}.`}
          </p>
        )}
      </div>
      {entries.length === 0 && <Card className="text-muted">Nothing yet. Drop a file in the Security tab.</Card>}
      {entries.length > 0 && found.length === 0 && words.length === 0 && <Card data-testid="audit-none" className="text-muted">No line matches this filter.</Card>}
      <ul className="flex flex-col gap-3">
        {found.slice(0, shown).map((e) => (
          <li key={e.id} data-testid="audit-line">
            <Card className="flex flex-col gap-1 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-xl">{e.auto ? "⚡ Ran with no Approve" : kindText(e)}</b>
                <span className="tabular text-sm text-muted">{when(e.at)}</span>
              </div>
              <span>{e.what}</span>
              <span className="text-muted">{e.outcome}</span>
              <Roles entry={e} />
              {e.agent && <AgentLine agent={e.agent} />}
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span data-testid="audit-line-who" className="text-sm text-muted">{whoShown(e)}</span>
                {/* The approval badge only on a line that carries an approval: a dropped file or a check has none (validation #61/10). */}
                <OriginPill mode={e.mode} approval={NO_APPROVAL.has(e.kind) ? undefined : e.approval} />
                {e.imported && <Pill data-testid="imported" className="border border-dashed border-muted text-muted">Imported {when(e.imported)}</Pill>}
                {e.proof && <Button size="sm" onClick={() => onOpenProof(e.proof!)}>Open proof</Button>}
                {e.patch && <Button size="sm" data-testid="patch-proof-from-audit" onClick={() => onOpenPatchProof(e.patch!)}>Open proof</Button>}
                {e.image && <Button size="sm" data-testid="image-proof-from-audit" onClick={() => onOpenImageProof(e.image!)}>Open proof</Button>}
                {e.rules && <Button size="sm" data-testid="rule-proof-from-audit" onClick={() => onOpenRuleProof(e.rules!)}>Open proof</Button>}
                {e.tidy && <Button size="sm" data-testid="cost-proof-from-audit" onClick={() => onOpenTidyProof(e.tidy!)}>Open proof</Button>}
                {e.answers?.filter((a) => a.rows.length > 0).map((a) => <Button key={a.file} size="sm" onClick={() => onOpenReply(e.id, a.file)}>📨 Reply: {a.file}</Button>)}
              </div>
              {lab && <AwsRecord entry={e} />}
            </Card>
          </li>
        ))}
      </ul>
      {found.length > shown && (
        <Button data-testid="audit-more" onClick={() => setShown(shown + AUDIT_PAGE)}>Show more ({found.length - shown} older)</Button>
      )}
      {lab && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold">Move the memory:</span>
            <Button size="sm" onClick={() => void exportMemory()}>⬇️ Export the memory</Button>
            <Button size="sm" onClick={() => picker.current?.click()}>⬆️ Import a memory file</Button>
            <input ref={picker} id="memory-file" type="file" accept=".json,application/json" className="hidden"
              onChange={(e) => { void importMemory(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          {note && <p data-testid="memory-note" className="text-sm">{note}</p>}
        </div>
      )}
      {canClear && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {confirming ? (
            <>
              <span>Clear the sample lines? Lab lines are kept.</span>
              <Button size="sm" onClick={() => { onClear(); setConfirming(false); }}>Yes, clear</Button>
              <Button size="sm" variant="quiet" onClick={() => setConfirming(false)}>No</Button>
            </>
          ) : <Button size="sm" variant="quiet" onClick={() => setConfirming(true)}>Clear sample log</Button>}
        </div>
      )}
    </div>
  );
}

/**
 * After a fix that stopped half-way: what really changed on each server, and the roll-back.
 * Shows nothing when every fix was confirmed. The button appears only where `onRollBack` is given.
 */
export function PartialState({ proof, onRollBack }: { proof: Proof; onRollBack?: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A batch whose servers were fixed, but where one was not healthy after the fix (Goal 17). The run stopped there.
  const sick = (proof.batches ?? []).filter((b) => b.sick?.length);
  if (proof.results.every((r) => r.status === "fixed") && !sick.length && !proof.undo?.length) return null;
  const servers = [...new Set(proof.results.map((r) => r.server))];
  const offered = (proof.undo ?? []).filter((u) => u.state === "offered");
  const settled = (proof.undo ?? []).filter((u) => u.state !== "offered");
  const moved = (c?: { packages: { name: string; from: string; to: string }[] }) => (c?.packages ?? []).map((k) => `${k.name} ${k.from} → ${k.to}`).join(", ");
  const go = async () => {
    setBusy(true); setError("");
    try { await onRollBack!(); } catch (e) { setError((e as Error).message); }
    setBusy(false); setAsking(false);
  };
  return (
    <div data-testid="partial-state" className="flex flex-col gap-3 rounded-3xl border-2 border-line bg-surface p-5">
      <p className="text-xl font-bold">What changed on each server</p>
      <ul className="flex flex-col gap-2">
        {servers.map((server) => {
          const mine = proof.results.filter((r) => r.server === server);
          if (mine.every((r) => r.status === "not-started")) return <li key={server}>⏸️ <b>{server}</b>: not touched.</li>;
          return (
            <li key={server}>
              <b>{server}</b>
              <ul className="pl-6">
                {mine.map((r) => (
                  <li key={r.pkg}>
                    {r.status === "fixed" && <>✅ {moved(r.change) || `${r.pkg} → ${r.fixedVersion}`}: changed and checked.</>}
                    {r.status === "rolled-back" && <>↩️ {r.pkg}: rolled back to {[...new Set((r.change?.packages ?? []).map((k) => k.from))].join(", ")}.</>}
                    {(r.status === "not-fixed" || r.status === "needs-person") && <>⚠️ {r.pkg}: {r.note} {r.change ? `Changed anyway: ${moved(r.change)}.` : "Nothing changed for it."}</>}
                    {r.status === "not-started" && <>⏸️ {r.pkg}: not started.</>}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      {sick.map((b) => <p key={b.servers.join()} data-testid="health-stop" className="font-bold text-warn">🩺 Health check after the fix: {b.note} The servers after this batch were not touched.</p>)}
      {settled.map((u) => (
        <p key={`${u.server}-${u.transaction}-${u.how ?? "undo"}`} data-testid="roll-back-result" data-how={u.how ?? "undo"} className={u.state === "done" ? "font-bold text-ok" : u.state === "running" ? "text-muted" : "font-bold text-warn"}>
          {u.state === "done" ? "↩️" : u.state === "running" ? "⏳" : "🙋"} {u.server}: {u.note}
        </p>
      ))}
      {offered.length > 0 && (
        <div className="no-print flex flex-col gap-2">
          <p data-testid="roll-back-offer">You can take back the confirmed change{offered.length === 1 ? "" : "s"}: {offered.map((u) => (u.how === "snapshot"
            ? `${u.server}: the whole server back to the disk snapshot taken before the fix (${[...new Set(u.packages.map((k) => `${k.name} back to ${k.from}`))].join(", ")}); the server restarts once`
            : `${u.server}: ${u.packages.map((k) => `${k.name} back to ${k.from}`).join(", ")}`)).join("; ")}.</p>
          {onRollBack && !asking && <div><Button data-testid="roll-back" onClick={() => setAsking(true)}>↩️ Roll back</Button></div>}
          {onRollBack && asking && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">Roll back now? It runs once and is checked.</span>
              <Button variant="go" disabled={busy} onClick={() => void go()}>Yes, roll back</Button>
              <Button variant="quiet" disabled={busy} onClick={() => setAsking(false)}>No</Button>
            </div>
          )}
          {error && <p className="font-bold text-warn">{error}</p>}
        </div>
      )}
    </div>
  );
}

export function ProofPage({ proof: given, onBack }: { proof: Proof; onBack: () => void }) {
  // A copy of the proof from before a completed roll-back is shown as it is now (validation #75/1).
  const proof = afterRollback(given);
  const sum = summarize(proof.results);
  // The left-out items have their own block above; "Still open" shows the rest.
  const shown = new Set((proof.leftOut ?? []).map(leftOutText));
  const rest = proof.openItems.filter((o) => !shown.has(o));
  const result: Record<string, string> = { fixed: "✅ Fixed", "not-fixed": "⚠️ Not fixed", "needs-person": "🙋 Needs a person", "not-started": "⏸️ Not started", "rolled-back": "↩️ Rolled back" };
  return (
    <div className="flex flex-col gap-5">
      <div className="no-print flex flex-wrap gap-3">
        <Button onClick={onBack}>← Back</Button>
        <Button onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
      <Card className="print-plain flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-muted">Defense Factory</p>
            <h2 className="text-4xl font-bold leading-tight">Proof of fix</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {proof.mode === "LAB" ? <OriginPill mode="LAB" approval={proof.approval} />
              : <Pill className="border border-dashed border-muted text-muted">Sample data. Nothing real was changed.</Pill>}
          </div>
        </div>
        <p className="text-2xl font-bold">{sum.fixed} of {sum.total} server{sum.total === 1 ? "" : "s"} fixed and checked again.</p>
        <LeftOutBlock items={proof.leftOut ?? []} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          <dt className="text-muted">Advisory</dt><dd className="font-bold">{proof.plan.files.join(", ")}</dd>
          {proof.auto
            ? <><dt className="text-muted">Approved by</dt><dd data-testid="proof-approver" className="font-bold">Nobody. No Approve: promoted fix type</dd>
              <dt className="text-muted">Notice dropped by</dt><dd className="font-bold">{proof.approver}</dd></>
            : <><dt className="text-muted">{proof.secondApprover ? "First approval" : "Approved by"}</dt><dd data-testid="proof-approver" className="font-bold">{proof.approver ?? OPERATOR}</dd></>}
          {proof.secondApprover && <><dt className="text-muted">{proof.mode === "LAB" ? "Management approval" : "Second approval"}</dt><dd data-testid="proof-second" className="font-bold">{proof.secondApprover}</dd></>}
          {proof.doer && <><dt className="text-muted">Done by</dt><dd className="font-bold">{proof.doer}</dd></>}
          {proof.reviewer && <><dt className="text-muted">Checked by</dt><dd className="font-bold">{proof.reviewer}</dd></>}
          <dt className="text-muted">{proof.auto ? "Started" : "Approved"}</dt><dd className="tabular font-bold">{when(proof.plan.createdAt)}</dd>
          <dt className="text-muted">Finished</dt><dd className="tabular font-bold">{when(proof.finishedAt)}</dd>
          <dt className="text-muted">Plan fingerprint</dt><dd className="font-mono text-sm">{proof.plan.digest.slice(0, 16)}</dd>
        </dl>
        {proof.batches && proof.batches.length > 1 && (
          <div data-testid="proof-batches" className="flex flex-col gap-1 rounded-2xl bg-surface-2 p-4">
            <b>🧩 In {proof.batches.length} batches, with a health check after each one</b>
            <ol className="list-decimal pl-6 text-sm">
              {proof.batches.map((b) => (
                <li key={b.servers.join()} data-testid="proof-batch" data-state={b.state}>
                  {batchLines(b).map((l, i) => <span key={l.servers.join()} data-testid="proof-batch-line" data-state={l.state}>{i > 0 ? " " : ""}<b>{l.servers.join(", ")}</b>: {l.label}.{i === 0 ? ` ${b.note}` : ""}</span>)}
                </li>
              ))}
            </ol>
          </div>
        )}
        {snapshotLine(proof) && <p data-testid="proof-snapshots" className="text-sm text-muted">{snapshotLine(proof)}</p>}
        {proof.auto && (
          <div data-testid="proof-auto" className="flex flex-col gap-1 rounded-2xl border-2 border-go p-4">
            <b>⚡ This fix started with no Approve.</b>
            <p className="text-sm">Its fix type, “{typeName(proof.auto.type)}”, was promoted by <b>{proof.auto.promotedBy}</b> on {when(proof.auto.promotedAt)}, after a clean record. A fix of a promoted type starts when its notice is dropped.</p>
            <p className="text-sm text-muted">The same fixed command, read-back and scanner check as an approved fix. A fix that does not hold ends the promotion at once.</p>
          </div>
        )}
        {proof.critical && (
          <div data-testid="proof-critical" className="flex flex-col gap-1 rounded-2xl border-2 border-crit p-4">
            <b>🚨 A critical fix: two approvals.</b>
            <ul className="text-sm">{proof.critical.why.map((w) => <li key={w}>{w}</li>)}</ul>
            <p className="text-sm">The notice arrived {when(proof.critical.receivedAt)}. This fix was finished {span(Date.parse(proof.finishedAt) - Date.parse(proof.critical.receivedAt))} later. The limit is 7 days.</p>
            <p className="text-sm text-muted">{proof.mode === "LAB" ? "The names were picked on this Mac. There is no sign-in: a name is not proof of who it was." : "Sample names, by role. Nobody signed in and nothing real ran."}</p>
          </div>
        )}
        {proof.summary && (
          <div className="rounded-2xl bg-surface-2 p-4">
            <p>🤖 {proof.summary}</p>
            <p className="text-sm text-muted">Written by the AI agent from the facts below. It only reads.</p>
          </div>
        )}
        {proof.scanner && (
          <p data-testid="scanner" className={proof.scanner.state === "agrees" ? "font-bold text-ok" : "text-muted"}>
            {proof.scanner.state === "agrees" ? "✅" : proof.scanner.state === "disagrees" ? "⚠️" : "⏳"} Second check: {proof.scanner.note}
          </p>
        )}
        <div className="overflow-x-auto">
          {/* On a phone each row is a small card: the table never needs to scroll sideways (validation #57/7). */}
          <table className="w-full border-collapse text-left max-sm:block">
            <thead className="max-sm:hidden"><tr className="text-sm uppercase tracking-wide text-muted">
              <th className="border-b border-line py-2 pr-4">Server</th><th className="border-b border-line py-2 pr-4">Fix</th>
              <th className="border-b border-line py-2 pr-4">Result</th><th className="border-b border-line py-2">Check</th>
            </tr></thead>
            <tbody className="max-sm:block">
              {proof.results.map((r) => (
                <tr key={`${r.server}-${r.pkg}`} data-testid="proof-row" className="max-sm:block max-sm:border-b max-sm:border-line max-sm:py-2">
                  <td className="border-b border-line py-2 pr-4 font-bold max-sm:block max-sm:border-0 max-sm:py-0">{r.server}</td>
                  <td className="border-b border-line py-2 pr-4 max-sm:block max-sm:border-0 max-sm:py-0">{r.pkg} → {r.fixedVersion}{r.cves?.length ? <span data-testid="proof-cves" className="block text-sm text-muted">{r.cves.join(", ")}</span> : null}
                    {r.how ? <span data-testid="proof-how" className="block text-sm text-muted">🔧 {r.how}</span> : null}</td>
                  <td className="border-b border-line py-2 pr-4 whitespace-nowrap max-sm:block max-sm:border-0 max-sm:py-0">{result[r.status] ?? r.status}</td>
                  <td className="border-b border-line py-2 text-muted max-sm:block max-sm:border-0 max-sm:py-0">{r.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PartialState proof={proof} />
        {rest.length > 0 && (
          <div>
            <p className="font-bold">🙋 Still open</p>
            <ul className="list-disc pl-6">{rest.map((o) => <li key={o}>{o}</li>)}</ul>
          </div>
        )}
      </Card>
    </div>
  );
}

const LEFT_OUT: Record<LeftOut["kind"], { icon: string; head: string }> = {
  skipped: { icon: "⏭️", head: "Skipped on purpose" }, person: { icon: "🙋", head: "Needs a person" }, unread: { icon: "❓", head: "Could not read" },
};

/**
 * Every affected item that this fix did not close, so the proof tells the whole advisory: skipped on purpose (by whom),
 * needs a person, or could not be read. With a row that needs a person or could not be read, the proof says it is not complete.
 */
function LeftOutBlock({ items }: { items: LeftOut[] }) {
  if (!items.length) return null;
  const open = items.some((l) => l.kind !== "skipped");
  return (
    <div data-testid="proof-left-out" className={`flex flex-col gap-2 rounded-2xl border-2 p-4 ${open ? "border-warn" : "border-line"}`}>
      <b>{open ? "⚠️ Not complete. Some items are still open:" : "Not part of this fix:"}</b>
      {(["skipped", "person", "unread"] as const).map((kind) => {
        const mine = items.filter((l) => l.kind === kind);
        if (!mine.length) return null;
        return (
          <div key={kind} data-testid={`left-out-${kind}`}>
            <p className="font-bold">{LEFT_OUT[kind].icon} {LEFT_OUT[kind].head}: {mine.length}</p>
            <ul className="list-disc pl-6">
              {mine.map((l, i) => (
                <li key={i}>
                  <b>{l.what}</b>{l.servers.length ? ` on ${l.servers.length} server${l.servers.length === 1 ? "" : "s"} (${l.servers.join(", ")})` : ""}
                  {l.kind === "skipped" && l.by ? `, by ${l.by}` : ""}. {l.note.startsWith("Could not be read") ? "A person reads it." : l.note}
                  {l.cves.length > 0 && <span className="block text-sm text-muted">{l.cves.join(", ")}</span>}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** Approver, doer and reviewer of a log line that changed something (Goal 8). */
function Roles({ entry: e }: { entry: LedgerEntry }) {
  const p = e.proof ?? e.patch ?? e.image ?? e.rules ?? e.tidy;
  if (!p?.approver) return null;
  const second = e.proof?.secondApprover;
  return (
    <span data-testid="audit-roles" className="text-sm text-muted">
      {e.proof?.auto ? <>⚡ No Approve. Notice dropped by <b>{p.approver}</b> · ⭐ Fix type promoted by <b>{e.proof.auto.promotedBy}</b></> : <>👤 Approved by <b>{p.approver}</b></>}{second ? <> · 👥 {e.mode === "LAB" ? "Management approval" : "Second approval"} by <b>{second}</b></> : null}{p.doer ? <> · ⚙️ Done by {p.doer}</> : null}{p.reviewer ? <> · 🔎 Checked by {p.reviewer}</> : null}
    </span>
  );
}

/** AWS's own record of a log line (Goal 15): what CloudTrail event history says about it. Read on request; it changes nothing. */
function AwsRecord({ entry }: { entry: LedgerEntry }) {
  const [trail, setTrail] = useState<Trail | null>(entry.trail ?? null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Only for a line of this Mac whose work ran as the bridge role: such a line has the name of its AWS session.
  if (entry.mode !== "LAB" || entry.imported || !entry.awsSession) return null;
  async function read() {
    setOpen(true);
    if (trail?.final) return;
    setBusy(true);
    setError("");
    try { setTrail(await labTrail(entry.id)); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  return (
    <div className="flex flex-col gap-2" data-testid="trail-box">
      <div>
        <Button size="sm" variant="quiet" data-testid="trail-open" disabled={busy} onClick={() => (open && trail?.final ? setOpen(false) : void read())}>
          🛰️ {busy ? "Asking AWS…" : open && trail?.final ? "Hide AWS's own record" : open ? "AWS's own record: read again" : "AWS's own record"}
        </Button>
      </div>
      {open && error && <p role="alert" className="text-sm font-bold text-warn">⚠️ {error}</p>}
      {open && trail && !busy && (
        <div data-testid="trail" data-state={trail.state} data-writes={trail.writes.length} className="rounded-2xl bg-surface-2 p-4 text-sm">
          <p className="font-bold">{trail.note}</p>
          {trail.writes.length > 0 && (
            <table className={`mt-2 w-full text-left ${PHONE.table}`}>
              <thead className={PHONE.head}><tr className="text-muted"><th className="pr-3">Time</th><th className="pr-3">Call</th><th>About</th></tr></thead>
              <tbody className={PHONE.body}>
                {trail.writes.map((w, i) => (
                  <tr key={`${w.at}-${w.name}-${i}`} data-testid="trail-write" data-name={w.name} className={`border-t border-line ${PHONE.row}`}>
                    <td data-label="Time" className={`tabular pr-3 ${PHONE.cell}`}>{when(w.at)}</td><td data-label="Call" className={`pr-3 font-bold ${PHONE.cell}`}>{w.service}: {w.name}{w.failed ? ` (failed: ${w.failed})` : ""}</td><td data-label="About" className={PHONE.cell}>{w.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-2 text-muted">From AWS CloudTrail event history, which AWS keeps for 90 days. This page only reads it.{trail.final ? " This record is now kept in the log." : ""}</p>
        </div>
      )}
    </div>
  );
}
