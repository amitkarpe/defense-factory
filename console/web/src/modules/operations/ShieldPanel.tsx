// Goal Y (#619): a stop-gap for a package that has a flaw and no installed fix. A person who may ask can look at what a shield would do on the
// servers that have the package (the look reads only), see the exact change, and ask for it. A manager who did not ask approves it in
// Approvals; the result and its undo are in Audit. A shield is never called a fix.
import { useState } from 'react';
import { isShieldService, shieldWhat, type ShieldPlan } from '../../../../../app/src/core/shield.ts';
import type { ViewKit } from '../../kernel/module.ts';
import { Block, Button } from '../../kernel/ui/index.ts';
import { asked, confirmed, type Answered } from './facts.ts';

/** At most this many servers are looked at in one go: each look sends one read-only command. */
const MAX_SERVERS = 5;

/** The services a shield may stop are the package names of the list: only those get this panel. */
export const shieldable = (pkg: string): boolean => isShieldService(pkg);

export function ShieldPanel({ pkg, servers: all, kit }: { pkg: string; servers: string[]; kit: ViewKit }) {
  const servers = all.slice(0, MAX_SERVERS);
  const [busy, setBusy] = useState(''),
    [plans, setPlans] = useState<ShieldPlan[] | null>(null),
    [limits, setLimits] = useState(''),
    [said, setSaid] = useState<string[]>([]),
    [why, setWhy] = useState('');
  if (!kit.may('operations.shield')) return null;
  const look = async () => {
    setBusy('look');
    setWhy('');
    setSaid([]);
    try {
      const answers = await Promise.all(
        servers.map((s) =>
          kit.get<{ plan: ShieldPlan; limits: string }>(
            `/v1/operations/shield?server=${encodeURIComponent(s)}&service=${encodeURIComponent(pkg)}`,
          ),
        ),
      );
      setPlans(answers.map((a) => a.plan));
      setLimits(answers[0]?.limits ?? '');
    } catch (e) {
      setPlans(null);
      setWhy(e instanceof Error ? e.message : 'It failed.');
    } finally {
      setBusy('');
    }
  };
  const ask = async (plan: ShieldPlan) => {
    setBusy(plan.server);
    setWhy('');
    try {
      const c = asked('shield-apply', 'Shield', { planId: plan.planId, what: shieldWhat(plan) });
      const answer = await kit.post<Answered>(`/v1/operations/commands/${c.id}`, { input: c.input });
      setSaid((s) => [
        ...s,
        `${plan.server}: ${confirmed(answer, 'Asked. A manager who did not ask decides, in Approvals. The result and the undo are in Audit.', 'asked')}`,
      ]);
    } catch (e) {
      setWhy(e instanceof Error ? e.message : 'It failed.');
    } finally {
      setBusy('');
    }
  };
  const lines = [
    ...(plans
      ? plans.flatMap((p) =>
          p.service || p.rule
            ? [
                { text: `${shieldWhat(p)}. The flaw stays in the package.` },
                ...p.notes.map((text) => ({ text, quiet: true })),
              ]
            : [{ text: `${p.server}: nothing to shield. ${p.notes.join(' ')}`.trim() }],
        )
      : [
          {
            text: `Looks at ${pkg} on ${servers.join(', ')} (one read-only command and AWS reads for each server). A shield is a stop-gap, not a fix: it stops the service and removes one rule of this project's own group. Nothing changes until a manager approves.`,
            quiet: true,
          },
        ]),
    ...(all.length > servers.length
      ? [
          {
            text: `${all.length - servers.length} more servers were not looked at (${MAX_SERVERS} at most).`,
            quiet: true,
          },
        ]
      : []),
    ...(limits && plans ? [{ text: limits, quiet: true }] : []),
    ...said.map((text) => ({ text })),
    ...(why ? [{ text: why }] : []),
  ];
  return (
    <Block part="shield" label="Shield (not a fix)" title="Shield (not a fix)" lines={lines}>
      <Button disabled={!!busy} data-action="shield-look" onClick={() => void look()}>
        {busy === 'look' ? 'Looking…' : plans ? 'Look again' : 'Look for a shield'}
      </Button>
      {kit.may('operations.shield-apply')
        ? (plans ?? [])
            .filter((p) => p.service || p.rule)
            .map((p) => (
              <Button key={p.server} disabled={!!busy} data-action="shield-ask" onClick={() => void ask(p)}>
                {busy === p.server ? 'Asking…' : `Ask to shield ${p.server}`}
              </Button>
            ))
        : null}
    </Block>
  );
}
