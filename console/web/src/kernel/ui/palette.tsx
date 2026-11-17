// The command palette (docs/foundation/M2.md, decision 5): ⌘K or Ctrl+K opens it, typing narrows it, the arrows
// move, Enter goes. Its entries are the pages of the menu and the console's own commands. It only moves the person
// to a place or changes the look; it never acts on data.
import { Dialog } from 'radix-ui';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { cx } from './cx.ts';
import { SearchIcon, type Icon } from './icons.ts';

export interface Entry {
  id: string;
  title: string;
  icon: Icon;
  run(): void;
}

/** The entries whose title has every word typed, in their own order. */
export const narrow = (entries: readonly Entry[], typed: string): Entry[] => {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((e) => words.every((w) => e.title.toLowerCase().includes(w)));
};

export function Palette(props: { entries: readonly Entry[] }) {
  const [open, setOpen] = useState(false),
    [typed, setTyped] = useState(''),
    [active, setActive] = useState(0);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setTyped('');
        setActive(0);
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const shown = narrow(props.entries, typed);
  const at = Math.min(active, Math.max(shown.length - 1, 0));
  const go = (entry: Entry | undefined) => {
    if (!entry) return;
    setOpen(false);
    entry.run();
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') setActive((at + 1) % Math.max(shown.length, 1));
    else if (event.key === 'ArrowUp') setActive((at - 1 + shown.length) % Math.max(shown.length, 1));
    else if (event.key === 'Enter') go(shown[at]);
    else return;
    event.preventDefault();
  };
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setTyped('');
          setActive(0);
        }
        setOpen(next);
      }}
    >
      {/* The search bar of the top of the page opens the palette too. */}
      <Dialog.Trigger asChild>
        <button
          type="button"
          data-part="search"
          className="flex h-control w-full max-w-md items-center gap-2 rounded-lg border bg-background px-3 text-sm text-muted-foreground hover:border-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <SearchIcon aria-hidden className="size-4" />
          <span className="flex-1 truncate text-left">Search pages and commands</span>
          <kbd className="rounded border bg-muted px-1.5 font-sans text-xs">⌘K</kbd>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[65] bg-foreground/30" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-24 left-1/2 z-[70] w-palette max-w-full -translate-x-1/2 rounded-lg border bg-card shadow-xl"
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <div className="flex items-center gap-2 border-b px-3">
            <SearchIcon aria-hidden className="size-4 text-muted-foreground" />
            <input
              role="combobox"
              aria-expanded
              aria-controls="palette-list"
              aria-activedescendant={shown[at] ? `palette-${at}` : undefined}
              aria-label="Go to a page or run a command"
              placeholder="Go to a page or run a command"
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKey}
              className="h-control flex-1 bg-transparent text-sm outline-none"
            />
          </div>
          <ul
            id="palette-list"
            role="listbox"
            aria-label="Pages and commands"
            className="max-h-80 overflow-y-auto p-1"
          >
            {shown.map((entry, i) => (
              <li
                key={entry.id}
                id={`palette-${i}`}
                role="option"
                aria-selected={i === at}
                onClick={() => go(entry)}
                onMouseMove={() => setActive(i)}
                className={cx(
                  'flex h-control cursor-pointer items-center gap-2 rounded-md px-3 text-sm',
                  i === at && 'bg-muted',
                )}
              >
                <entry.icon aria-hidden className="size-4 shrink-0" />
                {entry.title}
              </li>
            ))}
            {shown.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">Nothing fits.</li>}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
