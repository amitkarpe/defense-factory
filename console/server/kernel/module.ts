// What a server module is (docs/foundation/M1.md, section 2).
// Add a feature: one folder under modules/ with a module of this shape, and one line in modules/index.ts.
// A module reads through its routes and changes only through the commands it declares.
import type { Bridge } from './bridge.ts';
import type { Context } from 'hono';
import type { Actor, Policy } from './auth.ts';
import type { Reader, Tx } from './db.ts';
import type { RequestView } from './journal.ts';
import type { Mode } from './mode.ts';

/** What the kernel hands a handler: who acts, and a read-only door to the database. */
/** `bridge`: LIVE only, the one seam to the old bridge, for the person of this request (M3). */
export type Env = { Variables: { actor: Actor; read: Reader; bridge?: Bridge } };
export type Handler = (c: Context<Env>) => Response | Promise<Response>;

/** One row of the server's own route table. `action` is null only for the kernel's own open routes. */
export interface RouteRow {
  method: 'GET' | 'POST';
  path: string;
  action: string | null;
  module: string;
  /** True for a route of a command. A route that is false never changes the database. */
  changes: boolean;
}

/**
 * The only way for a module to add a route. Every route names its action, and the kernel puts the role check
 * in front of the handler. A handler never reads a header to learn who acts: it reads c.var.actor.
 */
export interface Kit {
  /** The mode of this server, fixed at start. A module picks its source by it, once, and never per request. */
  mode: Mode;
  /** A read. */
  get(path: string, action: string, handler: Handler): void;
  /** A read that needs a body (a long selection, an export). It is a POST, and it changes nothing. */
  query(path: string, action: string, handler: Handler, maxBody?: number): void;
  /** The journal's requests of one of this module's actions, newest first (M3: the second look on a page). */
  requests(read: Reader, action: string): RequestView[];
}

interface CommandBase<I> {
  /** The action of the person who asks, for example "views.save". Its last part names the route. */
  action: string;
  /** The modes it may run in. In M1 every command is MOCK only. */
  modes: readonly Mode[];
  /** Checks the body's `input`. It throws a Refusal (400) for a wrong one, and returns only what the command uses. */
  input(raw: unknown): I;
  /** What it changes, for the journal and the audit line: "view:7". */
  target(input: I): string;
  /** The revision of the target now. When given, the request must name the revision that the person saw. */
  revision?(read: Reader, input: I): number;
}
/** A change inside this database. It runs in the kernel's transaction, with its journal line and its audit line. */
export interface ChangeCommand<I = unknown> extends CommandBase<I> {
  kind: 'change';
  change(tx: Tx, input: I, actor: Actor): unknown;
}
/** A change that leaves this Mac: a provider operation with a fixed name, after an approval. */
export interface OperationCommand<I = unknown> extends CommandBase<I> {
  kind: 'operation';
  /** The action of the person who approves, for example "demo.decide". */
  approve: string;
  /** The fixed name of the provider operation. In LIVE it must be on the contract's closed bridge list (M5). */
  operation: string;
  /** A check that only reads (M5, decision 2): the person who asks runs it at once, with no second look.
   * Allowed only when the bridge list marks the operation `readOnly`. */
  readOnly?: true;
  /** Records the provider's result in this database, in the same transaction as the end state. */
  applied?(tx: Tx, input: I, result: unknown): void;
  /** What the person who approves adds at the approval, checked (M5: a manager's own reason to restart outside the
   * window). It goes to the provider only, never into the stored request. A command without it takes nothing. */
  decision?(raw: unknown): Record<string, unknown>;
  /** A person who may not decide this request, refused before any change is stored (a throw of a Refusal). The
   * second look beside "you asked for it": a refusal after the first move would make the request final. */
  mayDecide?(tx: Tx, input: I, actor: Actor): void;
}
export type Command = ChangeCommand | OperationCommand;

/** Who runs the provider: in LIVE, the bridge with the session of the person who decided (M5). */
export interface ProviderRun {
  bridge?: Bridge;
  /** The name of the person who decided. MOCK keeps the bridge's rules with it (a critical fix's second manager). */
  who?: string;
  /** What that person added at the approval (`OperationCommand.decision`), checked. */
  decision?: Record<string, unknown>;
}
/** The part that does a change outside this Mac. MOCK: a mock one. LIVE: only the kernel's own, which posts the
 * contract's closed list of bridge routes (M5); a LIVE server is never given one. */
export type Provider = Record<
  string,
  { apply(input: unknown, run: ProviderRun): Promise<unknown>; check?(input: unknown): Promise<unknown> }
>;

export interface ServerModule {
  /** Lower-case letters. Its routes live under /v1/<id>/ and its actions start with "<id>." */
  id: string;
  /** Its rows of the policy table, from its own actions.ts. */
  actions?: Policy;
  routes?: (kit: Kit) => void;
  /** SQL steps for its own tables, named "<id>_...". The list is only ever added to. */
  migrations?: readonly string[];
  /** The only way for a module to change something. */
  commands?: readonly Command[];
  /**
   * LIVE only (M3 slice 3): the kernel asks this every few seconds. The module takes what is new in a source it
   * follows into its own tables, in one transaction of `commit`. It throws when the source cannot be read.
   */
  follow?: (commit: <T>(change: (tx: Tx) => T) => T) => void;
}
