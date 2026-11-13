// Issue #213: how long a page waits before it asks the bridge about a run, and when it gives up.
// The run goes on in the bridge even when the page loses it, so the page must not give up in a minute and show the old proposal again.

/** After 30 misses in a row (the bridge is gone for a while, or the network) the page asks every 10 seconds, not at its usual pace. */
export const pollWait = (misses: number, base = 2000): number => (misses >= 30 ? 10_000 : base);

/** The page gives up only after about 30 minutes of misses (30 fast ones, then 180 slow ones), and then tells the person to look in Audit. */
export const lostContact = (misses: number): boolean => misses >= 30 + 180;

/**
 * Follows one job in the bridge until it is done (`state` "done"). The job goes on in the bridge even if the page loses it.
 * Returns the finished job, `{ lost }` after the page gave up (see `lostContact`), or `null` when the tab is gone (`alive()` false):
 * then nothing may be shown or read any more, not even after a failed read (Issue #223).
 */
export async function pollJob<J extends { state: string }>(read: () => Promise<J>, onJob: (j: J) => void, alive: () => boolean, base = 2000): Promise<{ job: J } | { lost: Error } | null> {
  let misses = 0;
  for (;;) {
    await new Promise((r) => setTimeout(r, pollWait(misses, base)));
    if (!alive()) return null;
    try {
      const j = await read();
      if (!alive()) return null;
      misses = 0;
      onJob(j);
      if (j.state === "done") return { job: j };
    } catch (e) {
      if (!alive()) return null;
      if (lostContact(++misses)) return { lost: e as Error };
    }
  }
}
