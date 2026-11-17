// Short notes that come and go by themselves: "Exported 3 lines", "Updated". A screen reader reads them.
import { useSyncExternalStore } from 'react';
import type { Tone } from './badge.tsx';
import { Button } from './button.tsx';
import { cx } from './cx.ts';
import { CloseIcon } from './icons.ts';

interface Note {
  id: number;
  text: string;
  tone: Tone;
}
const STAY_MS = 8000;
let notes: readonly Note[] = [];
let next = 1;
const listeners = new Set<() => void>();
const set = (to: readonly Note[]): void => {
  notes = to;
  for (const listener of listeners) listener();
};
const drop = (id: number): void => set(notes.filter((note) => note.id !== id));

/** Shows a note. A problem stays until the person closes it. */
export function say(text: string, tone: Tone = 'plain'): void {
  const id = next++;
  set([...notes.filter((note) => note.text !== text), { id, text, tone }].slice(-4));
  if (tone !== 'danger') setTimeout(() => drop(id), STAY_MS);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const BORDERS: Record<Tone, string> = {
  plain: 'border-l-primary',
  info: 'border-l-info',
  ok: 'border-l-ok',
  warn: 'border-l-warn',
  danger: 'border-l-danger',
};

/** The place where the notes show. The console has one. */
export function Notes() {
  const shown = useSyncExternalStore(subscribe, () => notes);
  return (
    <div
      role="status"
      data-part="notes"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      {shown.map((note) => (
        <div
          key={note.id}
          data-tone={note.tone}
          className={cx(
            'pointer-events-auto flex w-96 max-w-full items-start gap-2 rounded-lg border border-l-4 bg-popover p-3 text-sm shadow-lg',
            BORDERS[note.tone],
          )}
        >
          <p className="min-w-0 flex-1">{note.text}</p>
          <Button look="quiet" icon={CloseIcon} label="Close this note" onClick={() => drop(note.id)} />
        </div>
      ))}
    </div>
  );
}
