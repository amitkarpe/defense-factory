// Sample data (Issue #77): the Operations cards answer from invented data unless the lab is on screen.
// A sample proof is marked by its doer. Its words must not say that AWS or Prowler read anything back.

/** The doer of every sample proof. */
export const SAMPLE_DOER = "Sample data. Nothing real ran.";

/** On sample data only a manager promotes, as in the lab (the bridge refuses the ops engineer). This is the sample manager. */
export const SAMPLE_MANAGER = "Sample Manager (Manager)";
/** What the ops engineer reads before the sample manager promotes. */
export const SAMPLE_PROMOTE_WHY = "You are the ops engineer. Only a manager can promote a fix type; in the lab the bridge refuses the ops engineer. On sample data the sample manager promotes it.";

/** True for a proof that was made from sample data. */
export const isSampleProof = (proof: { doer?: string }): boolean => proof.doer === SAMPLE_DOER;
