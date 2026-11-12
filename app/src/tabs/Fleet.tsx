// The Operations tab's fleet card (Goal 33): how many servers a fix touches at once. A manager chooses; every change is a line of the log.
// A restart window (when a fix that restarts a server may run) joins this card in the next milestone.

import { useCallback, useEffect, useState } from "react";
import { labFleet, labSetFleet, opsMode, type Fleet } from "../backend.ts";
import { BATCH_SIZES } from "../core/fleet.ts";
import { batchPlanText } from "../core/batches.ts";
import { Button, Card } from "../ui.tsx";
import { OriginPill } from "./Other.tsx";

export function FleetSettingsCard({ onLedger }: { onLedger: () => void }) {
  const [now, setNow] = useState<Fleet | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => labFleet().then((f) => { setNow(f); }, (e: Error) => { setProblem(e.message); }), []);
  useEffect(() => { void load(); }, [load]);

  async function choose(size: number) {
    if (busy || size === now?.settings.batchSize) return;
    setBusy(true); setProblem("");
    try { await labSetFleet(size); } catch (e) { setProblem((e as Error).message); }
    await load();
    onLedger();
    setBusy(false);
  }

  const size = now?.settings.batchSize;
  return (
    <Card className="flex flex-col gap-4" data-testid="fleet">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-4xl leading-none" aria-hidden="true">🚢</span>
          <div>
            <b className="text-2xl">Fleet</b>
            <p className="text-muted">How many servers a fix touches at once. The first server always goes alone. Only a manager changes it.</p>
          </div>
        </div>
        <OriginPill mode={opsMode()} />
      </div>
      {problem && <p data-testid="fleet-problem" role="alert" className="rounded-2xl bg-warn-bg p-3 text-warn">⚠️ {problem}</p>}
      {!now && !problem && <p className="text-muted">Reading the log…</p>}
      {now && size !== undefined && (
        <>
          <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Batch size">
            <b>Batch size</b>
            {BATCH_SIZES.map((n) => (
              <Button key={n} variant={n === size ? "go" : "outline"} data-testid={`fleet-size-${n}`} aria-pressed={n === size} disabled={busy} onClick={() => void choose(n)}>{n}</Button>
            ))}
          </div>
          <p data-testid="fleet-plan" className="text-muted">🧩 Example, 8 servers: {batchPlanText(8, size)}.</p>
        </>
      )}
    </Card>
  );
}
