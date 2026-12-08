// Goal J (#561): on a missing patch, a person who may ask can look where the package listens on the servers that miss it. It sends
// one read-only command to each server (the server's own socket table); nothing changes. Firewalls and security groups are not read.
import { useState } from 'react';
import type { ServerExposure } from '../../../../../app/src/core/exposure.ts';
import type { ViewKit } from '../../kernel/module.ts';
import { Block, Button } from '../../kernel/ui/index.ts';
import { listenFact, listenLines, type ListenLine } from './exposure.ts';

export function ListenPanel({
  pkg,
  servers,
  kit,
  onRead,
}: {
  pkg: string;
  servers: string[];
  kit: ViewKit;
  /** Goal R: the one-line fact for the score card; "" when the read failed. */
  onRead?(fact: string): void;
}) {
  const [busy, setBusy] = useState(false),
    [lines, setLines] = useState<ListenLine[] | null>(null),
    [why, setWhy] = useState('');
  if (!kit.may('operations.listeners')) return null;
  const look = async () => {
    setBusy(true);
    setWhy('');
    try {
      const answer = await kit.get<{ servers: ServerExposure[]; limits: string }>(
        `/v1/operations/listeners?${servers.map((n) => `server=${encodeURIComponent(n)}`).join('&')}`,
      );
      setLines(listenLines(pkg, servers, answer));
      onRead?.(listenFact(pkg, servers, answer));
    } catch (e) {
      setLines(null);
      onRead?.('');
      setWhy(e instanceof Error ? e.message : 'It failed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Block
      part="listens"
      label="Where it listens"
      title="Where it listens"
      lines={[
        ...(lines ?? [
          {
            text: `Reads the socket table of ${servers.join(', ')} (one read-only command each). Nothing changes on the servers.`,
            quiet: true,
          },
        ]),
        ...(why ? [{ text: why }] : []),
      ]}
    >
      <Button disabled={busy} data-action="listeners-read" onClick={() => void look()}>
        {lines ? 'Look again' : 'Look where it listens'}
      </Button>
    </Block>
  );
}
