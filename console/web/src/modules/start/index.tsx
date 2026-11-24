// The Start here page (Goal N, #577): the four steps of one fix, each with a link to the page that does it. It only
// explains and links. Nothing here reads a server or changes anything, so it is the same in MOCK and LIVE.
import type { PageModule } from '../../kernel/module.ts';
import { Lead, NextIcon, Panel, Panels } from '../../kernel/ui/index.ts';

const STEPS = [
  {
    title: '1. What came in',
    text: 'A notice, a scanner file or a Patch Manager scan. Read it here: nothing changes yet.',
    link: { to: '/notice', text: 'Read a notice' },
  },
  {
    title: '2. What needs action',
    text: 'The missing patches, each with a call: Patch now, Plan, check evidence, or Defer.',
    link: { to: '/patching', text: 'Open Patching' },
  },
  {
    title: '3. Ask for approval',
    text: 'The Executor (doer) asks. An Approver (checker) who did not ask decides in Approvals. Nobody approves their own request.',
    link: { to: '/approvals', text: 'Open Approvals' },
  },
  {
    title: '4. Install and prove',
    text: 'After Approve the fixed commands run, the server is checked again, and the Audit log keeps the proof.',
    link: { to: '/audit', text: 'Open Audit' },
  },
] as const;

function StartView() {
  return (
    <>
      <Lead>Four steps from a finding to a proof. Pick the step you are on.</Lead>
      <Panels>
        {STEPS.map((step) => (
          <Panel key={step.title} title={step.title} link={step.link}>
            <p data-part="start-step">{step.text}</p>
          </Panel>
        ))}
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
