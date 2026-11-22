// Deferrals (Goal I, #556): the shapes shared by the server and the page. The rules are pure code in app/src/core/deferral.ts.
import type { DeferralEvidence } from '../../app/src/core/deferral.ts';

export {
  DEFER_DEFAULT_DAYS,
  DEFER_MAX_DAYS,
  type DeferralEvidence,
  type DeferralRecord,
} from '../../app/src/core/deferral.ts';

/** One deferral as the page reads it. */
export interface Deferral {
  id: string;
  key: string;
  label: string;
  reason: string;
  /** When the wait stops standing (ISO, UTC). */
  until: string;
  recordedBy: string;
  recordedAt: string;
  endedAt: string | null;
  endedBy: string | null;
  endNote: string | null;
  evidence: DeferralEvidence;
}
