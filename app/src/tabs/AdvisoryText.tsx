import { advisoryUrl } from "../core/alas.ts";

/** An Amazon Linux 2023 advisory id. The only text that becomes a link, and the link is built from it alone (the rest of the line stays plain text). */
const ADVISORY = /\b(ALAS2023-\d{4}-\d{3,5})\b/g;

/** A line of text where every ALAS advisory id opens Amazon's own page for it, so a person can check the fixed version in one click. */
export function AdvisoryText({ text }: { text: string }) {
  return <>{text.split(ADVISORY).map((part, i) => i % 2
    ? <a key={i} href={advisoryUrl(part)} target="_blank" rel="noopener noreferrer" className="underline">{part}</a>
    : part)}</>;
}
