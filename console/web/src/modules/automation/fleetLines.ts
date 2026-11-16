// Row 63 (Goal 42, M4 slice 4.3): the two lines of the old Fleet card that the page keeps. The plan is the old card's
// own words for a fleet of the sample's eight servers, with the saved batch size; the state says whether a fix that
// restarts a server may start now, from the saved window and one moment. Pure: the settings and the moment come in.
import { batchPlanText } from '../../../../../app/src/core/batches.ts';
import { hh, windowOpen, type RestartWindow } from '../../../../../app/src/core/fleet.ts';
import { plural } from '../../../../../app/src/core/plural.ts';
import { SAMPLE_SERVERS } from '../../../../../app/src/core/samplenotice.ts';

/** The old card's example fleet: the sample's eight servers. */
export const SAMPLE_FLEET_SERVERS = SAMPLE_SERVERS.length;

export interface FleetLine {
  label: string;
  value: string;
}

/** The window state in the old card's words: a start is open, or it waits for the window (a manager may start it anyway). */
export function windowState(window: RestartWindow | null, now: Date): string {
  if (!window) return 'No window: a restart may start at any time.';
  if (windowOpen(window, now)) return 'Open now: a fix that restarts a server may start.';
  return `Closed now: a fix that restarts a server waits until ${hh(window.start)}. A manager can start one anyway, with a reason.`;
}

/** The two lines: the example plan for the saved batch size, and the window state at this moment. */
export function fleetLines(
  batchSize: number,
  window: RestartWindow | null,
  now: Date,
  servers = SAMPLE_FLEET_SERVERS,
): FleetLine[] {
  return [
    { label: `Example plan of ${plural(servers, 'server')}`, value: `${batchPlanText(servers, batchSize)}.` },
    { label: 'Restart window', value: windowState(window, now) },
  ];
}
