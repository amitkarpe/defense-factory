import type { LedgerEntry, Proof } from "../core/ledger.ts";
import { OUTCOME_LABEL, replyFor, type Outcome } from "../core/notice.ts";
import { Button, Card, Pill, cn, when } from "../ui.tsx";
import { OriginPill } from "./Other.tsx";

const ICON: Record<Outcome, string> = { fix: "🩹", hosted: "☁️", "not-ours": "🚫", person: "🙋", safe: "✅", handled: "♻️" };

/**
 * The reply for the team that sent a notice: one page, made from the log.
 * Received on, what it applies to, what was done, and the proof. It prints as one page.
 */
export function ReplyPage({ entries, dropId, file, onBack, onOpenProof }: { entries: LedgerEntry[]; dropId: string; file: string; onBack: () => void; onOpenProof: (p: Proof) => void }) {
  const reply = replyFor(entries, dropId, file);
  if (!reply) {
    return (
      <div className="flex flex-col gap-5">
        <div><Button onClick={onBack}>← Back</Button></div>
        <Card className="text-muted">This notice is not in the log any more.</Card>
      </div>
    );
  }
  const open = reply.lines.filter((l) => !l.closed).length;
  return (
    <div className="flex flex-col gap-5" data-testid="reply">
      <div className="no-print flex flex-wrap gap-3">
        <Button onClick={onBack}>← Back</Button>
        <Button onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
      <Card className="print-plain flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-muted">Defense Factory</p>
            <h2 className="text-4xl font-bold leading-tight">Reply to a security notice</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {reply.mode === "LAB" ? <OriginPill mode="LAB" approval={reply.approval} />
              : <Pill className="border border-dashed border-muted text-muted">Sample data. Nothing real was changed.</Pill>}
          </div>
        </div>
        <p data-testid="reply-status" className={cn("rounded-2xl p-4 text-2xl font-bold", reply.closed ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn")}>
          {reply.closed ? "✅ Closed. Nothing more is expected from us." : `⏳ Open: ${open} of ${reply.lines.length} ${reply.lines.length === 1 ? "item" : "items"} not closed yet.`}
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          <dt className="text-muted">Notice</dt><dd className="font-bold">{reply.file}</dd>
          <dt className="text-muted">Received on</dt><dd className="tabular font-bold">{when(reply.receivedAt)}</dd>
          <dt className="text-muted">Items</dt><dd className="font-bold">{reply.lines.length}</dd>
        </dl>
        {reply.sameAs && (
          <p data-testid="reply-same-as" className="rounded-2xl bg-surface-2 p-4">🤖 This notice names no CVE number. The AI agent read it as the same advice as <b>{reply.sameAs.file}</b>, received on {when(reply.sameAs.at)}. The items below are the items of that notice, checked again.</p>
        )}
        <ul className="flex flex-col gap-3">
          {reply.lines.map((l) => (
            <li key={`${l.outcome}-${l.name}`} data-testid={`reply-${l.outcome}`} className="rounded-2xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-xl">{l.name}</b>
                <Pill className={l.closed ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn"}>{ICON[l.outcome]} {OUTCOME_LABEL[l.outcome]}</Pill>
              </div>
              <p className="tabular text-sm text-muted">{l.cves.join(", ")}</p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt className="text-muted">Applies to</dt><dd>{l.appliesTo}</dd>
                <dt className="text-muted">What was done</dt><dd className="font-bold">{l.done}</dd>
                {l.at && <><dt className="text-muted">When</dt><dd className="tabular">{when(l.at)}{l.by ? `, by ${l.by}` : ""}</dd></>}
                {l.proof && <><dt className="text-muted">Proof</dt><dd>
                  <span className="font-mono text-sm">Plan fingerprint {l.proof.plan.digest.slice(0, 16)}</span>
                  <Button size="sm" className="no-print ml-2" onClick={() => onOpenProof(l.proof!)}>Open proof</Button>
                </dd></>}
              </dl>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted">Made from the log of approvals. The scanner decides what is affected; a person approves every fix.</p>
      </Card>
    </div>
  );
}
