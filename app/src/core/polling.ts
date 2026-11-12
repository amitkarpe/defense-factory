// Issue #213: how long a page waits before it asks the bridge about a run, and when it gives up.
// The run goes on in the bridge even when the page loses it, so the page must not give up in a minute and show the old proposal again.

/** After 30 misses in a row (the bridge is gone for a while, or the network) the page asks every 10 seconds, not at its usual pace. */
export const pollWait = (misses: number, base = 2000): number => (misses >= 30 ? 10_000 : base);

/** The page gives up only after about 30 minutes of misses (30 fast ones, then 180 slow ones), and then tells the person to look in Audit. */
export const lostContact = (misses: number): boolean => misses >= 30 + 180;
