// Goal Q (#594): what was decided before about the CVE numbers of a row, each with a link to its line in Audit.
import { Link } from 'react-router';
import { decidedLine, type Decided } from '../../../../contract/decided.ts';

const SHOWN = 8;

/** `found` null: the log was not read, which is never "nothing was decided". */
export function SeenBefore({ found }: { found: readonly Decided[] | null }) {
  return (
    <section aria-label="Seen before" data-part="seen" className="mb-4 flex flex-col gap-2 text-sm">
      <h3 className="font-semibold">Seen before</h3>
      {found === null && <p>Earlier decisions: not read.</p>}
      {found?.length === 0 && <p>No earlier decision in the log names these CVE numbers.</p>}
      {found?.slice(0, SHOWN).map((d, i) => (
        <p key={`${d.entryId} ${i}`}>
          {decidedLine(d)}{' '}
          {/* The search narrows the list to this line, so it opens even when it is far down the log. */}
          <Link
            className="underline"
            to={`/audit?q=${encodeURIComponent(d.entryId)}&open=${encodeURIComponent(d.entryId)}`}
          >
            Open in Audit
          </Link>
        </p>
      ))}
      {found && found.length > SHOWN && (
        <p className="text-muted-foreground">{`${found.length - SHOWN} older ones are in Audit.`}</p>
      )}
      {!!found?.length && (
        <p className="text-muted-foreground">An earlier decision does not decide this row.</p>
      )}
    </section>
  );
}
