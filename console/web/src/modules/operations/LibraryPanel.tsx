// Goal Z (#616): a person who may ask can look for the CVE numbers of a missing patch inside the libraries of a few app folders on the
// servers that miss it. One read-only command to each server (Trivy, open source). Nothing changes on the servers.
import { useState } from 'react';
import { libraryLines, type ServerLibraries } from '../../../../../app/src/core/libraries.ts';
import type { ViewKit } from '../../kernel/module.ts';
import { Block, Button } from '../../kernel/ui/index.ts';

/** The CVE numbers of a row that the library read can ask for: real ones in LIVE (the sample's invented ones in MOCK, where the answer is invented too). */
export const askedCves = (cves: string[] | undefined, mode: string): string[] =>
  (cves ?? [])
    .filter((c) => (mode === 'LIVE' ? /^CVE-\d{4}-\d{4,7}$/ : /^(?:SAMPLE-)?CVE-[\w-]+$/).test(c))
    .slice(0, 60);

export function LibraryPanel({
  servers: all,
  cves,
  kit,
}: {
  servers: string[];
  cves: string[];
  kit: ViewKit;
}) {
  // The bridge reads at most 20 servers in one ask: the rest is said, never silently left out.
  const servers = all.slice(0, 20);
  const [busy, setBusy] = useState(false),
    [lines, setLines] = useState<{ text: string; quiet?: boolean }[] | null>(null),
    [why, setWhy] = useState('');
  if (!kit.may('operations.libraries')) return null;
  const look = async () => {
    setBusy(true);
    setWhy('');
    try {
      const query = [
        ...servers.map((n) => `server=${encodeURIComponent(n)}`),
        ...cves.map((c) => `cve=${encodeURIComponent(c)}`),
      ];
      const answer = await kit.get<{ servers: ServerLibraries[]; limits: string }>(
        `/v1/operations/libraries?${query.join('&')}`,
      );
      // A server missing from the answer is not read, never "none found".
      const rows = servers.flatMap((name) => {
        const one = answer.servers.find((s) => s.name === name);
        return one ? libraryLines(one, cves) : [`${name}: Not read (this server gave no answer).`];
      });
      setLines([
        ...rows.map((text) => ({ text })),
        ...(all.length > servers.length
          ? [{ text: `${all.length - servers.length} more servers were not asked (20 at most).` }]
          : []),
        { text: answer.limits, quiet: true },
      ]);
    } catch (e) {
      setLines(null);
      setWhy(e instanceof Error ? e.message : 'It failed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Block
      part="libraries"
      label="Libraries inside apps"
      title="Libraries inside apps"
      lines={[
        ...(lines ?? [
          {
            text: `Looks for ${cves.join(', ')} in the libraries of a few app folders on ${servers.join(', ')} (one read-only command each, it can take a minute). Nothing changes on the servers.`,
            quiet: true,
          },
        ]),
        ...(why ? [{ text: why }] : []),
      ]}
    >
      <Button disabled={busy} data-action="libraries-read" onClick={() => void look()}>
        {busy ? 'Looking…' : lines ? 'Look again' : 'Look inside apps'}
      </Button>
    </Block>
  );
}
