import type { ClockPart } from "../core/critical.ts";
import { cn } from "../ui.tsx";

/** One part of the clock of a critical notice (Goal 8): the 72-hour reply or the 7-day fix. Red when the time is over. */
export function ClockChip({ label, part, testid }: { label: string; part: ClockPart; testid: string }) {
  const cls = part.state === "overdue" || part.state === "late" ? "bg-crit-bg text-crit" : part.state === "met" ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn";
  const icon = part.state === "overdue" ? "🔴" : part.state === "late" ? "⚠️" : part.state === "met" ? "✅" : "⏳";
  return <span data-testid={testid} data-state={part.state} className={cn("rounded-full px-3 py-1 text-sm font-bold", cls)}>{icon} {label}: {part.text}</span>;
}
