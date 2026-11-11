// A notice that says itself: "no action is needed for the service you use" (Goal 20, Issue #99, pilot row A10).
// The AI reader read the kernel versions in such a bulletin as a fix for our servers. The notice's own sentence is the answer, and a person
// sees it quoted. Pure: no network, no file system. The notice is untrusted text, so this only finds a sentence; it changes no version.

import { clean } from "./reader.ts";

/** The services our servers run on. A "no action" sentence counts only when it names one of these, or says "these services" right after naming one. */
const SERVICE_IN_USE = /\b(?:Amazon\s+)?EC2\b/i;
/** Another service named instead: "no action for Lambda" says nothing about our servers. */
const OTHER_SERVICE = /\b(?:AWS\s+)?(?:Lambda|Fargate|S3|RDS|EKS|ECS|EBS|Lightsail|Batch|SageMaker)\b/i;
const NO_ACTION = /\bno\s+(?:customer\s+)?action\s+(?:is\s+|are\s+)?(?:required|needed|necessary)\b|\bdo(?:es)?\s+not\s+require\s+(?:any\s+)?(?:customer\s+)?action\b|\bcustomers\s+(?:do\s+not|don't)\s+need\s+to\s+(?:take\s+)?(?:any\s+)?action\b/i;
/** "unless", "except": the sentence has a condition, and a person reads it. */
const CONDITION = /\b(?:unless|except|only if|if you)\b/i;
const NOT_AFFECTED = /\bnot\s+affected\b/i;

/** The sentences of a notice, cut after a full stop or at a blank line. A line that is wrapped stays in its sentence. */
const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+|\r?\n\s*\r?\n/).map((s) => s.trim()).filter(Boolean);

/**
 * The words of the notice that say no action is needed for the service in use, or null.
 * The sentence "no action" names EC2 itself, or says "these services" after a sentence that names EC2 and says "not affected" or "managed".
 * A sentence with a condition ("unless", "except") does not count, and neither does one that names only another service.
 */
export function noActionNotice(text: string): string | null {
  const all = sentences(text);
  for (let i = 0; i < all.length; i++) {
    const s = all[i];
    if (!NO_ACTION.test(s) || CONDITION.test(s)) continue;
    if (SERVICE_IN_USE.test(s)) return clean(s).slice(0, 300);
    if (OTHER_SERVICE.test(s)) continue;
    const before = all[i - 1] ?? "";
    if (SERVICE_IN_USE.test(before) && NOT_AFFECTED.test(before) && !CONDITION.test(before)) return clean(`${before} ${s}`).slice(0, 300);
  }
  return null;
}

/** The line for the page: what the row says, and the notice's own words. */
export const noActionReason = (quote: string): string => `No action: the notice says so. “${quote}”`;
