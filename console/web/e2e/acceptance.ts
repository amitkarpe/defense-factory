/** What a manager sees after a fix stops. Issue #418 follows the Goal 42 plan: after a fix stopped, a manager sees
 * what changed on each server. These four facts are that story for the lab run. The order of the names is not part of it. */
export const STOPPED_FIX =
  'After a fix stopped, a manager sees what changed on each server: the run stopped, zero of two were fixed, both server names are shown, and the second server was not sent a command.';

/** What of that story is still missing from the words on the page. `held` is the server that must not have been sent a command.
 * That fact is the server's own "What changed" line saying "Not touched" or "not started". "Not fixed" on the note
 * is a different fact, and another server's line does not count. */
export function stoppedFixGaps(text: string, started: string, held: string): string[] {
  const gaps: string[] = [];
  if (!text.includes(started) || !text.includes(held)) gaps.push('both server names');
  const zero = /0 of 2/.test(text) || (/not fixed/i.test(text) && !/[1-9] of 2/.test(text));
  if (!zero) gaps.push('zero of two fixed');
  if (!/stop/i.test(text)) gaps.push('the run stopped');
  const name = held.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const notSent = new RegExp(`What changed on ${name}\\s+(?:Not touched|not started)\\b`, 'i');
  if (!notSent.test(text)) gaps.push('the second server was not sent a command');
  return gaps;
}
