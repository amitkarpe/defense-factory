// The reply for the sender of a notice (Goal 42, M1 slice 1.1; FUTURE rows 45 and 50): the status, one block per
// row, the "same as" note, and a critical notice's 72-hour reply and 7-day fix clock. It is the old page's reply
// (app/src/tabs/Reply.tsx at e44e170), made from the server's replyFor and clockFor on the log. It only reads; the
// one command says that the reply was sent, and the tool sends nothing.
import { useEffect, useState } from 'react';
import type { Clock, ClockPart } from '../../../../../app/src/core/critical.ts';
import { OUTCOME_LABEL, type Reply, type ReplyLine } from '../../../../../app/src/core/notice.ts';
import type { ViewKit } from '../../kernel/module.ts';
import {
  Actions,
  AlertIcon,
  Badge,
  Button,
  CheckIcon,
  EmptyState,
  ErrorState,
  Fields,
  Lead,
  Lines,
  NoticeIcon,
  PageLink,
  Panel,
  RefreshIcon,
  say,
  Skeleton,
  time,
  WaitsIcon,
  type Icon,
  type Tone,
} from '../../kernel/ui/index.ts';

/** What the server answers: the old page's reply and clock for one notice. */
export interface ReplyAnswer {
  reply: Reply;
  clock: Clock | null;
}

const TONE: Record<ClockPart['state'], Tone> = {
  running: 'warn',
  met: 'ok',
  late: 'danger',
  overdue: 'danger',
};
const MARK: Record<ClockPart['state'], Icon> = {
  running: WaitsIcon,
  met: CheckIcon,
  late: AlertIcon,
  overdue: AlertIcon,
};

/** One part of the clock: the 72-hour reply, or the 7-day fix. `data-state` is what the lab specs read. */
function ClockPartView(props: { label: string; part: ClockPart; partName: string }) {
  const Mark = MARK[props.part.state];
  return (
    <div data-part={props.partName} data-state={props.part.state}>
      <Badge tone={TONE[props.part.state]} icon={Mark}>
        {`${props.label}: ${props.part.text}`}
      </Badge>
    </div>
  );
}

/** The block of a critical notice: why it is critical, and the two clocks with their due times. */
function ClockBlock({
  clock,
  mayReply,
  onSent,
}: {
  clock: Clock;
  mayReply: boolean;
  /** True when the server took the command: only then does the button say "Asked". */
  onSent(): Promise<boolean>;
}) {
  const [sent, setSent] = useState(false);
  return (
    <Panel title="The clock of a critical notice" hint="72 hours to reply, 7 days to fix">
      <div data-part="reply-clock">
        <Lines label="Why it is critical" lines={clock.why.map((why, i) => ({ id: String(i), text: why }))} />
        <ClockPartView label="Reply (72 hours)" part={clock.reply} partName="reply-clock-reply" />
        <ClockPartView label="Fix (7 days)" part={clock.fix} partName="reply-clock-fix" />
        <Fields
          fields={[
            { label: 'Reply due', value: time(clock.reply.due) },
            { label: 'Fix due', value: time(clock.fix.due) },
          ]}
        />
        {clock.from && <p data-part="reply-clock-from">{clock.from}</p>}
        {!clock.reply.doneAt && mayReply && (
          <Actions>
            <Button
              data-part="reply-sent"
              look="primary"
              disabled={sent}
              onClick={() => void onSent().then((took) => took && setSent(true))}
            >
              {sent ? '📨 Asked. A manager decides.' : '📨 The reply was sent'}
            </Button>
          </Actions>
        )}
        <p>
          One click, after you sent this page to the team. It stops the 72-hour clock. This tool sends
          nothing.
        </p>
      </div>
    </Panel>
  );
}

/** One row of the reply: its name, its CVE numbers, what it applies to, and what was done. */
function ReplyRow({ line }: { line: ReplyLine }) {
  // The fix's line in the Audit list: a CVE number (or the name) finds it there.
  const found = line.cves[0] ?? line.name;
  return (
    <Panel title={line.name} hint={OUTCOME_LABEL[line.outcome]}>
      <div data-part="reply-line" data-outcome={line.outcome}>
        <Fields
          fields={[
            ...(line.cves.length ? [{ label: 'CVE numbers', value: line.cves.join(', ') }] : []),
            { label: 'Applies to', value: line.appliesTo },
            { label: 'What was done', value: line.done },
            ...(line.at
              ? [{ label: 'When', value: `${time(line.at)}${line.by ? `, by ${line.by}` : ''}` }]
              : []),
          ]}
        />
        {line.proof && (
          <PageLink part="reply-proof" href={`/audit?q=${encodeURIComponent(found)}`}>
            Open its Audit line
          </PageLink>
        )}
      </div>
    </Panel>
  );
}

