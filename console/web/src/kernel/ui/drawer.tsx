import { Dialog } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { showAiUsage, type AiUsage } from '../../../../contract/explain.ts';
import { Button } from './button.tsx';
import { CloseIcon, PrintIcon } from './icons.ts';

export interface DrawerProps {
  open: boolean;
  onClose(): void;
  title: string;
  /** One line under the title. */
  about?: string;
  /** Puts the focus back where it was, after the drawer closed. */
  returnFocus?(): void;
  /**
   * Offers "Print or save as PDF". The print view is this drawer's title and fields only, always light: the rest of
   * the page, its list and its buttons do not print (Goal 42, M2 slice 2.3: FUTURE row 51).
   */
  onPrint?(): void;
  children: ReactNode;
}

/** A panel from the right edge, for the detail of one thing. Esc closes it. */
export function Drawer(props: DrawerProps) {
  return (
    <Dialog.Root open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-foreground/30" />
        <Dialog.Content
          aria-describedby={undefined}
          data-part="drawer"
          data-print={props.onPrint ? 'proof' : undefined}
          onCloseAutoFocus={(event) => {
            if (!props.returnFocus) return;
            event.preventDefault();
            props.returnFocus();
          }}
          className="fixed inset-y-0 right-0 z-50 flex w-drawer max-w-full flex-col border-l bg-card shadow-xl"
        >
          <div className="flex items-start gap-3 border-b p-4">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-base font-semibold break-words">{props.title}</Dialog.Title>
              {props.about && <p className="text-sm text-muted-foreground">{props.about}</p>}
            </div>
            {props.onPrint && (
              <Button icon={PrintIcon} onClick={props.onPrint}>
                Print or save as PDF
              </Button>
            )}
            <Dialog.Close asChild>
              <Button look="quiet" icon={CloseIcon} label="Close" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{props.children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Names and values, one under the other. */
export function Fields(props: { fields: readonly { label: string; value: string; code?: boolean }[] }) {
  return (
    <dl className="grid gap-3 text-sm">
      {props.fields.map((field) => (
        <div key={field.label}>
          <dt className="text-xs font-semibold text-muted-foreground">{field.label}</dt>
          <dd className={field.code ? 'font-mono break-all' : 'break-words'}>{field.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A titled block in a drawer: a heading, plain lines and, below, what a person may do (fields and a button). */
export function Block(props: {
  label: string;
  title: string;
  lines: readonly { text: string; quiet?: boolean }[];
  children?: ReactNode;
  /** The data-part of the block (tests find it by this); "deferral" when not given. */
  part?: string;
}) {
  return (
    <section
      aria-label={props.label}
      data-part={props.part ?? 'deferral'}
      className="mb-4 flex flex-col gap-3"
    >
      <h3 className="text-sm font-semibold">{props.title}</h3>
      {props.lines.map((line, i) => (
        <p key={i} className={line.quiet ? 'text-sm text-muted-foreground' : 'text-sm'}>
          {line.text}
        </p>
      ))}
      {props.children}
    </section>
  );
}

/** A short reading of one thing (What, Why, Next step): a label and its lines, one fact or one step each. */
export function ReadingPanel(props: { parts: readonly { label: string; lines: readonly string[] }[] }) {
  return (
    <section aria-label="In plain words" data-part="explain" className="mb-4 space-y-2 text-sm">
      {props.parts.map((part) => (
        <div key={part.label} data-part={`explain-${part.label.toLowerCase().replace(' ', '-')}`}>
          <p>
            <strong>{part.label}.</strong>
          </p>
          <ul className="list-disc pl-5">
            {part.lines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      ))}
      {/* Goal F (#467), M4: this reading is made from the row's own fields. It says so, so Sample, a stopped bridge and a reader that
          cannot answer all read the same way: not the AI. */}
      <p data-part="explain-by" className="text-xs text-muted-foreground">
        Written from this row’s own fields. Not the AI.
      </p>
    </section>
  );
}

/**
 * The AI reader's explanation of one row (Goal F, #467): a button, then "AI" with its trace id and the text, or "Not the AI"
 * with the reason. The text is shown as text only, never as HTML. The page module owns the call; this only draws it.
 */
export function AiPanel(props: {
  busy: boolean;
  answer: {
    parts: { label: string; lines: { text: string; source: string }[] }[];
    trace: string;
    usage?: AiUsage;
  } | null;
  why: string;
  onAsk(): void;
  /** Goal Q (#594): keep this answer as a note. Absent: it cannot be saved here. */
  onSave?(): Promise<void>;
  /** The sample page (MOCK): the button is here so a person finds it, and it says honestly that no AI model is connected. */
  sample?: boolean;
}) {
  const [pressed, setPressed] = useState(false);
  // Goal Q: what became of "Save as note", for the answer it was pressed on.
  const [kept, setKept] = useState<{ answer: unknown; words: string; done: boolean } | null>(null);
  const mine = kept && kept.answer === props.answer ? kept : null;
  const save = async () => {
    const answer = props.answer;
    setKept({ answer, words: 'Saving…', done: true });
    try {
      await props.onSave!();
      setKept({ answer, words: 'Saved as a note: AI answer, not checked.', done: true });
    } catch (e) {
      setKept({ answer, words: `Not saved: ${(e as Error).message}`, done: false });
    }
  };
  const why =
    props.why ||
    (props.sample && pressed
      ? 'this is the sample page, so no AI model is connected. In the live page this button asks one.'
      : '');
  return (
    <section aria-label="Explained by the AI" data-part="ai-explain" className="mb-4 space-y-2 text-sm">
      {!props.answer && (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => (props.sample ? setPressed(true) : props.onAsk())} disabled={props.busy}>
            {props.busy ? 'Asking the AI…' : '✨ Ask AI'}
          </Button>
          <span data-part="ai-promise" className="text-xs text-muted-foreground">
            It only explains. It never changes anything.
          </span>
        </div>
      )}
      {props.answer && (
        <div data-part="ai-answer">
          <p>
            <strong data-part="ai-by">AI</strong>
            {props.answer.trace && (
              <>
                {' · '}
                <span data-part="ai-trace">Trace {props.answer.trace}</span>
              </>
            )}
          </p>
          {props.answer.parts.map((part) => (
            <div key={part.label} data-part="ai-part">
              <p className="font-medium">{part.label}</p>
              <ul className="list-disc pl-5">
                {part.lines.map((line) => (
                  <li key={line.text} data-part="ai-line">
                    {line.text}{' '}
                    <span data-part="ai-source" className="text-xs text-muted-foreground">
                      Source: {line.source}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {props.answer.usage && (
            <p data-part="ai-usage" className="mt-1 text-xs text-muted-foreground">
              {showAiUsage(props.answer.usage)}
            </p>
          )}
          {props.onSave && (
            <div data-part="ai-save" className="mt-2 flex flex-wrap items-center gap-3">
              <Button onClick={() => void save()} disabled={!!mine?.done}>
                Save as note
              </Button>
              {mine && <span role="status">{mine.words}</span>}
            </div>
          )}
        </div>
      )}
      {why && (
        <p role="status" data-part="ai-not">
          Not the AI: {why} The reading above is from the row’s own fields.
        </p>
      )}
    </section>
  );
}
