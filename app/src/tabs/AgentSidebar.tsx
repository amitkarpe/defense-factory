// The live agent sidebar (Goal 14): the AI agent's steps as they happen. Watch only: no chat box, no button that starts anything.
// The bridge sends AG-UI-shaped events on one local route (/api/agent/events, 127.0.0.1 only).

import { useEffect, useMemo, useState } from "react";
import { foldSteps, type AgentEvent } from "../core/agentsteps.ts";
import { Button, Card, Pill } from "../ui.tsx";

/** The time of a step, in SGT, like the rest of the page: "21:13:05". */
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { timeZone: "Asia/Singapore", hour12: false });

/** Reads the feed while the sidebar is open. "off" when the bridge does not answer (sample data). */
function useAgentFeed(open: boolean): { events: AgentEvent[]; state: "connecting" | "live" | "off" } {
  const [events, setEvents] = useState<AgentEvent[]>([]);
  const [state, setState] = useState<"connecting" | "live" | "off">("connecting");
  useEffect(() => {
    if (!open) return;
    setState("connecting");
    setEvents([]); // a new connection gets the recent steps again from the bridge
    let source: EventSource;
    try { source = new EventSource("/api/agent/events"); } catch { setState("off"); return; }
    source.onopen = () => setState("live");
    source.onerror = () => setState(source.readyState === EventSource.CLOSED ? "off" : "connecting");
    source.onmessage = (m) => {
      try {
        const e = JSON.parse(String(m.data)) as AgentEvent;
        setEvents((all) => [...all, e].slice(-300)); // a reconnect sends Last-Event-ID, so the bridge never sends an event twice
      } catch { /* not an event: skipped */ }
    };
    return () => source.close();
  }, [open]);
  return { events, state };
}

export function AgentSidebar({ open, onClose, lab }: { open: boolean; onClose: () => void; lab: boolean }) {
  const { events, state } = useAgentFeed(open && lab);
  const rows = useMemo(() => foldSteps(events), [events]);
  if (!open) return null;
  return (
    <aside data-testid="agent-sidebar" aria-label="What the AI agent does"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col gap-3 overflow-y-auto border-l-2 border-line bg-surface p-5 shadow-xl">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-2xl font-bold">🤖 The AI agent, live</h2>
        <Button size="sm" variant="quiet" onClick={onClose}>Close</Button>
      </div>
      <p className="text-sm text-muted">Watch only. The agent reads notices and writes summaries. It has no tools and cannot start anything.</p>
      {!lab && <Card data-testid="agent-off" className="text-muted">Sample data: the AI agent does not run. Its steps show here in the lab.</Card>}
      {lab && <Pill data-testid="agent-feed" data-state={state} className="self-start bg-surface-2">{state === "live" ? "🟢 Live" : state === "off" ? "⚪ The bridge does not answer" : "… Connecting"}</Pill>}
      {lab && rows.length === 0 && <p className="text-muted">No step yet. Drop a notice as free text in the Security tab.</p>}
      <ol className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.runId} data-testid="agent-step" data-state={r.state}>
            <Card className="flex flex-col gap-1 p-4">
              <div className="flex items-center justify-between gap-2">
                <b>{r.state === "running" ? "⏳" : r.state === "done" ? "✅" : "⚠️"} {r.step}</b>
                <span className="tabular text-sm text-muted">{clock(r.started)}</span>
              </div>
              {r.what && <span className="text-sm">{r.what}</span>}
              {(r.note || r.seconds !== undefined) && <span className="text-sm text-muted">{[r.note, r.seconds !== undefined ? `${r.seconds} s` : ""].filter(Boolean).join(". ")}</span>}
            </Card>
          </li>
        ))}
      </ol>
    </aside>
  );
}
