import { useState } from "react";
import type { LedgerEntry, Proof } from "../core/ledger.ts";
import { summarize } from "../core/ledger.ts";
import { Button, Card, Pill, when } from "../ui.tsx";

const COMING = [
  { icon: "🩹", title: "Weekly patching", text: "AWS Patch Manager on a schedule" },
  { icon: "🗓️", title: "Monthly image refresh", text: "New server images every month" },
  { icon: "📏", title: "Rule checks", text: "Open ports, encryption, logging" },
  { icon: "💰", title: "Cost and tidy-up", text: "Idle servers, old snapshots" },
];

export function Operations() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-4xl font-bold leading-tight">Routine work</h2>
        <p className="text-muted">Coming after the Security flow. Same pattern: prepare, approve, proof.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {COMING.map((c) => (
          <Card key={c.title} className="flex flex-col gap-1">
            <span className="text-4xl leading-none" aria-hidden="true">{c.icon}</span>
            <b className="mt-2 text-xl">{c.title}</b>
            <span className="text-muted">{c.text}</span>
            <Pill className="mt-2 self-start bg-surface-2 text-muted">Not built yet</Pill>
          </Card>
        ))}
      </div>
    </div>
  );
}

const KIND: Record<LedgerEntry["kind"], string> = { drop: "📄 Files dropped", approved: "✅ Approved", declined: "🛑 Declined" };

function OriginPill({ mode, approval }: { mode?: string; approval?: string }) {
  if (mode !== "LAB") return <Pill className="border border-dashed border-muted text-muted">Sample</Pill>;
  return (
    <>
      <Pill className="bg-brand-soft font-bold">🧪 Lab</Pill>
      {approval === "TEST" && <Pill className="bg-warn-bg text-warn">Test approval by agent. Not a human approval.</Pill>}
    </>
  );
}

export function Audit({ entries, onOpenProof, onClear, canClear }: { entries: LedgerEntry[]; onOpenProof: (p: Proof) => void; onClear: () => void; canClear: boolean }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-4xl font-bold leading-tight">Who approved what</h2>
        <p className="text-muted">Every drop and every decision leaves a line here.</p>
      </div>
      {entries.length === 0 && <Card className="text-muted">Nothing yet. Drop a file in the Security tab.</Card>}
      <ul className="flex flex-col gap-3">
        {entries.map((e) => (
          <li key={e.id}>
            <Card className="flex flex-col gap-1 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-xl">{KIND[e.kind]}</b>
                <span className="tabular text-sm text-muted">{when(e.at)}</span>
              </div>
              <span>{e.what}</span>
              <span className="text-muted">{e.outcome}</span>
              {e.agent && <span className="text-sm text-muted">🤖 {e.agent}</span>}
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted">{e.who}</span>
                <OriginPill mode={e.mode} approval={e.approval} />
                {e.proof && <Button size="sm" onClick={() => onOpenProof(e.proof!)}>Open proof</Button>}
              </div>
            </Card>
          </li>
        ))}
      </ul>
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

export function ProofPage({ proof, onBack }: { proof: Proof; onBack: () => void }) {
  const sum = summarize(proof.results);
  const result: Record<string, string> = { fixed: "✅ Fixed", "not-fixed": "⚠️ Not fixed", "needs-person": "🙋 Needs a person" };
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
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          <dt className="text-muted">Advisory</dt><dd className="font-bold">{proof.plan.files.join(", ")}</dd>
          <dt className="text-muted">Approved by</dt><dd className="font-bold">{proof.approver ?? "Ops engineer (you)"}</dd>
          {proof.doer && <><dt className="text-muted">Done by</dt><dd className="font-bold">{proof.doer}</dd></>}
          {proof.reviewer && <><dt className="text-muted">Checked by</dt><dd className="font-bold">{proof.reviewer}</dd></>}
          <dt className="text-muted">Approved</dt><dd className="tabular font-bold">{when(proof.plan.createdAt)}</dd>
          <dt className="text-muted">Finished</dt><dd className="tabular font-bold">{when(proof.finishedAt)}</dd>
          <dt className="text-muted">Plan fingerprint</dt><dd className="font-mono text-sm">{proof.plan.digest.slice(0, 16)}</dd>
        </dl>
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
          <table className="w-full border-collapse text-left">
            <thead><tr className="text-sm uppercase tracking-wide text-muted">
              <th className="border-b border-line py-2 pr-4">Server</th><th className="border-b border-line py-2 pr-4">Fix</th>
              <th className="border-b border-line py-2 pr-4">Result</th><th className="border-b border-line py-2">Check</th>
            </tr></thead>
            <tbody>
              {proof.results.map((r) => (
                <tr key={`${r.server}-${r.pkg}`}>
                  <td className="border-b border-line py-2 pr-4 font-bold">{r.server}</td>
                  <td className="border-b border-line py-2 pr-4">{r.pkg} → {r.fixedVersion}</td>
                  <td className="border-b border-line py-2 pr-4 whitespace-nowrap">{result[r.status] ?? r.status}</td>
                  <td className="border-b border-line py-2 text-muted">{r.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {proof.openItems.length > 0 && (
          <div>
            <p className="font-bold">🙋 Still open</p>
            <ul className="list-disc pl-6">{proof.openItems.map((o) => <li key={o}>{o}</li>)}</ul>
          </div>
        )}
      </Card>
    </div>
  );
}
