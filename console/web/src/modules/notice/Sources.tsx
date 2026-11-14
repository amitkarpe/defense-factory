// Sources (M3 slice 4): how fresh each source of the fixed version is. LIVE: the bridge's facts; MOCK: sample facts.
import { useEffect, useState } from 'react';
import type { NoticeSources } from '../../../../contract/notice.ts';
import type { ViewKit } from '../../kernel/module.ts';
import {
  CleanIcon,
  ErrorState,
  Lead,
  Lines,
  NoticeIcon,
  Skeleton,
  Tile,
  Tiles,
  time,
} from '../../kernel/ui/index.ts';

const HOUR = 3600_000;
const age = (iso: string): string => {
  const hours = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / HOUR));
  return hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} days`;
};

export function SourcesView({ kit }: { kit: ViewKit }) {
  const [answer, setAnswer] = useState<NoticeSources | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    kit.get<NoticeSources>('/v1/notice/sources').then(setAnswer, (e: Error) => setError(e.message));
  }, [kit]);
  if (error) return <ErrorState title="The sources could not be read" text={error} />;
  if (!answer) return <Skeleton />;
  const { alas, inspector, lines } = answer;
  return (
    <>
      <Lead>
        {lines
          ? 'Pilot mode: the caches on this Mac. '
          : kit.mode === 'MOCK'
            ? 'Sample facts. '
            : 'From the bridge on this Mac. '}
        The fixed version of a notice comes from these sources.
      </Lead>
      <Tiles>
        <Tile
          label="Amazon Linux notices (ALAS)"
          icon={NoticeIcon}
          value={alas.fetchedAt ? age(alas.fetchedAt) : 'Not yet'}
          tone={
            !alas.fetchedAt ? 'warn' : Date.now() - Date.parse(alas.fetchedAt) > 48 * HOUR ? 'warn' : 'ok'
          }
          note={
            alas.fetchedAt
              ? `Fetched ${time(alas.fetchedAt)}${alas.newestUpdated ? `; newest ${time(alas.newestUpdated)}` : ''}`
              : 'The list was never fetched on this Mac.'
          }
          to="/notice"
        />
        <Tile
          label="Amazon Inspector"
          icon={CleanIcon}
          value={inspector.ok === null ? 'Not asked' : inspector.ok ? 'Answered' : 'No answer'}
          tone={inspector.ok === null ? 'plain' : inspector.ok ? 'ok' : 'danger'}
          note={inspector.at ? `Last asked ${time(inspector.at)}` : 'Asked when a notice is read.'}
          to="/notice"
        />
      </Tiles>
      {lines && (
        <Lines
          label="The caches"
          lines={lines.map((l) => ({
            id: l.id,
            part: `feed-${l.id}`,
            problem: l.problem,
            text: `${l.problem ? '⚠️' : '✅'} ${l.text}`,
          }))}
        />
      )}
    </>
  );
}
