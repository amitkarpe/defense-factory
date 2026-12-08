// The Today wizard (Goal N, #577): the Executor's daily queue in five steps, on the pages and routes that exist.
// 1 Inbox, 2 Decide, 3 Bundle the "Patch now" rows into ONE approval request, 4 the Approver decides in Approvals, the
// install runs and is checked again, and the proof is in Audit, 5 Summary. Nothing here is a new rule: the ask is the
// Patching page's own, the deferral is the Deferral panel's own, and the Approver's decision is made in Approvals.
import { leftOutWords } from '../../../../../app/src/core/risk.ts';
import { useEffect, useState } from 'react';
import { DEFER_DEFAULT_DAYS, DEFER_MAX_DAYS } from '../../../../contract/deferrals.ts';
import type { OperationRow, Patching } from '../../../../contract/operations.ts';
import { roleWords } from '../../../../contract/people.ts';
import type { ViewKit } from '../../kernel/module.ts';
import {
  Actions,
  Banner,
  Block,
  Button,
  ErrorState,
  ItemList,
  Lead,
  Lines,
  Panel,
  Panels,
  Stepper,
  TextField,
  WaitsIcon,
  say,
  type Tone,
} from '../../kernel/ui/index.ts';
import { confirmed, type Answered } from '../operations/api.ts';
import {
  CHOICE_WORDS,
  callWords,
  readInbox,
  suggested,
  type Choice,
  type Inbox,
  type Item,
} from './inbox.ts';
import { FRESH, load, save, type Decided, type Saved } from './saved.ts';

const STEPS = ['Inbox', 'Decide', 'Bundle', 'Approval and proof', 'Summary'] as const;
const DOER = roleWords('Ops engineer');
const CHECKER = roleWords('Manager');
const FOLLOW_MS = 2000;

/** One install job of the Patching card, as the sample or the bridge answers it. */
interface Job {
  state: string;
  results?: { server: string; status: string; note?: string }[];
  proof?: { patches?: number };
  entryId?: string;
}
interface Follow {
  row?: OperationRow;
  job?: Job;
  after?: Patching;
  error?: string;
}

