import { useEffect, useRef, useState } from 'react';
import type { MailFolder, MailPart, MailRead, NoticeRow, PilotInfo } from '../../../../contract/notice.ts';
import {
  aiFacts,
  explainNotice,
  fixPlan,
  NOTHING_WRITTEN,
  NOTHING_WRITTEN_AFTER_AI,
  viewerOf,
  type AiExplanation,
} from '../../../../contract/explain.ts';
import { MAX_BYTES } from '../../../../../app/src/core/advisory.ts';
import { advisoryUrl } from '../../../../../app/src/core/alas.ts';
import { osvUrl } from '../../../../../app/src/core/osv.ts';
import { callLine } from '../../../../../app/src/core/call.ts';
import { intelSummary } from '../../../../../app/src/core/intel.ts';
import { LAB_ADVISORY_CSV, SAMPLE_ADVISORY_CSV } from '../../../../../app/src/core/samplenotice.ts';
import { addChosen, fileAsNotice, type ChosenFile } from './files.ts';
import { NoticeReviewPanel } from './ReviewPanel.tsx';
import { folderNote, mailAsFiles, pulledWords, scanNote, waitingWords } from './mail.ts';
import { pastedName, TABLE_NAME } from './pasted.ts';
import type { ListToolsKit } from '../../kernel/module.ts';
import {
  Actions,
  AiPanel,
  AlertIcon,
  Banner,
  Button,
  Checkbox,
  Drawer,
  Fields,
  FileField,
  Form,
  Lines,
  More,
  OutLink,
  PageLink,
  ReadingPanel,
  say,
  TextArea,
} from '../../kernel/ui/index.ts';
import { noteSaver } from '../operations/api.ts';

/**
 * Goal F (#467): "Ask AI" for one row. The console server asks the bridge, the bridge asks the reader with only the
 * row's own fields. The answer is plain text (never HTML) and says "AI" and its trace id. When the reader cannot answer,
 * the page says so and the reading above stays: it is the fields' own words.
 */
