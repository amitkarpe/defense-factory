// AWS's own record of an Audit line, as the page says it (Goal 15; Goal 41, M2): the bridge's note, then the calls
// that changed something, oldest first. A change names its command document (or its stack) too: the old page's trail
// said which command ran, so the console keeps that check. Names only, as the bridge sends them: no account number
// and no resource identifier. Pure: no network and no file system, so the words are tested without a lab.
import type { Trail, TrailEvent } from '../../../../../app/src/core/trail.ts';

/** One change as a person reads it: "SendCommand defense-factory-lab-worker1-update-packages (ssm)". */
const writeWords = (w: TrailEvent): string =>
  [w.name, w.detail, `(${w.service})${w.failed ? ` failed: ${w.failed}` : ''}`].filter(Boolean).join(' ');

/** The whole record as one line. As on the old page, the first five changes are enough to see what ran. */
export const trailWords = (t: Trail): string =>
  [`AWS’s record: ${t.note}`, ...t.writes.slice(0, 5).map(writeWords)].join(' · ');
