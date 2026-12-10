// What a page module is (docs/foundation/M1.md, section 2).
// Add a feature: one folder under modules/ with a module of this shape, and one line in modules/index.ts.
// A module is data and small functions. It imports its icons and parts from kernel/ui only, and it writes no
// colour, no font size and no pixel spacing of its own (rule 4): the kernel draws.
import type { ComponentType, ReactNode } from 'react';
import type { SavedGridState } from '../../../contract/views.ts';
import type { Order } from './grid/query.ts';
import type { Icon, Tone } from './ui/index.ts';

/** How wide a column is. The sizes behind the names are in theme/tokens.css. `fill` takes what is left. */
export type Width = 'narrow' | 'medium' | 'wide' | 'fill';

export interface Column<T> {
  id: string;
  title: string;
  width: Width;
  /** The text of the cell. */
  value(row: T): string;
  /** `time`: the value is a time of the server. `code`: an id or a name of a thing. `badge`: a short state. */
  kind?: 'text' | 'time' | 'code' | 'badge';
  /** For a badge: its tone. Red means a real problem only. */
  tone?(row: T): Tone;
  /** The server's name of the sort for this column. Without it the column cannot be sorted. */
  sort?: string;
  /** The order of the first click on the title. A time starts with the newest. */
  first?: Order;
  /** A click on this cell opens the detail. */
  opens?: boolean;
}

/** A filter of the list. Its values and their counts come from the server (`<source>/facets`). */
export interface Filter {
  /** The server's name of the filter. */
  id: string;
  title: string;
}

/** "These lines", as the server's `select` reads it. */
export type SelectionBody =
  { ids: string[] } | { all: true; query: Record<string, string>; except: string[]; rev: string };

/** What the kernel hands an action. */
export interface ActionKit {
  /** A read with a body, or a command. Every command gets its own idempotency key. */
  post<A>(path: string, body: unknown): Promise<A>;
  /** A read, for an action that needs a row's whole record (M5: Approvals reads one request). */
  get<A>(path: string): Promise<A>;
  /** Gives the person a JSON file to save. */
  save(name: string, data: unknown): void;
  /** Aborted when the page that runs the action goes away: work that follows a run stops then (PR #270). */
  signal?: AbortSignal;
}

/** Optional list tools receive capabilities and data, not a session, router, kit or role. */
export interface ListToolsKit extends ActionKit {
  source: string;
  mode: string;
  state: SavedGridState;
  /** `opens`: the column that opens the detail. It cannot be hidden. */
  columns: readonly { id: string; title: string; opens: boolean }[];
  get<A>(path: string): Promise<A>;
  /**
   * The rows already on screen, when the first page is loaded. Empty while that page is still loading.
   * A tool that shows a fact about the list reads these, so it changes when the list changes.
   */
  rows: readonly unknown[];
  may(action: string): boolean;
  apply(state: SavedGridState): void;
}

/** A button of the selection bar. */
export interface SelectionAction<T = unknown> {
  id: string;
  title: string;
  icon: Icon;
  /** The action of the policy table, for example "audit.export". The button shows only for a role that has it. */
  action: string;
  /** A hover tip: one plain sentence that says when to use the button. */
  tip?: string;
  /**
   * Show the button only for one selected line, for example only a fix with a roll-back on offer. The button is off
   * while that line is not loaded. Without this, the action shows for every selection.
   */
  shown?(row: T): boolean;
  /** Does it, and returns the words of the note: "Exported 3 lines." A refusal of the server is thrown on.
   * `answer`: what the person wrote in the `ask` drawer. `whole`: the number written next to the button. */
  run(selection: SelectionBody, kit: ActionKit, answer?: string, whole?: number): Promise<string>;
  /** One line of text to write before it runs (M5: a manager's own reason). The button opens a drawer for it. */
  ask?: {
    label: string;
    about: string;
    /** Said under the field while it is empty: why the action stays off (Goal 42, slice 4.4). */
    note?: string;
  };
  /** A whole number written next to the button before it runs (row 42: the limit of a promotion). */
  whole?: {
    label: string;
    min: number;
    max: number;
    /** The number the field shows first. */
    start: number;
    /** Why the written text is refused; empty when it may be sent. */
    problem(text: string): string;
  };
  /** One row at a time: the button is off for another count, so a request is never half done. */
  one?: boolean;
  /** MOCK only: the button is not there in LIVE, where the server refuses it. */
  mockOnly?: boolean;
}

/** Where a page sits in the menu: the main pages first, then the Operations pages (M4), then the modules. */
export type Group = 'main' | 'operations' | 'modules';

/** What the kernel hands a view page: reads only. */
export interface ViewKit {
  get<A>(path: string): Promise<A>;
  mode: string;
  /** The page's own query, for a page that names one thing (the reply of one notice). */
  query: URLSearchParams;
  /** A command (M5). Each gets its own idempotency key. The server checks the person again. */
  post<A>(path: string, body: unknown): Promise<A>;
  /** Whether this person's role may do the action, to show or hide its button. */
  may(action: string): boolean;
  /** Sample data only: one person who may ask, a different one who may decide, who is picked now (null: nobody),
   * and how to pick one. */
  sample?: {
    asks: string;
    approves: string;
    person: string | null;
    pick(name: string): void;
  };
}

/** A page that is not a list, such as the Overview. It draws with the parts of kernel/ui only. */
export interface ViewPage {
  kind: 'view';
  path: string;
  title: string;
  icon: Icon;
  group?: Group;
  /** True: a page the frame opens (the profile, from the header), not one in the menu or the palette. */
  hidden?: boolean;
  View: ComponentType<{ kit: ViewKit }>;
}

/** One list page: a grid on a list of the server, with a detail drawer. */
export interface ListPage<T> {
  kind: 'list';
  /** Default: "modules". */
  group?: Group;
  Tools?: ComponentType<{ kit: ListToolsKit }>;
  /** The page's address, for example "/audit". */
  path: string;
  title: string;
  icon: Icon;
  /** The server's list, for example "/v1/audit/entries". */
  source: string;
  /** The one and the many of a row: ["line", "lines"]. */
  noun: readonly [string, string];
  id(row: T): string;
  /** The columns as one list. */
  columns: readonly Column<T>[];
  defaultSort: { sort: string; order: Order };
  /** The filters as one list. */
  filters: readonly Filter[];
  /** The words in the empty search field. Without it the list has no search. */
  search?: string;
  /** The read-only detail of one row. */
  detail(
    row: T,
    viewer: { mode: string; may(action: string): boolean },
  ): {
    title: string;
    about?: string;
    /** Facts of the row. Absent when the reading below says every one of them already (Issue #506, item 4). */
    fields?: readonly { label: string; value: string; code?: boolean }[];
    /** A short reading of this row (What, Why, Next step), from its own fields. Shown only while the row is open. */
    panel?: readonly { label: string; lines: readonly string[] }[];
    /** Offers "Print or save as PDF", and prints only this detail, always light. */
    print?: boolean;
  };
  /** More under the detail of the open row, with the same capabilities as the list tools. */
  Extra?(props: { row: T; kit: ListToolsKit }): ReactNode;
  /** The buttons of the selection bar. */
  actions: readonly SelectionAction<T>[];
  /** What to say when the list has no row at all. */
  empty: { title: string; text: string };
}

export interface PageModule {
  /** The same id as the server module. */
  id: string;
  /** Its pages. Each one is an entry of the menu. */
  pages: readonly (ListPage<never> | ViewPage)[];
}