function AiExplain({
  answer,
  kit,
  onExplained,
}: {
  answer: NoticeRow;
  kit: ListToolsKit;
  onExplained: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<AiExplanation | null>(null);
  const [why, setWhy] = useState('');
  const ask = async () => {
    setBusy(true);
    setWhy('');
    try {
      setDone(await kit.post<AiExplanation>('/v1/notice/explain', { facts: aiFacts(answer) }));
      onExplained();
    } catch (e) {
      setDone(null);
      setWhy(e instanceof Error ? e.message : 'It failed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <AiPanel busy={busy} answer={done} why={why} onAsk={() => void ask()} onSave={noteSaver(done, kit)} />
  );
}

/** What one notice says: the fixes, the servers, and what a person must read. */
export function noticeFields(n: NoticeRow): { label: string; value: string }[] {
  return [
    ...(n.source ? [{ label: 'Source', value: n.source }] : []),
    { label: n.source ? 'Rows read (one per CVE)' : 'Rows read', value: String(n.items) },
    { label: 'Servers that need a fix', value: String(n.servers) },
    ...n.fixes.flatMap((f, i) => [
      {
        label: `Fix ${i + 1} · ${f.urgency}`,
        // A critical fix says so, and that it needs two approvals (G41 slice 2.3a): the old review card's warning,
        // before a person records or asks for anything.
        value: `${f.pkg} → ${f.fixedVersion} on ${f.servers} server${f.servers === 1 ? '' : 's'} (${f.cves})${f.critical ? `. ${f.critical} It needs two approvals.` : ''}`,
      },
      // Goal G (#545): is it used by attackers (CISA list) and how likely is an attack (EPSS)? A source that was not read says so.
      ...(f.intel?.length ? [{ label: `Exploit intel ${i + 1}`, value: intelSummary(f.intel) }] : []),
      ...(f.call ? [{ label: `Call ${i + 1}`, value: callLine(f.call) }] : []),
    ]),
    // Goal H (#551): findings with no fixed version. Nothing to apply: the call is "No fix yet: watch", and each stays open.
    ...(n.watch ?? []).map((w, i) => ({
      label: `No fix yet ${i + 1} · ${w.severity}`,
      value: `${w.pkg} on ${w.server} (${w.cves}). ${callLine(w.call)}`,
    })),
    ...(n.watchTotal
      ? [
          {
            label: 'No fix yet, more',
            value: `${n.watchTotal - (n.watch?.length ?? 0)} more findings have no fixed version; the first ${n.watch?.length ?? 0} are listed. The others have no call yet.${n.watchLeft ? ` ${n.watchLeft}` : ''}`,
          },
        ]
      : []),
    // Pilot mode (Goal 41): the four answers of the notice, as the old pilot page counted them.
    ...(n.answers
      ? [
          { label: '🩹 Fix', value: String(n.answers.fix) },
          { label: '☁️ Hosted, no action', value: String(n.answers.hosted) },
          { label: '🚫 Not ours', value: String(n.answers.notOurs) },
          { label: '🙋 Needs a person', value: String(n.answers.person) },
        ]
      : []),
    // LIVE (Goal 41, slice 2.2): what the old review card showed under the answers, when the bridge said it.
    ...(n.handled ?? []).map((line, i) => ({ label: `♻️ Handled before ${i + 1}`, value: line })),
    ...(n.sameAs ? [{ label: '🤖 The same notice', value: n.sameAs }] : []),
    ...(n.coverage ? [{ label: 'Scanner coverage', value: n.coverage }] : []),
    ...(n.notHere.length ? [{ label: 'No server has', value: n.notHere.join(', ') }] : []),
    // LIVE (Goal 41, slice 2.2f): the scanner may not be finished with a server, as the old page said it.
    ...(n.behind
      ? [
          {
            label: 'The scanner',
            value:
              '⏳ The scanner may not be finished with these servers. Read the notice again in a few minutes.',
          },
        ]
      : []),
    ...n.person.map((p, i) => ({ label: `A person checks ${i + 1}`, value: p })),
    ...n.problems.map((p, i) => ({ label: `For a person ${i + 1}`, value: p })),
    ...(n.agent ? [{ label: 'AI reader', value: n.agent }] : []),
  ];
}

/** An advisory id: Amazon Linux 2023, GitHub, or the Python advisory database. Only an id becomes a link, and the
 * link is built from the id alone, as on the old page (AdvisoryText.tsx). */
const ADVISORY = /\b(ALAS2023-\d{4}-\d{3,5}|GHSA(?:-[2-9cfghjmpqrvwx]{4}){3}|PYSEC-\d{4}-\d{1,6})\b/g;
/** Pilot mode and LIVE (Goal 41): the rows a second source closed, each with its source; one click opens the advisory. */
function SafeRows({ lines }: { lines: string[] }) {
  if (!lines.length) return null;
  return (
    <section aria-label="Checked by a second source">
      <Lines
        label="Checked by a second source"
        lines={lines.map((line) => ({
          id: line,
          part: 'safe-source',
          text: line.split(ADVISORY).map((part, i) =>
            i % 2 ? (
              <OutLink key={i} href={part.startsWith('ALAS') ? advisoryUrl(part) : osvUrl(part)}>
                {part}
              </OutLink>
            ) : (
              part
            ),
          ),
        }))}
      />
    </section>
  );
}

/** One register row, as a line: its product name, its CVE numbers, and whether a person confirmed it before. */
const registerLine = (r: NonNullable<NoticeRow['register']>[number]): string =>
  `${r.name}${r.cves.length ? ` (${r.cves.join(', ')})` : ''}${r.before ? ': confirmed before' : ''}`;

/** LIVE (Goal 41, slice 2.2b): the rows under the four answers, as the old review card showed them. Each section is there
 * only when it has rows. Names, CVE numbers and "confirmed before" only: no reason and no free text of the notice. */
function AnswerRows({
  answer,
  kit,
  matchId,
}: {
  answer: NoticeRow;
  kit: ListToolsKit;
  /** The recorded notice, when there is one: a confirmation names its match. */
  matchId?: string;
}) {
  const register = answer.register ?? [];
  const hosted = register.filter((r) => r.outcome === 'hosted');
  const notOurs = register.filter((r) => r.outcome === 'not-ours');
  const unchecked = answer.unchecked ?? [];
  return (
    <>
      {hosted.length > 0 && (
        <section aria-label="☁️ Hosted, no action">
          <Lines
            label="☁️ Hosted, no action"
            lines={hosted.map((r, i) => ({ id: `hosted-${i}`, text: registerLine(r) }))}
          />
          {matchId && hosted.some((r) => !r.before) && (
            <ConfirmAnswer kit={kit} matchId={matchId} outcome="hosted" />
          )}
        </section>
      )}
      {notOurs.length > 0 && (
        <section aria-label="🚫 Not ours">
          <Lines
            label="🚫 Not ours"
            lines={notOurs.map((r, i) => ({ id: `not-ours-${i}`, text: registerLine(r) }))}
          />
          {matchId && notOurs.some((r) => !r.before) && (
            <ConfirmAnswer kit={kit} matchId={matchId} outcome="not-ours" />
          )}
        </section>
      )}
      {answer.safe && <SafeRows lines={answer.safe} />}
      {unchecked.length > 0 && (
        <section aria-label="Could not be checked">
          <Lines
            label="Could not be checked, because no lab server answered"
            lines={unchecked.map((line, i) => ({ id: `unchecked-${i}`, text: line }))}
          />
        </section>
      )}
      {(answer.current ?? []).length > 0 && (
        // Goal 41, slice 2.4c: a product we run at or above the fixed version needs nothing, as the old page's box said.
        <section aria-label="✅ At or above the fixed version">
          <Lines
            label="✅ At or above the fixed version"
            lines={(answer.current ?? []).map((r, i) => ({
              id: `current-${i}`,
              text: `${r.name}${r.cves.length ? ` (${r.cves.join(', ')})` : ''}: ${r.reason} The version comes from the product register.`,
            }))}
          />
        </section>
      )}
    </>
  );
}

/** A recorded notice (M5 slice 5): the bridge (or the sample) keeps its match, so a fix names only its groups. */
interface Recorded {
  matchId: string;
  /** The log line of the drop (LIVE): the reply for the sender reads it (Goal 42, M1 slice 1.1). */
  dropId?: string;
  /** The files of one recorded notice (LIVE: the bridge names them; MOCK: the chosen ones). One reply each. */
  files?: string[];
  match: {
    groups: {
      id: string;
      pkg: string;
      fixedVersion: string;
      critical?: string;
      /** True when the fix takes effect only after a restart: such a group starts unticked (slice 2.2h). */
      restart?: boolean;
    }[];
  };
}
interface Asked {
  command: { state: string; result?: { error?: unknown } | null };
}
/** The server's answer to an ask: "asked", or the refusal's words. */
const askedOrWhy = (a: Asked, said: string): string => {
  if (a.command.state === 'asked') return said;
  throw new Error(typeof a.command.result?.error === 'string' ? a.command.result.error : 'It was not asked.');
};

/** LIVE and MOCK (Goal 41, slice 2.2d): confirm a whole outcome of a recorded notice, as the old review card's one click
 * did. It asks the server; a manager decides on the Requests page, as a decline does. Asked once, then it says so. */
function ConfirmAnswer({
  kit,
  matchId,
  outcome,
}: {
  kit: ListToolsKit;
  matchId: string;
  outcome: 'hosted' | 'not-ours';
}) {
  const [busy, setBusy] = useState(false),
    [asked, setAsked] = useState(false);
  if (!kit.may('operations.notice-answer')) return null;
  const label = outcome === 'hosted' ? 'Confirm: no action' : 'Confirm: not ours';
  const ask = async () => {
    setBusy(true);
    try {
      const words = askedOrWhy(
        await kit.post<Asked>('/v1/operations/commands/notice-answer', { input: { matchId, outcome } }),
        'Asked. A manager decides.',
      );
      setAsked(true);
      say(words, 'ok');
    } catch (e) {
      say(e instanceof Error ? e.message : 'It failed.', 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Actions>
      <Button type="button" disabled={busy || asked} onClick={() => void ask()}>
        {asked ? 'Asked. A manager decides.' : label}
      </Button>
    </Actions>
  );
}

/** Fix it (M5 slice 5, G41 slice 2.2c): record the notice, then ask to fix the groups a person ticked, or to decline
 * the whole list. A manager who did not ask decides in Approvals; a critical fix then needs a second manager there.
 * A group that needs a restart starts unticked (G41 slice 2.2h), as the old review card said: a server restart is
 * chosen by a person, never by a click that meant the rest. */
function FixIt({
  kit,
  files,
  mail,
  recorded,
  fixable,
  onRecorded,
}: {
  kit: ListToolsKit;
  /** The notice to record: one chosen file, several, or a pasted text under its own name. */
  files: ChosenFile[];
  mail: string;
  recorded: Recorded | null;
  /** True when the notice offers a fix. False: it is recorded to answer a hosted or a not-ours row. */
  fixable: boolean;
  onRecorded: (recorded: Recorded | null) => void;
}) {
  const [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    // A group that a person left out. Every group starts ticked, and a new notice starts again with none left out,
    // except a group whose fix needs a restart (set when the notice is recorded).
    [out, setOut] = useState<ReadonlySet<string>>(new Set());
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
        { input: { files } },
      );
      const r = a.command.result as (Recorded & { error?: string }) | null;
      if (a.command.state !== 'done' || !r?.matchId)
        throw new Error(r?.error ?? 'The notice was not recorded.');
      onRecorded(r);
      // A fix that needs a restart starts unticked: it takes a server down, so a person ticks it on purpose.
      setOut(new Set(r.match.groups.filter((g) => g.restart).map((g) => g.id)));
      // A notice from the mail folder: once recorded, its mail moves into "read", as on the old page.
      if (mail)
        await kit
          .post('/v1/operations/commands/mail-done', { input: { names: [mail] } })
          .catch(() => undefined);
      return fixable
        ? 'Recorded. Ask to fix it, or to decline it.'
        : 'Recorded. Confirm the answer, or leave it open.';
    });
  const groups = recorded?.match.groups ?? [];
  // Only the groups that a person ticked are asked for. A decline keeps the whole list, as it always did.
  const ticked = groups.filter((g) => !out.has(g.id));
  const ask = (command: 'fix-run' | 'fix-decline', said: string) =>
    go(async () => {
      const groupIds = command === 'fix-run' ? ticked.map((g) => g.id) : groups.map((g) => g.id);
      const input =
        command === 'fix-run'
          ? { matchId: recorded!.matchId, groupIds }
          : { matchId: recorded!.matchId, groupIds, reason: 'Declined on the Notice page' };
      const words = askedOrWhy(await kit.post<Asked>(`/v1/operations/commands/${command}`, { input }), said);
      setDone(true); // a list is decided once
      return words;
    });
  // One reply per file of the recorded notice (Goal 42, M1 slice 1.1): the drop's own log line, and each file's name.
  const dropId = recorded?.dropId;
  const names = recorded?.files?.length ? recorded.files : files.map((f) => f.name);
  return (
    <section aria-label="Fix it">
      {recorded && groups.length > 0 && !done && (
        <Lines
          label="The groups to fix"
          lines={groups.map((g) => {
            const label = `${g.pkg} → ${g.fixedVersion}${g.critical ? ', critical' : ''}`;
            return {
              id: g.id,
              text: (
                <label>
                  <Checkbox
                    label={label}
                    checked={!out.has(g.id)}
                    onChange={(event) =>
                      setOut((was) => {
                        const next = new Set(was);
                        if (event.target.checked) next.delete(g.id);
                        else next.add(g.id);
                        return next;
                      })
                    }
                  />{' '}
                  {label}
                </label>
              ),
            };
          })}
        />
      )}
      <Actions>
        {!recorded && (
          <Button type="button" look="primary" disabled={busy} onClick={() => void record()}>
            {fixable ? 'Record it to fix it' : 'Record it to answer it'}
          </Button>
        )}
        {recorded && groups.length > 0 && !done && (
          <>
            <Button
              type="button"
              look="primary"
              disabled={busy || ticked.length === 0}
              onClick={() =>
                void ask(
                  'fix-run',
                  ticked.some((g) => g.critical)
                    ? 'Asked. A manager decides in Approvals; a critical fix then needs a second manager.'
                    : 'Asked. A manager who did not ask decides, in Approvals.',
                )
              }
            >
              {`Ask to fix ${ticked.length === 1 ? '1 group' : `${ticked.length} groups`}`}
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
        {dropId &&
          names.map((file) => (
            <PageLink
              key={file}
              part="open-reply"
              href={`/notice/reply?drop=${encodeURIComponent(dropId)}&file=${encodeURIComponent(file)}`}
            >
              {names.length > 1 ? `Open reply for ${file}` : 'Open reply'}
            </PageLink>
          ))}
      </Actions>
    </section>
  );
}

/** The bytes of a file as base64, in pieces, so a large scan does not overflow the call stack. */
async function base64Of(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32_768)
    binary += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  return btoa(binary);
}

/** LIVE: the mail folder on the bridge's Mac (Goal 18). Read one mail, then use one of its parts as the notice. */
function Mail({ kit, use }: { kit: ListToolsKit; use(part: MailPart, mail: string): void }) {
  const [folder, setFolder] = useState<MailFolder | null>(null),
    [mail, setMail] = useState<MailRead | null>(null),
    [busy, setBusy] = useState(false);
  const go = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      say(e instanceof Error ? e.message : 'It failed.', 'danger');
    } finally {
      setBusy(false);
    }
  };
  const look = () => go(async () => setFolder(await kit.get<MailFolder>('/v1/notice/mail')));
  const pull = () =>
    go(async () => {
      const a = await kit.post<{
        command: { state: string; result: { fetched?: number; error?: string } | null };
      }>('/v1/operations/commands/mail-pull', { input: {} });
      if (a.command.state !== 'done') throw new Error(a.command.result?.error ?? 'No mail was copied.');
      say(pulledWords(a.command.result?.fetched ?? 0), 'ok');
      setFolder(await kit.get<MailFolder>('/v1/notice/mail'));
    });
  const read = (name: string) =>
    go(async () => setMail(await kit.post<MailRead>('/v1/notice/mail/read', { name })));
  // MOCK has no folder on any Mac: the section keeps the old page's sentence, and no button.
  const live = kit.mode === 'LIVE';
  return (
    <section aria-label="Mail folder">
      <Actions>
        {live && (
          <Button type="button" disabled={busy} onClick={() => void look()}>
            Open the mail folder
          </Button>
        )}
        {live && folder?.mailbox && (
          <Button type="button" disabled={busy} onClick={() => void pull()}>
            Get new mail
          </Button>
        )}
      </Actions>
      {/* The old page's own sentence about the folder: no mailbox login, and a mail that was read moves to "read". */}
      <Fields
        fields={[
          {
            label: 'The mail folder',
            value: 'There is no mailbox login. A mail that was read moves to the folder "read" in it.',
          },
        ]}
      />
      {folder && (
        <Fields
          fields={[
            { label: 'Mails that wait', value: waitingWords(folder) },
            ...(folder.tooBig.length
              ? [{ label: 'Over 8 MB: a person reads', value: folder.tooBig.join(', ') }]
              : []),
          ]}
        />
      )}
      {folder && folder.files.length > 0 && (
        <Actions>
          {folder.files.map((f) => (
            <Button key={f.name} type="button" disabled={busy} onClick={() => void read(f.name)}>
              {`Read ${f.name}`}
            </Button>
          ))}
        </Actions>
      )}
      {mail && (
        <>
          <Fields
            fields={[
              { label: 'Subject', value: mail.subject || mail.name },
              { label: 'From', value: mail.from },
              ...(mail.skipped.length ? [{ label: 'Not read', value: mail.skipped.join(', ') }] : []),
              ...mail.problems.map((p, i) => ({ label: `Problem ${i + 1}`, value: p })),
            ]}
          />
          <Actions>
            {mail.parts.map((p) => (
              <Button key={p.name} type="button" onClick={() => use(p, mail.name)}>
                {`Use ${p.name}`}
              </Button>
            ))}
          </Actions>
        </>
      )}
    </section>
  );
}

/** "Read a notice": paste a table, and see the rows read and the servers they match. It changes nothing. */
export function ReadNotice({ kit }: { kit: ListToolsKit }) {
  const [open, setOpen] = useState(false),
    [text, setText] = useState(''),
    [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<NoticeRow[]>([]),
    [error, setError] = useState(''),
    [mail, setMail] = useState('');
  /** How the chosen files were read (slice 2.4c): a mail's attachments, and a scan's own text, in the old page's words. */
  const [notes, setNotes] = useState<string[]>([]);
  /** The recorded notice of the answer on show (Goal 41, slice 2.2c and 2.2d): a fix or a confirmation names it. */
  const [recorded, setRecorded] = useState<Recorded | null>(null);
  // The answers that an AI explanation was asked for: a new read makes a new array, so this resets itself.
  const [explainedFor, setExplainedFor] = useState<NoticeRow[] | null>(null);
  const explained = explainedFor !== null && explainedFor === answers;
  /** The files chosen for this read, each with the text that its name stands for (Excel as CSV). */
  const [chosen, setChosen] = useState<ChosenFile[]>([]);
  // Each read and each change of the text has its own number: an answer that comes back for an older text is dropped.
  const round = useRef(0);
  const live = kit.mode === 'LIVE';
  // Pilot mode (Goal 41, MOCK only): the person's inventory, read again when the drawer opens.
  const [pilot, setPilot] = useState<PilotInfo | null>(null);
  useEffect(() => {
    if (live || !open) return;
    kit.get<PilotInfo | null>('/v1/notice/pilot').then(setPilot, () => setPilot(null));
  }, [kit, live, open]);
  // LIVE: the bridge reads it, for a signed-in person only.
  if (live && !kit.may('notice.match')) return null;
  const clear = () => {
    round.current += 1;
    setAnswers([]);
    setError('');
    setBusy(false);
    setRecorded(null);
  };
  const change = (next: string, from = '', note = '') => {
    // A pasted text or a mail part is the notice: it replaces the files chosen before. A scan joins them instead.
    setChosen([]);
    setText(next);
    setMail(from);
    setNotes(note ? [note] : []);
    clear();
  };
  const choose = async (list: File[]) => {
    if (!list.length) return;
    const mine = ++round.current;
    setBusy(true);
    const files: ChosenFile[] = [];
    /** How each chosen file was read, as the old page said it (a mail's attachments, and what was left out). */
    const how: string[] = [];
    for (const file of list) {
      // A mail file (Goal 41, slice 2.4c): each readable attachment becomes a file of its own, as the old page read it.
      try {
        const asMail = await mailAsFiles(file);
        if (asMail) {
          files.push(...asMail.files);
          how.push(asMail.note);
          continue;
        }
      } catch (e) {
        say(`${file.name}: ${e instanceof Error ? e.message : 'the mail could not be read.'}`, 'danger');
        continue;
      }
      // The old page's limit for one notice. An Excel file has its own, checked in fileAsNotice before its bytes are read;
      // an .xlsm file is refused there too, and that line must name the macros, not the size.
      if (!/\.(xlsx|xlsm)$/i.test(file.name) && file.size > MAX_BYTES) {
        say(`${file.name} is larger than 256 KB.`, 'danger');
        continue;
      }
      try {
        const found = await fileAsNotice(file);
        if (!found.text.trim()) {
          say(`${file.name} is empty.`, 'danger');
          continue;
        }
        files.push(found);
      } catch (e) {
        say(`${file.name}: ${e instanceof Error ? e.message : 'it could not be read.'}`, 'danger');
      }
    }
    if (mine !== round.current) return;
    if (files.length) {
      // A file that is picked again replaces its chip at once (Issue #494, item 2): the drawer never holds a stale one.
      setChosen((was) => addChosen(was, files));
      setNotes((was) => [...was, ...how]);
      setText('');
      setMail('');
      setAnswers([]);
      setError('');
      setRecorded(null);
    }
    setBusy(false);
  };
  const remove = (at: number) => {
    clear();
    const next = chosen.filter((_, i) => i !== at);
    setChosen(next);
    // The note of how a file was read goes with the last file it belongs to.
    if (!next.length) setNotes([]);
  };
  // LIVE (Goal 41, slice 2.2f): a notice is recorded to fix its groups, or to answer a hosted or a not-ours row: a
  // confirmation names the record of its notice. A notice with no fix at all (Confluence is hosted) can be recorded too.
  const toAnswer = answers.flatMap((answer) =>
    (answer.register ?? []).filter((r) => (r.outcome === 'hosted' || r.outcome === 'not-ours') && !r.before),
  );
  // One read is one notice: several chosen files are recorded together (Goal 42, M1 slice 1.2), and a pasted text
  // still needs its one answer. A mail part or a scan is a chosen file too.
  const recordable =
    answers.length > 0 &&
    !pilot &&
    (chosen.length > 0 || answers.length === 1) &&
    (answers.some((answer) => answer.fixes.length > 0) || toAnswer.length > 0);
  const read = async () => {
    const mine = ++round.current;
    setBusy(true);
    setError('');
    setAnswers([]);
    setRecorded(null);
    try {
      // LIVE: a table keeps a table name; prose goes to the AI reader (pasted.ts). MOCK reads tables only.
      // Several chosen files go in one body: MOCK answers one row per file, LIVE one row for the merged set.
      const found = await kit.post<NoticeRow | NoticeRow[]>(
        live ? '/v1/notice/match' : '/v1/notice/read',
        chosen.length
          ? { files: chosen.map((f) => ({ name: f.name, text: f.text })) }
          : { name: live ? pastedName(text) : TABLE_NAME, text },
      );
      if (mine === round.current) setAnswers(Array.isArray(found) ? found : [found]);
      // A mail of the mail folder that was read moves into its folder "read", as the old page moved it (slice 2.4c).
      if (mail && live && mine === round.current)
        await kit
          .post('/v1/operations/commands/mail-done', { input: { names: [mail] } })
          .catch(() => undefined);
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
            : pilot
              ? `📋 ${pilot.label}. A table (CSV or JSON) is read and matched to your inventory. Nothing is recorded and nothing runs.`
              : 'Sample data: a table (CSV or JSON) is read and matched to the sample servers. Nothing runs.'
        }
      >
        {pilot && !pilot.ok && (
          <Banner tone="danger" icon={AlertIcon}>
            {pilot.problems.join(' ')}
          </Banner>
        )}
        {pilot?.ok && pilot.problems.length > 0 && (
          <More
            part="pilot-problems"
            title={
              pilot.problems.length === 1
                ? '1 line of the inventory file was not used'
                : `${pilot.problems.length} lines of the inventory file were not used`
            }
          >
            <Lines
              label="The lines not used"
              lines={pilot.problems.slice(0, 20).map((p) => ({ id: p, text: p }))}
            />
          </More>
        )}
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
          <FileField
            label="Or choose a file (CSV, JSON or text), or several files (Excel too)"
            multiple
            accept=".csv,.json,.txt,.eml,.md,.xlsx,.xlsm,message/rfc822,text/csv,application/json,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(event) => {
              const list = Array.from(event.target.files ?? []);
              event.currentTarget.value = '';
              void choose(list);
            }}
          />
          {chosen.length > 0 && (
            <Lines
              label="The files chosen"
              lines={chosen.map((file, i) => ({
                // One chip per name (Issue #494, item 2): a file picked again takes its own chip's place.
                id: file.name,
                part: 'chosen-file',
                text: (
                  <>
                    <span data-file={file.name}>{file.name}</span>{' '}
                    <Button
                      look="quiet"
                      label={`Remove ${file.name}`}
                      disabled={busy}
                      onClick={() => remove(i)}
                    >
                      Remove
                    </Button>
                  </>
                ),
              }))}
            />
          )}
          <Button
            type="button"
            // The example is part of the page (no request): it fills the box at once, so nothing can arrive late.
            onClick={() => change(live ? LAB_ADVISORY_CSV : SAMPLE_ADVISORY_CSV)}
          >
            Use the example
          </Button>
          {/* A scanned PDF, on the bridge's Mac: it becomes one more chosen file, so it joins the files before it
              (Goal 42, M1 slice 1.2). It no longer fills the notice text and clears what was chosen. LIVE only: the
              scan is read on the bridge's Mac, and the server answers 409 in MOCK and pilot. */}
          {live && (
            <FileField
              label="Or read a scanned PDF (on the bridge's Mac)"
              accept=".pdf,application/pdf"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.currentTarget.value = '';
                if (!file) return;
                void base64Of(file)
                  .then((data) =>
                    kit.post<{ name: string; text: string }>('/v1/notice/scan', { name: file.name, data }),
                  )
                  .then((r) => {
                    if (!r.text.trim()) throw new Error(`${file.name}: no text was read from the scan.`);
                    // A scan joins the files chosen before it; a scan of a name already there replaces that chip.
                    const scanned = {
                      name: r.name || file.name.replace(/\.pdf$/i, '.txt'),
                      text: r.text,
                    };
                    setChosen((was) => addChosen(was, [scanned]));
                    setNotes((was) => [...was, scanNote(file.name)]);
                    clear();
                  })
                  .catch((e: Error) => say(e.message, 'danger'));
              }}
            />
          )}
          <Mail kit={kit} use={(part, name) => change(part.text, name, folderNote())} />
          {notes.length > 0 && (
            // How the files were read (slice 2.4c): a mail's attachments and what was left out, and a scan's own text.
            <Lines
              label="How the files were read"
              lines={notes.map((note, i) => ({ id: `${i}:${note}`, part: 'reading-note', text: note }))}
            />
          )}
          <Button type="submit" look="primary" disabled={busy || (!chosen.length && !text.trim())}>
            {busy ? 'Reading' : 'Read'}
          </Button>
          {error && (
            <Banner tone="danger" icon={AlertIcon}>
              {error}
            </Banner>
          )}
          {answers.length > 0 && (
            <section aria-label="What the reader found">
              {answers.map((answer, i) => (
                <div key={`${i}:${answer.id}`} data-part="answer" data-file={answer.id}>
                  {answers.length > 1 && (
                    <p>
                      <b>{answer.id}</b>
                    </p>
                  )}
                  <ReadingPanel
                    parts={
                      explainNotice(answer, viewerOf(kit.may('operations.fix-run'), live, !!pilot)).parts
                    }
                  />
                  {live && kit.may('notice.explain') && answer.items > 0 && (
                    <AiExplain answer={answer} kit={kit} onExplained={() => setExplainedFor(answers)} />
                  )}
                  {/* The sample page has no AI model, but the button is here so a person finds it: it says so when pressed. */}
                  {!live && answer.items > 0 && (
                    <AiPanel sample busy={false} answer={null} why="" onAsk={() => undefined} />
                  )}
                  {/* Pilot mode only reads: nothing runs there, so it shows no plan of a fix. */}
                  {(pilot ? [] : fixPlan(answer)).map((line) => (
                    <p key={line} data-part="explain-plan">
                      {line}
                    </p>
                  ))}
                  <Fields fields={[{ label: 'State', value: answer.stateText }, ...noticeFields(answer)]} />
                  <NoticeReviewPanel row={answer} kit={kit} />
                  <AnswerRows answer={answer} kit={kit} matchId={recorded?.matchId} />
                </div>
              ))}
              {/* A reading only reads. The line goes once a person records the notice (a record is a write) and when a
                  mail of the mail folder was read: `read` then moves that mail into "read" (a write), so the page must not deny it. */}
              {!recorded && !(mail && live) && (
                <p data-part="explain-nothing-written">
                  <b>{explained ? NOTHING_WRITTEN_AFTER_AI : NOTHING_WRITTEN}</b>
                </p>
              )}
            </section>
          )}
          {/* One read, one record: several chosen files are recorded together, and a pasted text under its own name. */}
          {recordable && (
            <FixIt
              kit={kit}
              files={chosen.length ? chosen : [{ name: live ? pastedName(text) : TABLE_NAME, text }]}
              mail={chosen.length ? '' : mail}
              recorded={recorded}
              fixable={answers.some((answer) => answer.fixes.length > 0)}
              onRecorded={setRecorded}
            />
          )}
        </Form>
      </Drawer>
    </>
  );
}
