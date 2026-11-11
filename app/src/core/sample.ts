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

/** True for a proof that was made from sample data. */
export const isSampleProof = (proof: { doer?: string }): boolean => proof.doer === SAMPLE_DOER;
