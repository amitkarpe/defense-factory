// Goal I (#556): on a missing patch whose call is "Defer for now", a person may record a deferral (a reason and a number of days),
// and end one that stands or reopened. It is a recorded wait, not "safe": the finding stays open and the call word does not change.
// The AI never records one. The console writes one line to the audit trail when a person does it.
import { useState } from 'react';
import { DEFER_DEFAULT_DAYS, DEFER_MAX_DAYS } from '../../../../contract/deferrals.ts';
import type { ViewKit } from '../../kernel/module.ts';
import { Block, Button, TextField, say } from '../../kernel/ui/index.ts';
import { confirmed, type Answered, type RowDefer } from './facts.ts';

export function DeferPanel({ defer, kit, onChanged }: { defer: RowDefer; kit: ViewKit; onChanged(): void }) {
  const [reason, setReason] = useState(''),
    [days, setDays] = useState(String(DEFER_DEFAULT_DAYS)),
    [busy, setBusy] = useState(false);
  const mayRecord = kit.may('deferrals.record'),
    mayEnd = kit.may('deferrals.end');
  const send = async (path: string, input: unknown, said: string) => {
    setBusy(true);
    try {
      say(confirmed(await kit.post<Answered>(path, { input }), said, 'done'), 'ok');
      onChanged();
    } catch (e) {
      say((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  if (defer.standing) {
    return (
      <Block
        label="Deferral"
        title="Deferral"
        lines={[
          { text: defer.standing.words },
          {
            text: 'A deferral is a recorded wait. The finding stays open and this is not \u201csafe\u201d.',
            quiet: true,
          },
        ]}
      >
        {mayEnd && (
          <Button
            disabled={busy}
            data-action="deferral-end"
            onClick={() =>
              void send(
                '/v1/deferrals/commands/end',
                { id: defer.standing!.id },
                'The deferral ended. The row is read again.',
              )
            }
          >
            End this deferral
          </Button>
        )}
      </Block>
    );
  }
  if (!defer.canDefer || !mayRecord) return null;
  const n = Number(days);
  const ready = reason.trim().length > 0 && Number.isInteger(n) && n >= 1 && n <= DEFER_MAX_DAYS;
  return (
    <Block
      label="Defer this row"
      title="Wait on this row"
      lines={[
        {
          text: 'You record a wait for a time. The finding stays open; it is not \u201csafe\u201d. It opens again when the days pass or the evidence changes.',
          quiet: true,
        },
      ]}
    >
      <TextField
        label="Why you wait"
        value={reason}
        maxLength={300}
        onChange={(e) => setReason(e.target.value)}
      />
      <TextField
        label={`Days (1 to ${DEFER_MAX_DAYS})`}
        type="number"
        min={1}
        max={DEFER_MAX_DAYS}
        value={days}
        onChange={(e) => setDays(e.target.value)}
      />
      <Button
        look="primary"
        disabled={busy || !ready}
        data-action="deferral-record"
        onClick={() =>
          void send(
            '/v1/deferrals/commands/record',
            { key: defer.key, label: defer.label, reason: reason.trim(), days: n, evidence: defer.evidence },
            'The wait is recorded. The finding stays open.',
          )
        }
      >
        Defer for now
      </Button>
    </Block>
  );
}
