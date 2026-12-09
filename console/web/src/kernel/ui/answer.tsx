// Goal S (#606): under a "Needs review" row, a person records an answer, or sees the earlier one and confirms it with one
// click. It is a person's word, not a proof: the verdict does not change, and nothing runs or closes.
import { useState } from 'react';
import {
  ANSWER_DEFAULT_DAYS,
  ANSWER_MAX_DAYS,
  ANSWER_REASONS,
  ANSWER_SENTENCE_MAX,
  answerEnded,
  answerFor,
  answerWords,
  sameServers,
  type AnswerFact,
  type AnswerReason,
  type AnswerRecord,
} from '../../../../contract/answers.ts';
import { Button } from './button.tsx';
import { SelectField, TextField } from './field.tsx';
import { say } from './notes.tsx';

const REASONS = Object.keys(ANSWER_REASONS) as AnswerReason[];

export function AnswerBox({
  row,
  all,
  may,
  send,
}: {
  row: { product: string; cves: string[]; label: string; on: string[] };
  /** Null: the earlier answers were not read, which is never "none". */
  all: readonly AnswerFact[] | null;
  may: boolean;
  send(input: AnswerRecord): Promise<void>;
}) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState(-1),
    [sentence, setSentence] = useState(''),
    [days, setDays] = useState(String(ANSWER_DEFAULT_DAYS)),
    [busy, setBusy] = useState(false);
  const now = new Date();
  const found = all && answerFor(all, row, now);
  // A confirm repeats an answer only for the servers it was given for.
  const here = !!found && sameServers(found.answer, row);
  // At most 100 CVE numbers in one answer; the box then says which numbers an answer does not name.
  const named = row.cves.slice(0, 100);
  const n = Number(days);
  const ready =
    reason >= 0 && sentence.trim().length > 0 && Number.isInteger(n) && n >= 1 && n <= ANSWER_MAX_DAYS;
  const record = async (input: AnswerRecord, said: string) => {
    setBusy(true);
    try {
      await send(input);
      say(said, 'ok');
      setOpen(false);
      setReason(-1);
      setSentence('');
    } catch (e) {
      say((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  // A signed-out reader gets no sentence, and nothing to press.
  return (
    <div
      role="group"
      aria-label={`Answer for ${row.label}`}
      data-part="answer"
      className="flex flex-col gap-2 text-sm"
    >
      {all === null && <p>Earlier answers: not read.</p>}
      {found && (
        <>
          {answerWords(found, now).map((line) => (
            <p key={line}>{line}</p>
          ))}
          {!here && <p>It was given for other servers. Write an answer for this row.</p>}
          <p className="text-muted-foreground">
            It is a person&rsquo;s word, not a proof. The row stays open.
          </p>
        </>
      )}
      {may && found && here && !answerEnded(found.answer, now) && (
        <Button
          disabled={busy || !found.answer.sentence}
          data-action="answer-confirm"
          onClick={() =>
            void record(
              {
                product: row.product,
                // Only the CVE numbers that the earlier answer names: a confirm never answers more.
                cves: found.covered.slice(0, 100),
                on: row.on,
                label: row.label,
                reason: found.answer.reason,
                sentence: found.answer.sentence,
                days: ANSWER_DEFAULT_DAYS,
                confirms: found.answer.id,
              },
              'Confirmed. The row stays open.',
            )
          }
        >
          {`Confirm this answer for ${ANSWER_DEFAULT_DAYS} days`}
        </Button>
      )}
      {may && !open && (
        <Button data-action="answer-write" onClick={() => setOpen(true)}>
          {found ? 'Write another answer' : 'Answer this row'}
        </Button>
      )}
      {may && open && (
        <>
          <SelectField
            label="Reason"
            placeholder="Pick a reason"
            value={reason}
            options={REASONS.map((r) => ANSWER_REASONS[r])}
            onChange={setReason}
          />
          <TextField
            label="One sentence"
            value={sentence}
            maxLength={ANSWER_SENTENCE_MAX}
            onChange={(e) => setSentence(e.target.value)}
          />
          <p className="text-muted-foreground">
            You can speak the sentence with the dictation of your computer.
          </p>
          <TextField
            label={`Days it stands (1 to ${ANSWER_MAX_DAYS})`}
            type="number"
            min={1}
            max={ANSWER_MAX_DAYS}
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
          {ready && (
            <p data-part="answer-readback">{`It will record: ${ANSWER_REASONS[REASONS[reason]]}. "${sentence.trim()}" For ${n} days.`}</p>
          )}
          <Button
            look="primary"
            disabled={busy || !ready}
            data-action="answer-record"
            onClick={() =>
              void record(
                { ...row, cves: named, reason: REASONS[reason], sentence: sentence.trim(), days: n },
                'The answer is recorded. The row stays open.',
              )
            }
          >
            Record the answer
          </Button>
        </>
      )}
    </div>
  );
}
