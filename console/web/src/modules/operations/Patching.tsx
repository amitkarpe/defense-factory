// The Patching page (docs/foundation/M4.md, slice 1): the old weekly patching card, read only.
// MOCK: the old card's sample. LIVE: the bridge's /api/patching. Scan and install stay on the old page until M5.
import { useEffect, useState } from 'react';
import type { Patching } from '../../../../contract/operations.ts';
import type { ViewKit } from '../../kernel/module.ts';
import {
  Banner,
  DueIcon,
  EmptyState,
  ErrorState,
  FleetIcon,
  ItemList,
  Lead,
  NotCheckedIcon,
  Panel,
  Panels,
  PatchIcon,
  RestartIcon,
  Skeleton,
  Tile,
  Tiles,
  time,
  WaitsIcon,
} from '../../kernel/ui/index.ts';
import { patchingFacts, type Row } from './patching.ts';

const ICONS = { behind: FleetIcon, missing: PatchIcon, restart: RestartIcon, due: DueIcon };
const withTime = (rows: Row[]) =>
  rows.map((r) => ({ ...r, text: [r.text, r.at ? time(r.at) : ''].filter(Boolean).join(' ') }));

export function PatchingView({ kit }: { kit: ViewKit }) {
  const [answer, setAnswer] = useState<Patching | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    kit.get<Patching>('/v1/operations/patching').then(setAnswer, (e: Error) => setError(e.message));
  }, [kit]);
  // A card that could not be read is not checked: an error, never a green page.
  if (error) return <ErrorState title="Patching could not be read. Not checked" text={error} />;
  if (!answer) return <Skeleton />;
  const from = kit.mode === 'MOCK' ? 'Sample data.' : 'From the bridge on this Mac.';
  if (!answer.servers.length)
    return (
      <EmptyState icon={FleetIcon} title="No lab server is running" text={`${from} Nothing to patch.`} />
    );
  const f = patchingFacts(answer);
  return (
    <>
      <Lead>
        {from} AWS Patch Manager, the approved patches of the AWS default list. {answer.summary}
      </Lead>
      {f.running && (
        <Banner tone="warn" icon={WaitsIcon}>
          A scan or an install is running on the old page.
        </Banner>
      )}
      <Tiles>
        {f.tiles.map((t) => (
          <Tile
            key={t.id}
            label={t.label}
            value={t.value}
            tone={t.tone}
            icon={f.checked || t.id === 'due' ? ICONS[t.id as keyof typeof ICONS] : NotCheckedIcon}
            note={t.at ? `${t.note} ${time(t.at)}` : t.note}
          />
        ))}
      </Tiles>
      <Panels wide>
        <Panel title="Servers" hint={`${answer.servers.length} in the lab`}>
          <ItemList rows={withTime(f.servers)} empty="No server." />
        </Panel>
        <Panel title="Rhythm" hint="Read only">
          <ItemList rows={withTime(f.rhythm)} empty="" />
        </Panel>
      </Panels>
      <Panels>
        <Panel title="Missing patches" hint={f.checked ? `${answer.patches} in all` : 'Not checked'}>
          <ItemList
            rows={f.patches}
            empty={f.checked ? 'Every approved patch is installed.' : 'Not checked: no server was scanned.'}
          />
        </Panel>
      </Panels>
    </>
  );
}
