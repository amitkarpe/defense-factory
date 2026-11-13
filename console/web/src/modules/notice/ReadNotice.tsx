import { useRef, useState } from 'react';
import { SAMPLE_ADVISORY_CSV } from '../../../../../app/src/core/samplenotice.ts';
import type { NoticeRow } from '../../../../contract/notice.ts';
import { pastedName, TABLE_NAME } from './pasted.ts';
import type { ListToolsKit } from '../../kernel/module.ts';
import {
  Actions,
  AlertIcon,
  Banner,
  Button,
  Drawer,
  Fields,
  Form,
  say,
  TextArea,
  TextField,
} from '../../kernel/ui/index.ts';

/** What one notice says: the fixes, the servers, and what a person must read. */
export function noticeFields(n: NoticeRow): { label: string; value: string }[] {
  return [
    { label: 'Rows read', value: String(n.items) },
    { label: 'Servers that need a fix', value: String(n.servers) },
    ...n.fixes.map((f, i) => ({
      label: `Fix ${i + 1} · ${f.urgency}`,
      value: `${f.pkg} → ${f.fixedVersion} on ${f.servers} server${f.servers === 1 ? '' : 's'} (${f.cves})${f.critical ? `. ${f.critical}` : ''}`,
    })),
    ...(n.notHere.length ? [{ label: 'No server has', value: n.notHere.join(', ') }] : []),
    ...n.person.map((p, i) => ({ label: `A person checks ${i + 1}`, value: p })),
    ...n.problems.map((p, i) => ({ label: `For a person ${i + 1}`, value: p })),
    ...(n.agent ? [{ label: 'AI reader', value: n.agent }] : []),
  ];
}

/** A recorded notice (M5 slice 5): the bridge (or the sample) keeps its match, so a fix names only its groups. */
interface Recorded {
  matchId: string;
  match: { groups: { id: string; critical?: string }[] };
}
interface Asked {
  command: { state: string; result?: { error?: unknown } | null };
}
/** The server's answer to an ask: "asked", or the refusal's words. */
const askedOrWhy = (a: Asked, said: string): string => {
  if (a.command.state === 'asked') return said;
  throw new Error(typeof a.command.result?.error === 'string' ? a.command.result.error : 'It was not asked.');
};

/** Fix it (M5 slice 5): record the notice, then ask to fix every group, or to decline. A manager who did not ask
 * decides in Approvals; a critical fix then needs a second manager there. */
function FixIt({ kit, name, text }: { kit: ListToolsKit; name: string; text: string }) {
  const [recorded, setRecorded] = useState<Recorded | null>(null),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    [windowReason, setWindowReason] = useState('');
  if (!kit.may('operations.notice-drop')) return null;
  const go = async (work: () => Promise<string>) => {
    setBusy(true);
    try {
      say(await work(), 'ok');
    } catch (e) {
      say(e instanceof Error ? e.message : 'It failed.', 'danger');
    } finally {
      setBusy(false);
    }
  };
  const record = () =>
    go(async () => {
      const a = await kit.post<{ command: { state: string; result: unknown } }>(
        '/v1/operations/commands/notice-drop',
        { input: { name, text } },
      );
      const r = a.command.result as (Recorded & { error?: string }) | null;
      if (a.command.state !== 'done' || !r?.matchId)
        throw new Error(r?.error ?? 'The notice was not recorded.');
      setRecorded(r);
      return 'Recorded. Ask to fix it, or to decline it.';
    });
  const ask = (command: 'fix-run' | 'fix-decline', said: string) =>
    go(async () => {
      const groupIds = recorded!.match.groups.map((g) => g.id);
      const input =
        command === 'fix-run'
          ? { matchId: recorded!.matchId, groupIds, ...(windowReason.trim() ? { windowReason } : {}) }
          : { matchId: recorded!.matchId, groupIds, reason: 'Declined on the Notice page' };
      const words = askedOrWhy(await kit.post<Asked>(`/v1/operations/commands/${command}`, { input }), said);
      setDone(true); // a list is decided once
      return words;
    });
  const groups = recorded?.match.groups ?? [];
  const critical = groups.filter((g) => g.critical).length;
  return (
    <section aria-label="Fix it">
      {recorded && groups.length > 0 && !done && (
        <TextField
          label="Why it may restart a server outside the window (only if a fix needs it)"
          value={windowReason}
          maxLength={200}
          onChange={(event) => setWindowReason(event.target.value)}
        />
      )}
      <Actions>
        {!recorded && (
          <Button type="button" look="primary" disabled={busy} onClick={() => void record()}>
            Record it to fix it
          </Button>
        )}
        {recorded && groups.length > 0 && !done && (
          <>
            <Button
              type="button"
              look="primary"
              disabled={busy}
              onClick={() =>
                void ask(
                  'fix-run',
                  critical
                    ? 'Asked. A manager decides in Approvals; a critical fix then needs a second manager.'
                    : 'Asked. A manager who did not ask decides, in Approvals.',
                )
              }
            >
              {`Ask to fix ${groups.length === 1 ? '1 group' : `${groups.length} groups`}`}
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void ask('fix-decline', 'Asked to decline. A manager decides, in Approvals.')}
            >
              Ask to decline
            </Button>
          </>
        )}
      </Actions>
    </section>
  );
}