/** The console's own words when this notice is not in the log the page reads. */
const NOT_IN_LOG = 'This notice is not in the log.';
/**
 * The console copies the lab log every 5 seconds. A reply opened just after a record can miss the new
 * line, so the page looks again once a second, a little longer than that copy, before it says the notice
 * is missing. A notice that stays missing still ends on those words.
 */
const LOOK_EVERY_MS = 1000;
const LOOK_FOR_MS = 8000;

/** The reply page: one notice, named by `drop` and `file` in the page's own address. */
export function ReplyView({ kit }: { kit: ViewKit }) {
  const drop = kit.query.get('drop') ?? '';
  const file = kit.query.get('file') ?? '';
  const [answer, setAnswer] = useState<ReplyAnswer | null>(null);
  const [failed, setFailed] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!drop || !file) return;
    let mine = true;
    let wait = 0;
    const started = Date.now();
    setFailed('');
    // The page's own clock, so the page and a test that moves it 8 days on see the same time.
    const look = (): void => {
      const now = encodeURIComponent(new Date().toISOString());
      kit
        .get<ReplyAnswer>(
          `/v1/notice/reply?drop=${encodeURIComponent(drop)}&file=${encodeURIComponent(file)}&now=${now}`,
        )
        .then(
          (found) => mine && setAnswer(found),
          (e: unknown) => {
            if (!mine) return;
            const words = e instanceof Error ? e.message : 'It failed.';
            // Only this miss is the copy being a few seconds behind. Any other failure is shown at once.
            if (words === NOT_IN_LOG && Date.now() - started < LOOK_FOR_MS) {
              wait = window.setTimeout(look, LOOK_EVERY_MS);
              return;
            }
            setFailed(words);
          },
        );
    };
    look();
    return () => {
      mine = false;
      window.clearTimeout(wait);
    };
  }, [kit, drop, file, tick]);

  if (!drop || !file)
    return (
      <EmptyState
        icon={NoticeIcon}
        title="No notice is named"
        text="Open a reply from a recorded notice in the Notice drawer."
      />
    );
  if (failed) return <ErrorState title="The reply is not here" text={failed} />;
  if (!answer) return <Skeleton />;
  const { reply, clock } = answer;
  const open = reply.lines.filter((line) => !line.closed).length;
  const send = async (): Promise<boolean> => {
    try {
      const asked = await kit.post<{
        command: { state: string; result?: { error?: unknown } | null };
      }>('/v1/operations/commands/notice-replied', { input: { dropId: drop, file } });
      if (asked.command.state === 'failed')
        throw new Error(
          typeof asked.command.result?.error === 'string' ? asked.command.result.error : 'It was not asked.',
        );
      say(asked.command.state === 'asked' ? 'Asked. A manager decides.' : 'The reply is in the log.', 'ok');
      return true;
    } catch (e) {
      say(e instanceof Error ? e.message : 'It failed.', 'danger');
      return false;
    }
  };
  return (
    <section aria-label="Reply to a security notice" data-part="reply">
      <Lead>
        Made from the log of approvals. The scanner decides what is affected; a person approves every fix.
      </Lead>
      <Actions>
        <Button icon={RefreshIcon} onClick={() => setTick((n) => n + 1)}>
          Read the log again
        </Button>
      </Actions>
      <Panel title="Status">
        <p data-part="reply-status" role="status">
          {reply.closed
            ? '✅ Closed. Nothing more is expected from us.'
            : `⏳ Open: ${open} of ${reply.lines.length} ${reply.lines.length === 1 ? 'item' : 'items'} not closed yet.`}
        </p>
        <Fields
          fields={[
            { label: 'Notice', value: reply.file, code: true },
            { label: 'Received on', value: time(reply.receivedAt) },
            { label: 'Items', value: String(reply.lines.length) },
            { label: 'Mode', value: reply.mode },
          ]}
        />
      </Panel>
      {reply.sameAs && (
        <p data-part="reply-same-as">
          🤖 This notice names no CVE number. The AI agent read it as the same advice as{' '}
          <b>{reply.sameAs.file}</b>, received on {time(reply.sameAs.at)}. The items below are the items of
          that notice, checked again.
        </p>
      )}
      {clock && <ClockBlock clock={clock} mayReply={kit.may('operations.notice-replied')} onSent={send} />}
      {reply.lines.map((line) => (
        <ReplyRow key={`${line.outcome}-${line.name}`} line={line} />
      ))}
    </section>
  );
}
