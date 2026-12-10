// Goal AE (#626): the servers this product did not set up. They are read, never changed.
import { useEffect, useState } from 'react';
import type { Watched, WatchedServer } from '../../../../../app/src/core/watch.ts';
import { watchedSummary } from '../../../../../app/src/core/watch.ts';
import type { PageModule, ViewKit } from '../../kernel/module.ts';
import { AlertIcon, Badge, Banner, Button, Fields, ListIcon } from '../../kernel/ui/index.ts';

const day = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-GB', {
    timeZone: 'Asia/Singapore',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const SHOWN = 12;

function Server({ s, kit }: { s: WatchedServer; kit: ViewKit }) {
  const [said, setSaid] = useState('');
  const ask = async () => {
    try {
      await kit.post('/v1/watch/change', { server: s.name });
    } catch (e) {
      setSaid(e instanceof Error ? e.message : 'It could not be asked.');
    }
  };
  const first = s.missing.slice(0, SHOWN).map((p) => `${p.name} (${p.severity})`);
  return (
    <section aria-label={s.name} data-watched={s.name}>
      <h3>
        {s.name} <Badge tone="plain">watched, not managed</Badge>
      </h3>
      <Fields
        fields={[
          { label: 'System', value: s.system },
          {
            label: 'State',
            value:
              s.state === 'cannot be read'
                ? `Cannot be read. ${s.why}`
                : s.missing.length
                  ? `${s.missing.length} patches missing`
                  : 'No patch missing on the last scan',
          },
          { label: 'Patch Manager scan', value: s.scannedAt ? day(s.scannedAt) : 'none' },
          ...(first.length
            ? [
                {
                  label: 'Missing',
                  value: `${first.join(', ')}${s.missing.length > SHOWN ? `, and ${s.missing.length - SHOWN} more` : ''}`,
                },
              ]
            : []),
        ]}
      />
      <Button look="plain" onClick={() => void ask()}>
        Patch this server
      </Button>
      {said && (
        <Banner tone="warn" icon={AlertIcon}>
          {said}
        </Banner>
      )}
    </section>
  );
}

function WatchedView({ kit }: { kit: ViewKit }) {
  const [data, setData] = useState<(Watched & { note?: string }) | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let on = true;
    kit
      .get<Watched & { note?: string }>('/v1/watch/servers')
      .then((d) => on && setData(d))
      .catch((e: unknown) => on && setError(e instanceof Error ? e.message : 'It could not be read.'));
    return () => {
      on = false;
    };
  }, [kit]);
  if (error)
    return (
      <Banner tone="danger" icon={AlertIcon}>
        {error} Nothing was read, so nothing here says any server is up to date.
      </Banner>
    );
  if (!data) return <p>Reading the servers…</p>;
  return (
    <>
      <p data-testid="watched-summary">
        {watchedSummary(data)} Read {day(data.readAt)}. {data.note}
      </p>
      <p>Watch only: Defense Factory did not set these servers up, and it changes nothing on them.</p>
      {data.servers.map((s) => (
        <Server key={s.name} s={s} kit={kit} />
      ))}
    </>
  );
}

export const watchPages: PageModule = {
  id: 'watch',
  pages: [
    {
      kind: 'view',
      group: 'main',
      path: '/watched',
      title: 'Watched servers',
      icon: ListIcon,
      View: WatchedView,
    },
  ],
};
