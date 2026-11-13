import { DropdownMenu } from 'radix-ui';
import type { ReactNode } from 'react';
import { CheckIcon } from './icons.ts';

const ITEM =
  'flex cursor-default items-center gap-2 rounded-md py-1.5 pr-3 pl-8 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground';

/** A menu that opens from a button. `trigger` is that button. */
export function Menu(props: { trigger: ReactNode; label: string; children: ReactNode }) {
  return (
    // Not modal: the rest of the page stays as it is for a screen reader, and a click outside closes the menu.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{props.trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          aria-label={props.label}
          className="z-50 max-h-80 min-w-48 overflow-y-auto rounded-lg border bg-popover p-1 text-foreground shadow-lg"
        >
          {props.children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const Tick = ({ children }: { children: ReactNode }) => (
  <span className="absolute left-2 inline-flex size-4 items-center justify-center">{children}</span>
);

/** A line that can be ticked. The menu stays open, so the person can tick several. */
export function MenuCheck(props: {
  checked: boolean;
  onChange(): void;
  children: ReactNode;
  more?: string;
  disabled?: boolean;
}) {
  return (
    <DropdownMenu.CheckboxItem
      checked={props.checked}
      disabled={props.disabled}
      onCheckedChange={props.onChange}
      onSelect={(event) => event.preventDefault()}
      className={`relative ${ITEM}`}
    >
      <Tick>
        <DropdownMenu.ItemIndicator>
          <CheckIcon aria-hidden className="size-4" />
        </DropdownMenu.ItemIndicator>
      </Tick>
      <span className="flex-1">{props.children}</span>
      {props.more && <span className="tabular text-xs text-muted-foreground">{props.more}</span>}
    </DropdownMenu.CheckboxItem>
  );
}

/** Lines of which one is chosen. */
export function MenuChoice(props: {
  value: string;
  onChange(value: string): void;
  options: readonly { value: string; label: string; more?: string }[];
}) {
  return (
    <DropdownMenu.RadioGroup value={props.value} onValueChange={props.onChange}>
      {props.options.map((option) => (
        <DropdownMenu.RadioItem key={option.value} value={option.value} className={`relative ${ITEM}`}>
          <Tick>
            <DropdownMenu.ItemIndicator>
              <CheckIcon aria-hidden className="size-4" />
            </DropdownMenu.ItemIndicator>
          </Tick>
          <span className="flex-1">{option.label}</span>
          {option.more && <span className="text-xs text-muted-foreground">{option.more}</span>}
        </DropdownMenu.RadioItem>
      ))}
    </DropdownMenu.RadioGroup>
  );
}

/** One line that does one thing. */
export function MenuItem(props: { onSelect(): void; children: ReactNode }) {
  return (
    <DropdownMenu.Item onSelect={props.onSelect} className={`relative ${ITEM}`}>
      {props.children}
    </DropdownMenu.Item>
  );
}

export function MenuNote({ children }: { children: ReactNode }) {
  return <p className="px-3 py-1.5 text-xs text-muted-foreground">{children}</p>;
}
