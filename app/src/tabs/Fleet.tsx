// The Operations tab's fleet card (Goal 33): how many servers a fix touches at once. A manager chooses; every change is a line of the log.
// The restart window: the hours (Singapore time) in which a fix that restarts a server may start. Outside it a manager can start one anyway, with a reason.

import { useCallback, useEffect, useState } from "react";
import { labFleet, labSetFleet, opsMode, type Fleet, type FleetChange } from "../backend.ts";
import { BATCH_SIZES, hh, windowOpen, windowText } from "../core/fleet.ts";
import { batchPlanText } from "../core/batches.ts";
import { Button, Card } from "../ui.tsx";
import { OriginPill } from "./Other.tsx";

const HOURS = Array.from({ length: 24 }, (_, i) => i);

export function FleetSettingsCard({ onLedger }: { onLedger: () => void }) {
  const [now, setNow] = useState<Fleet | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => labFleet().then((f) => { setNow(f); }, (e: Error) => { setProblem(e.message); }), []);
  useEffect(() => { void load(); }, [load]);

  async function change(c: FleetChange) {
    if (busy) return;
    setBusy(true); setProblem("");
    try { await labSetFleet(c); } catch (e) { setProblem((e as Error).message); }
    await load();
    onLedger();
    setBusy(false);
  }
  const choose = (size: number) => { if (size !== now?.settings.batchSize) void change({ batchSize: size }); };
  const [from, setFrom] = useState(2), [to, setTo] = useState(5);
  useEffect(() => { const w = now?.settings.window; if (w) { setFrom(w.start); setTo(w.end); } }, [now]);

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
              <Button key={n} variant={n === size ? "go" : "outline"} data-testid={`fleet-size-${n}`} aria-pressed={n === size} disabled={busy} onClick={() => choose(n)}>{n}</Button>
            ))}
          </div>
          <p data-testid="fleet-plan" className="text-muted">🧩 Example, 8 servers: {batchPlanText(8, size)}.</p>
          <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Restart window">
            <b>Restart window</b>
            <label className="flex items-center gap-2">from
              <select data-testid="fleet-window-start" className="rounded-xl border border-line bg-card px-3 py-2" value={from} disabled={busy} onChange={(e) => setFrom(Number(e.target.value))}>
                {HOURS.map((h) => <option key={h} value={h}>{hh(h)}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2">to
              <select data-testid="fleet-window-end" className="rounded-xl border border-line bg-card px-3 py-2" value={to} disabled={busy} onChange={(e) => setTo(Number(e.target.value))}>
                {HOURS.map((h) => <option key={h} value={h}>{hh(h)}</option>)}
              </select>
            </label>
            <span className="text-muted">Singapore time</span>
            <Button variant="go" data-testid="fleet-window-set" disabled={busy || from === to} onClick={() => void change({ window: { start: from, end: to } })}>Set window</Button>
            <Button variant="outline" data-testid="fleet-window-clear" disabled={busy || !now.settings.window} onClick={() => void change({ window: null })}>No window</Button>
          </div>
          <p data-testid="fleet-window-state" className="text-muted">
            🚪 {now.settings.window
              ? <>Window: {windowText(now.settings.window)}. {windowOpen(now.settings.window, new Date()) ? "Open now: a fix that restarts a server may start." : `Closed now: a fix that restarts a server waits until ${hh(now.settings.window.start)}. A manager can start one anyway, with a reason.`}</>
              : <>{windowText(null)}.</>}
          </p>
        </>
      )}
    </Card>
  );
}
