// Sample data (Issue #77): the Operations cards answer from invented data unless the lab is on screen.
// A sample proof is marked by its doer. Its words must not say that AWS or Prowler read anything back.

/** The doer of every sample proof. */
export const SAMPLE_DOER = "Sample data. Nothing real ran.";

/** True for a proof that was made from sample data. */
export const isSampleProof = (proof: { doer?: string }): boolean => proof.doer === SAMPLE_DOER;