/** Reads the request until it ends: its state, the install job it started, and the Patching card again after it. */
function useFollow(kit: ViewKit, requestId: string | undefined): Follow {
  const [view, setView] = useState<Follow>({});
  useEffect(() => {
    if (!requestId) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      let again = true;
      try {
        const row = await kit.get<OperationRow>(`/v1/operations/requests/${encodeURIComponent(requestId)}`);
        const job = row.jobId
          ? await kit.get<Job>(`/v1/operations/patching/jobs/${encodeURIComponent(row.jobId)}`)
          : undefined;
        const after = job?.state === 'done' ? await kit.get<Patching>('/v1/operations/patching') : undefined;
        if (!alive) return;
        setView({ row, ...(job ? { job } : {}), ...(after ? { after } : {}) });
        again = !(row.state === 'failed' || row.state === 'unknown' || job?.state === 'done');
        if (row.state === 'done' && !row.jobId) again = false;
      } catch (e) {
        if (!alive) return;
        setView((v) => ({ ...v, error: (e as Error).message }));
      }
      if (alive && again) timer = setTimeout(() => void tick(), FOLLOW_MS);
    };
    void tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [kit, requestId]);
  return view;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const installedOn = (job: Job | undefined): number =>
  (job?.results ?? []).filter((r) => r.status === 'installed').length;
/** The install reached every server it listed. A job that is "done" with a failed or unknown server is not whole. */
const whole = (job: Job | undefined): boolean =>
  !!job?.results?.length && installedOn(job) === job.results.length;
const TONES: Record<Choice, Tone> = { now: 'info', plan: 'plain', defer: 'warn' };

export function TodayView({ kit }: { kit: ViewKit }) {
  const [saved, setSaved] = useState<Saved>(load),
    [inbox, setInbox] = useState<Inbox | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const { step } = saved;
  const change = (patch: Partial<Saved>) =>
    setSaved((s) => {
      const next = { ...s, ...patch };
      save(next);
      return next;
    });
  const from = kit.mode === 'MOCK' ? 'Sample data.' : 'From the bridge on this Mac.';
  // The inbox is read for steps 1 to 3. After the ask, the saved summary stands in for it: the install changes the list.
  useEffect(() => {
    if (step > 2) return;
    let alive = true;
    readInbox(kit).then(
      (i) => alive && (setInbox(i), setError('')),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [kit, step]);
  const follow = useFollow(kit, step >= 3 ? saved.asked?.requestId : undefined);

  const decidable = (inbox?.items ?? []).filter((i) => !i.kept);
  const keptRows = (inbox?.items ?? []).filter((i) => i.kept);
  const choiceOf = (i: Item): Choice => saved.choices[i.id] ?? suggested(i);
  const now = decidable.filter((i) => choiceOf(i) === 'now');
  const defers = decidable.filter((i) => choiceOf(i) === 'defer');
  const daysOf = (i: Item) => saved.days[i.id] ?? String(DEFER_DEFAULT_DAYS);
  const deferReady = (i: Item) => {
    const n = Number(daysOf(i));
    return (
      (saved.reasons[i.id] ?? '').trim().length > 0 && Number.isInteger(n) && n >= 1 && n <= DEFER_MAX_DAYS
    );
  };
  const mayAsk = kit.may('operations.patch-install');

  /** Step 3: one request for the Patch-now rows (the Patching page's own ask), then the waits that were chosen. */
  const ask = async () => {
    if (!inbox) return;
    setBusy(true);
    try {
      let requestId: string | undefined;
      if (now.length) {
        const answer = await kit.post<Answered & { command: { id?: string } }>(
          '/v1/operations/commands/patch-install',
          { input: { set: inbox.patching.set, restart: false } },
        );
        confirmed(answer, 'Asked.', 'asked');
        if (!answer.command.id) throw new Error('The request has no id. Look in Approvals.');
        requestId = `patch-install.${answer.command.id}`;
      }
      const notes: Record<string, string> = {};
      for (const item of defers) {
        const days = Number(daysOf(item));
        try {
          await kit
            .post<Answered>('/v1/deferrals/commands/record', {
              input: {
                key: item.defer!.key,
                label: item.defer!.label,
                reason: (saved.reasons[item.id] ?? '').trim(),
                days,
                evidence: item.defer!.evidence,
              },
            })
            .then((a) => confirmed(a, 'Recorded.', 'done'));
          notes[item.id] =
            `Wait recorded for ${plural(days, 'day')}: ${(saved.reasons[item.id] ?? '').trim()}`;
        } catch (e) {
          notes[item.id] = `Wait not recorded: ${(e as Error).message}`;
        }
      }
      const decided: Decided[] = decidable.map((i) => ({
        id: i.id,
        title: i.title,
        choice: choiceOf(i),
        note: notes[i.id] ?? '',
      }));
      change({
        step: requestId ? 3 : 4,
        decided,
        ...(requestId ? { asked: { requestId, patches: inbox.patching.patches } } : {}),
      });
      say(requestId ? 'Asked. An Approver (checker) decides in Approvals.' : 'Recorded.', 'ok');
    } catch (e) {
      say((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  const restart = () => {
    save(FRESH);
    setSaved(FRESH);
    setInbox(null);
  };

  const pick = (i: Item, choice: Choice) => change({ choices: { ...saved.choices, [i.id]: choice } });

  const view = () => {
    if (step <= 2) {
      if (error) return <ErrorState title="Today could not be read" text={error} />;
      if (!inbox)
        return (
          <div role="status">
            <Lead>Loading</Lead>
          </div>
        );
    }
    if (step === 0)
      return (
        <>
          <Lead>
            {from} Today's tasks, read from the pages you already use. Nothing changes in this step.
          </Lead>
          <Panels wide>
            <Panel
              title="Missing patches"
              hint={`${inbox!.patching.patches} in all`}
              link={{ to: '/patching', text: 'Open Patching' }}
            >
              <ItemList
                rows={inbox!.items.map((i) => ({
                  id: i.id,
                  title: i.title,
                  text: i.text,
                  ...(i.badge ? { badge: i.badge } : {}),
                }))}
                empty={
                  inbox!.patching.servers.some((s) => !s.operation)
                    ? 'Not checked: a server was not scanned yet.'
                    : 'No missing patch.'
                }
              />
              {inbox!.unlisted > 0 && (
                <Lines
                  label="More patches"
                  lines={[
                    {
                      id: 'more',
                      text: `…and ${inbox!.unlisted} more, not listed here.${inbox!.patching.left ? ` ${leftOutWords(inbox!.patching.left)}` : ''}`,
                    },
                  ]}
                />
              )}
            </Panel>
            <Panel title="Other sources" hint="Decided on their own pages">
              <ItemList
                rows={inbox!.sources.map((s) => ({
                  id: s.id,
                  title: s.title,
                  text: s.text,
                  badge: s.badge,
                  ...(s.to ? { to: s.to } : {}),
                }))}
                empty="No source."
              />
            </Panel>
          </Panels>
        </>
      );
    if (step === 1)
      return (
        <>
          <Lead>
            Decide each missing patch. The choice is filled in from its call; change it if you know better.
            Defer is a recorded wait: the finding stays open and it is not “safe”.
          </Lead>
          {keptRows.length > 0 && (
            <Lines
              label="Already deferred"
              lines={keptRows.map((i) => ({ id: i.id, text: `${i.title}: ${i.text}` }))}
            />
          )}
          {decidable.length === 0 && <Lead>Nothing to decide: no missing patch is waiting.</Lead>}
          {decidable.map((i) => {
            const choice = choiceOf(i);
            const mayDefer = !!i.defer?.canDefer && kit.may('deferrals.record');
            return (
              <Block
                key={i.id}
                label={i.title}
                title={`${i.title} · ${callWords(i.call)}`}
                part="today-item"
                lines={[{ text: i.text, quiet: true }]}
              >
                <Actions>
                  {(['now', 'plan', 'defer'] as const).map((c) => (
                    <Button
                      key={c}
                      look={choice === c ? 'primary' : 'plain'}
                      aria-pressed={choice === c}
                      disabled={c === 'defer' && !mayDefer}
                      title={
                        c === 'defer' && !mayDefer
                          ? 'Only a row whose call is Defer for now can be deferred, by a person who may record a wait.'
                          : undefined
                      }
                      data-choice={c}
                      onClick={() => pick(i, c)}
                    >
                      {CHOICE_WORDS[c]}
                    </Button>
                  ))}
                </Actions>
                {choice === 'defer' && (
                  <>
                    <TextField
                      label="Why you wait"
                      value={saved.reasons[i.id] ?? ''}
                      maxLength={300}
                      onChange={(e) => change({ reasons: { ...saved.reasons, [i.id]: e.target.value } })}
                    />
                    <TextField
                      label={`Days (1 to ${DEFER_MAX_DAYS})`}
                      type="number"
                      min={1}
                      max={DEFER_MAX_DAYS}
                      value={daysOf(i)}
                      onChange={(e) => change({ days: { ...saved.days, [i.id]: e.target.value } })}
                    />
                  </>
                )}
              </Block>
            );
          })}
        </>
      );
    if (step === 2) {
      const total = inbox!.patching.patches;
      return (
        <>
          <Lead>
            One approval request for everything marked Patch now. The {DOER} asks; an {CHECKER} who did not
            ask decides.
          </Lead>
          <Panels wide>
            <Panel title="Patch now" hint={`${now.length} of ${decidable.length}`}>
              <ItemList
                rows={now.map((i) => ({ id: i.id, title: i.title, text: i.text }))}
                empty="Nothing is marked Patch now, so there is nothing to approve."
              />
            </Panel>
            <Panel title="Plan and Defer" hint={`${decidable.length - now.length} rows`}>
              <ItemList
                rows={decidable
                  .filter((i) => choiceOf(i) !== 'now')
                  .map((i) => ({
                    id: i.id,
                    title: i.title,
                    text:
                      choiceOf(i) === 'defer'
                        ? `Defer: ${saved.reasons[i.id] ?? ''}`
                        : 'Plan: no request today.',
                    badge: { text: CHOICE_WORDS[choiceOf(i)], tone: TONES[choiceOf(i)] },
                  }))}
                empty="None."
              />
            </Panel>
          </Panels>
          {now.length > 0 && (
            <Banner tone="warn" icon={WaitsIcon}>
              The Patching install covers the whole list of{' '}
              {plural(total, 'missing patch', 'missing patches')}, not only the {now.length} marked here. A
              Plan or Defer row is not left out of it.
            </Banner>
          )}
          {!mayAsk && now.length > 0 && (
            <Lead>
              Only an {DOER} can ask. Choose a person who may, in the header, then come back to this page.
            </Lead>
          )}
        </>
      );
    }
    if (step === 3) return approvalView();
    return summaryView();
  };

  const approvalView = () => {
    const { row, job, after, error: problem } = follow;
    const by = row?.askedBy ?? '';
    const waits = !row || row.state === 'asked';
    const ended = job?.state === 'done';
    const left = after?.patches;
    return (
      <>
        <Lead>
          {from} The request waits for an {CHECKER} who did not ask. After Approve the install runs and the
          servers are checked again.
        </Lead>
        {problem && <ErrorState title="The request could not be read" text={problem} />}
        <Panels wide>
          <Panel title="Approval" link={{ to: '/approvals', text: 'Open Approvals' }}>
            <Lines
              label="Approval"
              lines={[
                {
                  id: 'asked',
                  text: by ? `Asked by ${by} (${DOER}).` : `Asked by an ${DOER}.`,
                  part: 'today-asked',
                },
                waits
                  ? { id: 'state', text: `Waits for an ${CHECKER} who did not ask.`, part: 'today-waits' }
                  : row!.state === 'done'
                    ? {
                        id: 'state',
                        text: `Approved by ${row!.decidedBy} (${CHECKER}).`,
                        part: 'today-approved',
                      }
                    : {
                        id: 'state',
                        text: `The request ended: ${row!.stateText}. ${row!.said ?? ''}`.trim(),
                        problem: true,
                        part: 'today-failed',
                      },
              ]}
            />
          </Panel>
          <Panel title="Install and check again">
            <Lines
              label="Install"
              lines={[
                !job
                  ? { id: 'job', text: waits ? 'Nothing runs until the Approver decides.' : 'Starting.' }
                  : ended
                    ? whole(job)
                      ? { id: 'job', text: 'The install finished.', part: 'today-installed' }
                      : {
                          id: 'job',
                          text: 'The install ended, but not on every server.',
                          problem: true,
                          part: 'today-stopped',
                        }
                    : { id: 'job', text: 'The install is running.', part: 'today-running' },
                ...(job?.results ?? []).map((r) => ({ id: r.server, text: `${r.server}: ${r.status}` })),
                ...(ended && after
                  ? [
                      {
                        id: 'after',
                        text:
                          left === 0
                            ? 'Checked again: no patch is missing now.'
                            : `Checked again: ${plural(left ?? 0, 'patch', 'patches')} still missing.`,
                        problem: left !== 0,
                        part: 'today-recheck',
                      },
                    ]
                  : []),
              ]}
            />
          </Panel>
        </Panels>
        {ended && (
          <Panel title="Proof" link={{ to: '/audit', text: 'Open Audit' }}>
            <Lines
              label="Proof"
              lines={[
                {
                  id: 'proof',
                  // The proof counts what the results say, never the size of the approved list.
                  text: `${
                    whole(job)
                      ? `${plural(job?.proof?.patches ?? saved.asked?.patches ?? 0, 'patch', 'patches')} installed on ${plural(
                          (job?.results ?? []).length,
                          'server',
                        )}`
                      : `Stopped: ${installedOn(job)} of ${plural((job?.results ?? []).length, 'server')} patched`
                  }. Asked by ${by}, approved by ${row?.decidedBy ?? ''}${job?.entryId ? `. Audit line ${job.entryId}.` : '.'}`,
                  problem: !whole(job),
                  part: whole(job) ? 'today-proof' : 'today-proof-stopped',
                },
              ]}
            />
          </Panel>
        )}
      </>
    );
  };

  const summaryView = () => {
    const { row, job, after } = follow;
    const asked = saved.asked;
    return (
      <>
        <Lead>{from} What was decided today.</Lead>
        <Panels wide>
          <Panel title="Decisions" hint={plural(saved.decided.length, 'row')}>
            <ItemList
              rows={saved.decided.map((d) => ({
                id: d.id,
                title: d.title,
                text: d.note || CHOICE_WORDS[d.choice],
                badge: { text: CHOICE_WORDS[d.choice], tone: TONES[d.choice] },
              }))}
              empty="No row was decided."
            />
          </Panel>
          <Panel title="Request" {...(asked ? { link: { to: '/audit', text: 'Open Audit' } } : {})}>
            <Lines
              label="Request"
              lines={[
                asked
                  ? {
                      id: 'req',
                      text:
                        row?.state === 'done'
                          ? job?.state === 'done'
                            ? `Approved by ${row.decidedBy}. ${
                                whole(job)
                                  ? 'Installed.'
                                  : `Stopped: ${installedOn(job)} of ${plural(job.results?.length ?? 0, 'server')} patched.`
                              } ${
                                after?.patches === 0
                                  ? 'Checked again: no patch is missing.'
                                  : `Checked again: ${plural(after?.patches ?? 0, 'patch', 'patches')} still missing.`
                              }`
                            : `Approved by ${row.decidedBy}. The install is not finished.`
                          : row?.state === 'failed' || row?.state === 'unknown'
                            ? `The request ended: ${row.stateText}. ${row.said ?? ''}`.trim()
                            : 'Asked. Still waits for an Approver (checker).',
                      part: 'today-summary-request',
                    }
                  : { id: 'req', text: 'No approval request: nothing was marked Patch now.' },
              ]}
            />
          </Panel>
        </Panels>
      </>
    );
  };

  const canNext =
    step === 0 || (step === 1 && decidable.every((i) => choiceOf(i) !== 'defer' || deferReady(i)));
  return (
    <>
      <Stepper label="Steps of Today" steps={STEPS} current={step} />
      {view()}
      <Actions>
        {step > 0 && step < 3 && (
          <Button data-action="today-back" onClick={() => change({ step: step - 1 })}>
            Back
          </Button>
        )}
        {step < 2 && (
          <Button
            look="primary"
            data-action="today-next"
            disabled={!inbox || !canNext}
            onClick={() => change({ step: step + 1 })}
          >
            Next
          </Button>
        )}
        {step === 2 && (
          <Button
            look="primary"
            data-action="today-ask"
            disabled={busy || !inbox || (now.length > 0 && !mayAsk)}
            onClick={() => void ask()}
          >
            {now.length ? 'Ask for approval' : 'Save and see the summary'}
          </Button>
        )}
        {step === 3 && (
          <Button look="primary" data-action="today-summary" onClick={() => change({ step: 4 })}>
            See the summary
          </Button>
        )}
        {step === 4 && (
          <Button data-action="today-restart" onClick={restart}>
            Start a new day
          </Button>
        )}
      </Actions>
    </>
  );
}
