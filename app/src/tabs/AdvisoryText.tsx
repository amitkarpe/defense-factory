import { advisoryUrl } from "../core/alas.ts";
import { osvUrl } from "../core/osv.ts";

/** An advisory id: Amazon Linux 2023, GitHub, or the Python advisory database. The only text that becomes a link, and the link is built from the id alone (the rest of the line stays plain text). */
const ADVISORY = /\b(ALAS2023-\d{4}-\d{3,5}|GHSA(?:-[2-9cfghjmpqrvwx]{4}){3}|PYSEC-\d{4}-\d{1,6})\b/g;
const urlOf = (id: string): string => (id.startsWith("ALAS") ? advisoryUrl(id) : osvUrl(id));

/** A line of text where every advisory id opens the page of its own source, so a person can check the fixed version in one click. */
export function AdvisoryText({ text }: { text: string }) {
  return <>{text.split(ADVISORY).map((part, i) => i % 2
    ? <a key={i} href={urlOf(part)} target="_blank" rel="noopener noreferrer" className="underline">{part}</a>
    : part)}</>;
}
