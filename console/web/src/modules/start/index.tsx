// The Start here page (Goal N, #577): the four steps of one fix. Each card is one link to the page that does the step,
// with a live line read from the lists that already exist. A count that cannot be read stays empty: the card still works.
// Nothing here changes anything, so it is the same in MOCK and LIVE.
import { useEffect, useState } from 'react';
import type { Overview } from '../../../../contract/overview.ts';
import type { PageModule, ViewKit } from '../../kernel/module.ts';
import { Button, Lead, NextIcon, Panel, Panels, StepCard } from '../../kernel/ui/index.ts';

interface Counts {
  notices?: number;
  requests?: number;
  lines?: number;
}
interface Listed {
  total: number;
}

const many = (n: number, one: string, other: string, none: string): string =>
  n === 0 ? none : `${n.toLocaleString('en-SG')} ${n === 1 ? one : other}`;

function useCounts(kit: ViewKit): Counts {
  const [counts, setCounts] = useState<Counts>({});
  useEffect(() => {
    let current = true;
    const set = (part: Counts) => current && setCounts((c) => ({ ...c, ...part }));
    const load = () => {
      // The live inbox is not read by the overview, so LIVE shows no notice count rather than a false "none".
      if (kit.mode !== 'LIVE')
        kit.get<Overview>('/v1/overview/summary').then(
          (o) => set({ notices: o.waiting.length }),
          () => undefined,
        );
      // The list filters on the words a row shows; a request waits under one of these two.
      Promise.all(
        ['Waits for a second person', 'Waits for a second manager'].map((w) =>
          kit.get<Listed>(`/v1/operations/requests?state=${encodeURIComponent(w)}&limit=1`),
        ),
      ).then(
        ([a, b]) => set({ requests: a.total + b.total }),
        () => undefined,
      );
      kit.get<Listed>('/v1/audit/entries?limit=1').then(
        (a) => set({ lines: a.total }),
        () => undefined,
      );
    };
    load();
    const timer = setInterval(load, 15_000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [kit]);
  return counts;
}

/** Sample data only: what a first-time person needs to know to walk one fix. Two names, one click each. */
function TrySample({ sample }: { sample: NonNullable<ViewKit['sample']> }) {
  const { asks, approves } = sample;
  return (
    <Panel title="Try it now on sample data" hint="Nothing here is real">
      <p>
        One person asks for a fix and a different person approves it. First be {asks} and open the guided way
        below. Then be {approves} and approve it in Approvals. The proof is in Audit.
      </p>
      <p>{sample.person ? `You are ${sample.person}.` : 'You are nobody yet, so you can only read.'}</p>
      <p>
        <Button data-action="be-asker" onClick={() => sample.pick(asks)}>
          Be {asks} (asks)
        </Button>{' '}
        <Button data-action="be-approver" onClick={() => sample.pick(approves)}>
          Be {approves} (approves)
        </Button>
      </p>
    </Panel>
  );
}

function StartView({ kit }: { kit: ViewKit }) {
  const c = useCounts(kit);
  return (
    <>
      <Lead>
        Four steps from a finding to a proof. Pick the step you are on, or take the guided way. The whole card
        is a link.
      </Lead>
      {kit.sample && (
        <Panels>
          <TrySample sample={kit.sample} />
        </Panels>
      )}
      <Panels>
        <StepCard
          to="/notice"
          icon="📥"
          title="1. What came in"
          text="A notice, a scanner file or a Patch Manager scan. Read it here: nothing changes yet."
          tip="Open the notices. You only read here; nothing changes."
          count={
            c.notices === undefined
              ? ''
              : many(c.notices, 'notice waiting', 'notices waiting', 'No notices waiting')
          }
        />
        <StepCard
          to="/patching"
          icon="🛠️"
          title="2. What needs action"
          text="The missing patches, each with a call: Patch now, Plan, check evidence, or Defer."
          tip="Open Patching. The Executor (doer) picks what to fix and asks for approval."
        />
        <StepCard
          to="/approvals"
          icon="✅"
          title="3. Ask for approval"
          text="The Executor (doer) asks. An Approver (checker) who did not ask decides in Approvals. Nobody approves their own request."
          tip="Open Approvals. A different person than the one who asked must decide."
          count={
            c.requests === undefined
              ? ''
              : many(
                  c.requests,
                  'request waiting for approval',
                  'requests waiting for approval',
                  'No requests waiting',
                )
          }
        />
        <StepCard
          to="/audit"
          icon="🧾"
          title="4. Install and prove"
          text="After Approve the fixed commands run, the server is checked again, and the Audit log keeps the proof."
          tip="Open Audit. Every action and its proof is kept here."
          count={
            c.lines === undefined
              ? ''
              : many(c.lines, 'line in the log', 'lines in the log', 'The log is empty')
          }
        />
        <StepCard
          to="/today"
          icon="🧭"
          title="Or take the guided way"
          text="Today walks the same four steps in one page: pick, ask, approve, prove."
          tip="Open Today. The same steps, one screen at a time."
        />
      </Panels>
    </>
  );
}

export const startPages: PageModule = {
  id: 'start',
  pages: [
    { kind: 'view', group: 'main', path: '/start', title: 'Start here', icon: NextIcon, View: StartView },
  ],
};
