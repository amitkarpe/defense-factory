// Small local components in the shadcn/ui style: Radix for behaviour, Tailwind for looks.
import * as RTabs from "@radix-ui/react-tabs";
import * as RCheckbox from "@radix-ui/react-checkbox";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { ComponentProps, ReactNode } from "react";
import type { Urgency } from "./core/match.ts";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const button = cva("inline-flex items-center justify-center gap-2 rounded-full font-bold transition-colors", {
  variants: {
    variant: {
      go: "bg-go text-on-go hover:bg-go-hover",
      outline: "border-2 border-line bg-surface text-ink hover:bg-surface-2",
      quiet: "text-muted hover:text-ink hover:bg-surface-2",
    },
    size: { lg: "px-8 py-4 text-xl", md: "px-5 py-2.5 text-base", sm: "px-3.5 py-1.5 text-sm" },
  },
  defaultVariants: { variant: "outline", size: "md" },
});

export function Button({ className, variant, size, type = "button", ...props }: ComponentProps<"button"> & VariantProps<typeof button>) {
  return <button type={type} className={cn(button({ variant, size }), className)} {...props} />;
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-3xl border border-line bg-surface p-6", className)} {...props} />;
}

const URGENCY: Record<Urgency, { label: string; cls: string }> = {
  urgent: { label: "Urgent", cls: "bg-crit-bg text-crit" },
  soon: { label: "Soon", cls: "bg-warn-bg text-warn" },
  routine: { label: "Routine", cls: "bg-ok-bg text-ok" },
};
export function UrgencyChip({ urgency }: { urgency: Urgency }) {
  const u = URGENCY[urgency];
  return <span className={cn("rounded-full px-3 py-1 text-sm font-bold whitespace-nowrap", u.cls)}>{u.label}</span>;
}

export function Pill({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn("rounded-full px-3 py-1 text-sm font-bold sm:whitespace-nowrap", className)} {...props} />;
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <RCheckbox.Root checked={checked} onCheckedChange={(v) => onChange(v === true)} aria-label={label}
      // No fade: on a phone a tap leaves focus on the box, and a fading fill looked ticked after an untick (validation #57/8).
      // The look follows the box's own state, in the same update as aria-checked.
      className="flex size-8 shrink-0 items-center justify-center rounded-lg border-2 text-xl leading-none [-webkit-tap-highlight-color:transparent]
        data-[state=checked]:border-go data-[state=checked]:bg-go data-[state=checked]:text-on-go data-[state=unchecked]:border-line data-[state=unchecked]:bg-surface">
      <RCheckbox.Indicator>✓</RCheckbox.Indicator>
    </RCheckbox.Root>
  );
}

export const Tabs = RTabs.Root;
export function TabList({ children }: { children: ReactNode }) {
  return <RTabs.List className="flex gap-2 overflow-x-auto rounded-full border border-line bg-surface p-1.5" aria-label="Sections">{children}</RTabs.List>;
}
/** `short` is the label on a phone, so that all tabs fit on one line at 375 px. */
export function Tab({ value, children, short, ...props }: { value: string; children: ReactNode; short?: ReactNode } & Omit<ComponentProps<typeof RTabs.Trigger>, "value" | "children">) {
  return (
    <RTabs.Trigger value={value} {...props}
      className="flex-1 whitespace-nowrap rounded-full px-3 py-3 text-base font-bold text-muted transition-colors sm:px-5 sm:text-lg data-[state=active]:bg-brand-soft data-[state=active]:text-brand">
      {short ? <><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{children}</span></> : children}
    </RTabs.Trigger>
  );
}
export const TabPanel = RTabs.Content;

/** The short name of this computer's time zone: "SGT" in Singapore, else what the browser gives, such as "GMT+1". */
const zone = (d: Date) => (Intl.DateTimeFormat().resolvedOptions().timeZone === "Asia/Singapore" ? "SGT"
  : new Intl.DateTimeFormat(undefined, { timeZoneName: "short" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "");

/** Tables on a phone (375 px): the header is hidden, every row is a card, every cell is a line with its column name in front (validation #57/7, #66). */
export const PHONE = {
  table: "max-sm:block",
  head: "max-sm:hidden",
  body: "max-sm:block",
  row: "max-sm:block max-sm:py-2",
  cell: "max-sm:block max-sm:break-words max-sm:py-0 max-sm:[&[data-label]]:before:mr-2 max-sm:before:text-sm max-sm:before:text-muted max-sm:before:content-[attr(data-label)]",
} as const;

/** A date and time for people, in this computer's time zone, with the zone named. */
export function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} ${zone(d)}`.trim();
}