/** "Read a notice": paste a table, and see the rows read and the servers they match. It changes nothing. */
export function ReadNotice({ kit }: { kit: ListToolsKit }) {
  const [open, setOpen] = useState(false),
    [text, setText] = useState(''),
    [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<NoticeRow | null>(null),
    [error, setError] = useState('');
  // Each read and each change of the text has its own number: an answer that comes back for an older text is dropped.
  const round = useRef(0);
  const live = kit.mode === 'LIVE';
  // LIVE: the bridge reads it, for a signed-in person only.
  if (live && !kit.may('notice.match')) return null;
  const change = (next: string) => {
    round.current += 1;
    setText(next);
    setAnswer(null);
    setError('');
    setBusy(false);
  };
  const read = async () => {
    const mine = ++round.current;
    setBusy(true);
    setError('');
    setAnswer(null);
    try {
      // LIVE: a table keeps a table name; prose goes to the AI reader (pasted.ts). MOCK reads tables only.
      const found = await kit.post<NoticeRow>(live ? '/v1/notice/match' : '/v1/notice/read', {
        name: live ? pastedName(text) : TABLE_NAME,
        text,
      });
      if (mine === round.current) setAnswer(found);
    } catch (e) {
      if (mine === round.current) setError(e instanceof Error ? e.message : 'The notice could not be read.');
    } finally {
      if (mine === round.current) setBusy(false);
    }
  };
  return (
    <>
      <Button look="primary" onClick={() => setOpen(true)}>
        Read a notice
      </Button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Read a notice"
        about={
          live
            ? 'LIVE: the bridge reads it (the AI reader for free text) and matches it to the lab’s servers. Nothing is written and nothing runs.'
            : 'Sample data: a table (CSV or JSON) is read and matched to the sample servers. Nothing runs.'
        }
      >
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            void read();
          }}
        >
          <TextArea
            label="The notice"
            value={text}
            autoFocus
            onChange={(event) => change(event.target.value)}
          />
          <Button type="button" onClick={() => change(SAMPLE_ADVISORY_CSV)}>
            Use the example
          </Button>
          <Button type="submit" look="primary" disabled={busy || !text.trim()}>
            {busy ? 'Reading' : 'Read'}
          </Button>
          {error && (
            <Banner tone="danger" icon={AlertIcon}>
              {error}
            </Banner>
          )}
          {answer && (
            <section aria-label="What the reader found">
              <Fields fields={[{ label: 'State', value: answer.stateText }, ...noticeFields(answer)]} />
            </section>
          )}
          {answer && answer.fixes.length > 0 && (
            <FixIt kit={kit} name={live ? pastedName(text) : TABLE_NAME} text={text} />
          )}
        </Form>
      </Drawer>
    </>
  );
}
