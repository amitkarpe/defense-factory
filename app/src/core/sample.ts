// Sample data (Issue #77): the Operations cards answer from invented data unless the lab is on screen.
// A sample proof is marked by its doer. Its words must not say that AWS or Prowler read anything back.

/** The doer of every sample proof. */
export const SAMPLE_DOER = "Sample data. Nothing real ran.";

// The people of sample data, by role (Amit, 11 Nov 2026, for the demo films). The rules are the lab's: the engineer drops
// notices and approves fixes; only a manager promotes a fix type. The lab keeps its own names (the people list, or "Ops engineer (you)").
/** The person at the page on sample data: drops notices, approves fixes, can stop automation. */
export const SAMPLE_ENGINEER = "L1 ops engineer (you)";
/** On sample data only a manager promotes, as in the lab (the bridge refuses the ops engineer). */
export const SAMPLE_MANAGER = "Manager";
/** What the engineer reads before the manager promotes. */
export const SAMPLE_PROMOTE_WHY = "You are the L1 ops engineer. Only a manager can promote a fix type; in the lab the bridge refuses the ops engineer. On sample data the Manager promotes it.";

/**
 * On sample data the Team leader gives the second approval of a critical fix, as a manager does in the lab (Goal 8):
 * the L1 ops engineer approves first, then the Team leader. Nothing runs before the second approval.
 */
export const SAMPLE_TEAM_LEADER = "Team leader";

// The first approval of a critical sample fix (validation #91/2, #91/4). Its log line says where it stands: it waits, the Team leader
// decided, or it ended because the page was reloaded (the waiting fix lives in the page only, as in the lab bridge's memory).
export const SAMPLE_FIRST_WAITS = "First approval of a critical fix. It waits for the Team leader's approval. Nothing has run yet.";
export const SAMPLE_FIRST_APPROVED = "First approval of a critical fix. The Team leader gave the second approval: see the approved line.";
export const SAMPLE_FIRST_DECLINED = "First approval of a critical fix. The Team leader did not approve it. Nothing ran.";
export const SAMPLE_FIRST_ENDED = "First approval of a critical fix. It ended before the Team leader's approval: the page was reloaded, or 6 hours passed. Nothing ran. Drop the file again.";
/** The Audit label of a sample first approval, and the kind filter's name for it: one name (validation #91/4). */
export const SAMPLE_FIRST_KIND = "First approval of a critical fix";

/** Validation #91/5: on sample data a promoted fix type does not start by itself. The lab starts it when its notice is dropped. */
/** The Earned automation card on sample data says what really happens: nothing starts by itself. The lab wording stays as it is. */
export const SAMPLE_CARD_INTRO = "A fix type with a clean record can be promoted. In the lab a promoted type runs with no Approve. On sample data you still press Approve.";
export const SAMPLE_PROMOTED_PILL = "⚡ Promoted · sample: press Approve";
export const SAMPLE_PROMOTE_BULLET = "From now on this fix type is promoted. On sample data you still press Approve. In the lab its fixes start when the notice is dropped.";
export const SAMPLE_PROMOTE_BUTTON = `⭐ ${SAMPLE_MANAGER} promotes this fix type`;
export const SAMPLE_STOP_ASK = "Stop the promotion? In the lab a fix of this type then waits for Approve again.";
/** The Audit tab's name for a sample promotion, and its outcome. A lab line keeps "runs with no Approve". */
export const SAMPLE_PROMOTED_KIND = "Fix type promoted (sample: press Approve)";
export const SAMPLE_PROMOTED_OUTCOME = "From now on this fix type counts as promoted. On sample data you still press Approve. In the lab its fixes start with no Approve.";
export const SAMPLE_NO_AUTO = "On sample data a promoted fix type does not start by itself: press Approve. In the lab it starts when its notice is dropped.";

/** True for a proof that was made from sample data. */
export const isSampleProof = (proof: { doer?: string }): boolean => proof.doer === SAMPLE_DOER;
