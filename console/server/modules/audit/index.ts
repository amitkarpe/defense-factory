// The Audit module (docs/foundation/M1.md, section 5.1): the log of every drop and every decision, as a list.
// It reads, and it has no command (a memory import is a fixed change of the Operations module, M5 slice 6). The old Audit tab and the bridge's route stay as they are.
// The fold, the search, the names on a line and the export are the old page's own functions, from app/src/core.
import type { ImageMade, ImageProof, ServerImage } from '../../../../app/src/core/images.ts';
import type { ContainerProof, PackageRow } from '../../../../app/src/core/containers.ts';
import type { FunctionProof, LibRow, RuntimeRow } from '../../../../app/src/core/functions.ts';
import type { TidyProof } from '../../../../app/src/core/costs.ts';
import type { LedgerEntry, Proof } from '../../../../app/src/core/ledger.ts';
import type { PatchProof, PatchState } from '../../../../app/src/core/patching.ts';
import { FIX, type RuleProof, type RuleRow } from '../../../../app/src/core/rules.ts';
import { decidedIn } from '../../../../app/src/core/decided.ts';
import { makeExport, namesOn, searchLog } from '../../../../app/src/core/transfer.ts';
import { listRoutes, selected, type ListDef } from '../../kernel/list.ts';
import { HIDDEN_ERROR, READER, Refusal, type Actor } from '../../kernel/auth.ts';
import type { ServerModule } from '../../kernel/module.ts';
import { AUDIT_ACTIONS } from './actions.ts';
import { followLog, LEDGER_REV_SQL, LEDGER_SQL } from './ledger.ts';
import { mockExport, mockSource } from './mock.ts';
import { fileSource, logFile, storedSource, type Source } from './source.ts';

/** A note that is not an error (the scanner's words, the AI agent's summary), hidden from a signed-out reader. */
export const HIDDEN_NOTE = 'Sign in to read this note.';

/** A CVE number as an advisory writes it: CVE-2026-1234 or longer. Anything else is not a number to show. */
const CVE = /^CVE-\d{4}-\d{4,}$/;
/** A file as a person names it: no folder, no space, short. A path is not a file name. */
const FILE_NAME = /^[\w-][\w.-]{0,119}$/;
const isCve = (v: unknown): v is string => typeof v === 'string' && CVE.test(v);
const isFileName = (v: unknown): v is string =>
  typeof v === 'string' && FILE_NAME.test(v) && !v.includes('..');
/**
 * A server or a package as the log writes it: no folder, no path. A package may keep one scope or group
 * ("@scope/name"), never a second folder; ".." is not a name.
 */
const NAME = /^[\p{L}\p{N}@][\p{L}\p{N} ._+@:()-]{0,99}(\/[\p{L}\p{N}._+-]{1,99})?$/u;
const isName = (v: unknown): v is string => typeof v === 'string' && NAME.test(v);
/** A version as a package manager writes it: "3.4.1", "1:3.4.1-2.amzn2023". No folder, no path. */
const VERSION = /^[A-Za-z0-9][A-Za-z0-9.+:~_-]{0,59}$/;
const isVersion = (v: unknown): v is string => typeof v === 'string' && VERSION.test(v);
/**
 * A person, or the tool that did the work, as the proof writes it: "Asha Rao (Ops engineer)",
 * "AWS Systems Manager, fixed command ...". No folder, no path.
 */
const PERSON = /^[\p{L}\p{N}][\p{L}\p{N} .,'()_+@:;#-]{0,299}$/u;
const isPerson = (v: unknown): v is string => typeof v === 'string' && PERSON.test(v);
/** A time as the log writes it: the date and the time, as ISO 8601 writes them. No folder, no path. */
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const isTime = (v: unknown): v is string =>
  typeof v === 'string' && TIME.test(v) && !Number.isNaN(Date.parse(v));
/** A plan's digest: a SHA-256, in lower-case hex, as the plan writes it. */
const DIGEST = /^[0-9a-f]{64}$/;
const isDigest = (v: unknown): v is string => typeof v === 'string' && DIGEST.test(v);
/** The words a proof may hold for the state of a check, of a roll-back, and for a mode. Anything else is not shown. */
const TARGET_STATUS: ReadonlySet<string> = new Set([
  'waiting',
  'applying',
  'checking',
  'fixed',
  'not-fixed',
  'needs-person',
  'not-started',
  'rolled-back',
]);
const UNDO_STATE: ReadonlySet<string> = new Set(['offered', 'running', 'done', 'failed', 'unknown']);
const SCANNER_STATE: ReadonlySet<string> = new Set(['waiting', 'agrees', 'disagrees', 'not-checked']);
/** The words a patch proof may hold for what became of one server's install. Anything else is not shown. */
const PATCH_STATUS: ReadonlySet<string> = new Set([
  'waiting',
  'installing',
  'installed',
  'failed',
  'unknown',
  'not-started',
]);
/** The words an image proof may hold for what became of one server. Anything else is not shown. */
const REPLACE_STATUS: ReadonlySet<string> = new Set([
  'waiting',
  'replacing',
  'checking',
  'replaced',
  'failed',
  'unknown',
  'not-started',
]);
/** A rule id as Prowler writes it: lower-case letters, digits and underscores. Anything else is not shown. */
const RULE_ID = /^[a-z0-9_]{1,120}$/;
const isRuleId = (v: unknown): v is string => typeof v === 'string' && RULE_ID.test(v);
/** The words of a rule finding: the check before a fix is always FAIL, and after it is one of these. Anything else is not shown. */
const RULE_BEFORE: ReadonlySet<string> = new Set(['FAIL']);
const RULE_AFTER: ReadonlySet<string> = new Set(['PASS', 'FAIL', 'gone', 'manual']);
/** A severity as the findings file writes it. Anything else is not shown. */
const RULE_SEVERITY: ReadonlySet<string> = new Set(['critical', 'high', 'medium', 'low', 'info']);
/** The words a rule fix's result may hold for what became of one fix. Anything else is not shown. */
const RULE_FIX_STATUS: ReadonlySet<string> = new Set([
  'waiting',
  'fixing',
  'fixed',
  'failed',
  'unknown',
  'not-started',
]);
/** The fixes the bridge can run, as a rule fix's proof names them. Anything else is not shown. */
const RULE_FIX_IDS: ReadonlySet<string> = new Set(Object.keys(FIX));
/** The words a tidy-up proof may hold for a leftover's kind. Anything else is not shown. */
const TIDY_KIND: ReadonlySet<string> = new Set([
  'disk',
  'snapshot',
  'stopped-server',
  'address',
  'old-image',
]);
/** The words a tidy-up proof may hold for what became of one leftover. Anything else is not shown. */
const TIDY_STATUS: ReadonlySet<string> = new Set([
  'waiting',
  'deleting',
  'deleted',
  'failed',
  'unknown',
  'not-started',
]);
/** The words a container rebuild's proof may hold for what became of one image. Anything else is not shown. */
const REBUILD_STATUS: ReadonlySet<string> = new Set([
  'waiting',
  'building',
  'rebuilt',
  'failed',
  'unknown',
  'not-started',
]);
/** The words a library row may hold for its state. Anything else is not shown. */
const PACKAGE_STATE: ReadonlySet<string> = new Set([
  'fixed',
  'gone',
  'one-source',
  'not-fixed',
  'unread',
  'unclear',
]);
/** The words a function fix's result may hold for what became of one function. Anything else is not shown. */
const FIX_STATUS: ReadonlySet<string> = new Set([
  'waiting',
  'working',
  'done',
  'failed',
  'unknown',
  'not-started',
]);
/** The words a function's runtime row may hold for its state. Anything else is not shown. */
const RUNTIME_STATE: ReadonlySet<string> = new Set(['fixed', 'not-fixed', 'unread']);
const isOneOf = (words: ReadonlySet<string>, v: unknown): v is string =>
  typeof v === 'string' && words.has(v);

/**
 * The proof that a signed-out reader sees (G41 M2.1, as #277): built from a short list of safe fields (counts, states,
 * server and package names, CVE numbers, times, the approvers' names), never by masking a copy. A value that an
 * import may hold in one of those fields is checked too, not copied: a file name stays a file name, a CVE number stays
 * a CVE number, an approval stays one of the two states, and a transaction stays a number (#286); a status, a state
 * and a mode stay a known word, a time stays a date, a server, a package, a version and a person stay a name, and the
 * digest stays hex (#299). A result or a roll-back whose own values are not safe is not shown. Every text that can
 * hold a value of this Mac (a failed note, the scanner's note, the AI agent's summary, why a fix was critical, what
 * was left out, the batches) is gone or says HIDDEN_ERROR or HIDDEN_NOTE. A field added to Proof later stays hidden.
 */
function readerProof(p: Proof): Proof {
  // A row is one server's fix: without a safe name, a version and a known status there is no row to show.
  const results = p.results.filter(
    (r) => isName(r.server) && isName(r.pkg) && isVersion(r.fixedVersion) && isOneOf(TARGET_STATUS, r.status),
  );
  const undo = (p.undo ?? []).filter(
    (u) => isName(u.server) && isName(u.pkg) && isOneOf(UNDO_STATE, u.state),
  );
  return {
    plan: {
      createdAt: isTime(p.plan.createdAt) ? p.plan.createdAt : '',
      files: p.plan.files.filter(isFileName),
      targets: [],
      digest: isDigest(p.plan.digest) ? p.plan.digest : '',
    },
    results: results.map((r) => ({
      server: r.server,
      pkg: r.pkg,
      fixedVersion: r.fixedVersion,
      ...(r.cves ? { cves: r.cves.filter(isCve) } : {}),
      status: r.status,
      checks: r.checks,
      note: r.status === 'fixed' ? '' : HIDDEN_ERROR,
    })),
    finishedAt: isTime(p.finishedAt) ? p.finishedAt : '',
    openItems: p.openItems.map(() => HIDDEN_ERROR),
    ...(p.mode === 'MOCK' || p.mode === 'LAB' ? { mode: p.mode } : {}),
    ...(p.approval === 'HUMAN' || p.approval === 'TEST' ? { approval: p.approval } : {}),
    ...(isPerson(p.approver) ? { approver: p.approver } : {}),
    ...(isPerson(p.secondApprover) ? { secondApprover: p.secondApprover } : {}),
    ...(isPerson(p.doer) ? { doer: p.doer } : {}),
    ...(isPerson(p.reviewer) ? { reviewer: p.reviewer } : {}),
    // The clock of a critical notice is the two times together: without a safe pair there is no clock to show.
    ...(p.critical && isTime(p.critical.receivedAt) && isTime(p.finishedAt)
      ? { critical: { why: [], receivedAt: p.critical.receivedAt } }
      : {}),
    // Goal W (#612): a signed-out reader gets the state and which server and package went back, never the facts or who checked.
    ...(p.still && Array.isArray(p.still.rows) && isTime(p.still.at)
      ? {
          still: {
            at: p.still.at,
            by: '',
            state: p.still.state,
            rows: p.still.rows
              .filter((r) => isName(r.server) && isName(r.pkg))
              .map((r) => ({ server: r.server, pkg: r.pkg, cves: [], state: r.state, fact: '' })),
          },
        }
      : {}),
    ...(p.scanner && isOneOf(SCANNER_STATE, p.scanner.state) && isTime(p.scanner.at)
      ? { scanner: { state: p.scanner.state, at: p.scanner.at, note: HIDDEN_NOTE } }
      : {}),
    ...(p.summary ? { summary: HIDDEN_NOTE } : {}),
    ...(p.undo
      ? {
          undo: undo.map((u) => ({
            server: u.server,
            pkg: u.pkg,
            transaction:
              typeof u.transaction === 'number' && Number.isFinite(u.transaction) ? u.transaction : 0,
            state: u.state,
            packages: [],
            note: HIDDEN_ERROR,
          })),
        }
      : {}),
  };
}

/**
 * The per-kind proofs of a line (G42 M3): each one holds notes, names and text of this Mac. A kind reaches a signed-out
 * reader only through its own safe projection, as `readerProof` does for a fix. Every kind has one now: a patch install
 * (3.1), a rule fix (3.2), an image proof and a made image (3.3), a tidy-up (3.4), a container rebuild (3.5) and a
 * function fix (3.6). A new kind stays in this list until its slice draws it.
 */
// Goal Y (#619): a shield's proof holds server names, a rule's address range and its group name: a signed-out reader gets the line's words only.
const READER_HIDDEN_PROOFS = ['shield'] as const;

/** A count in a patch proof: a whole number that is not negative, or 0. Anything else is not shown. */
const patchCount = (n: unknown): number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;

/** A patch state as a signed-out reader sees it: a safe name, a known operation, a time and counts. */
function readerPatchState(s: PatchState): PatchState {
  return {
    server: s.server,
    ...(s.operation === 'Scan' || s.operation === 'Install' ? { operation: s.operation } : {}),
    ...(isTime(s.at) ? { at: s.at } : {}),
    missing: patchCount(s.missing),
    security: patchCount(s.security),
    installed: patchCount(s.installed),
    restartPending: patchCount(s.restartPending),
    failed: patchCount(s.failed),
  };
}

/**
 * The patch proof that a signed-out reader sees (G42 M3 slice 3.1, as `readerProof` does for a fix): built from a
 * short list of safe fields (server names, counts, states and times, and the approver's name), never by masking a copy.
 * A state or a result whose own values are not safe is not shown, and every note says HIDDEN_NOTE. The drawer draws no
 * doer and no reviewer for an install, so a reader gets neither. A field added to PatchProof later stays hidden.
 */
function readerPatch(p: PatchProof): PatchProof {
  return {
    // A state without a safe name has no row to show.
    before: p.before.filter((s) => isName(s.server)).map(readerPatchState),
    after: p.after.filter((s) => isName(s.server)).map(readerPatchState),
    // A result without a safe name, or with a status that is not a known word, is not shown.
    results: p.results
      .filter((r) => isName(r.server) && isOneOf(PATCH_STATUS, r.status))
      .map((r) => ({ server: r.server, status: r.status, note: HIDDEN_NOTE })),
    restart: p.restart === true,
    patches: patchCount(p.patches),
    startedAt: isTime(p.startedAt) ? p.startedAt : '',
    finishedAt: isTime(p.finishedAt) ? p.finishedAt : '',
    ...(isPerson(p.approver) ? { approver: p.approver } : {}),
    ...(p.approval === 'HUMAN' || p.approval === 'TEST' ? { approval: p.approval } : {}),
  } as PatchProof;
}

/**
 * The rule fix's proof that a signed-out reader sees (G42 M3 slice 3.2, as `readerProof` does for a fix): built from a
 * short list of safe fields (rule ids, the words of a check, counts, times and the approver's name), never by masking a
 * copy. A row or a result whose own values are not safe is not shown, and every note, title and resource name says
 * HIDDEN_NOTE. The drawer draws no doer and no reviewer for a rule fix, so a reader gets neither. A field added to
 * RuleProof later stays hidden.
 */
function readerRules(p: RuleProof): RuleProof {
  const row = (r: RuleRow): RuleRow => ({
    rule: r.rule,
    title: HIDDEN_NOTE,
    severity: isOneOf(RULE_SEVERITY, r.severity) ? r.severity : 'info',
    resource: HIDDEN_NOTE,
    before: 'FAIL',
    after: r.after,
    picked: r.picked === true,
  });
  return {
    // A result without a known fix, a safe resource name and a known status is not shown.
    results: p.results
      .filter((r) => isOneOf(RULE_FIX_IDS, r.fix) && isName(r.resource) && isOneOf(RULE_FIX_STATUS, r.status))
      .map((r) => ({ fix: r.fix, resource: r.resource, status: r.status, note: HIDDEN_NOTE })),
    // A row without a rule id, and a known word before and after, is not shown.
    rows: p.rows
      .filter((r) => isRuleId(r.rule) && isOneOf(RULE_BEFORE, r.before) && isOneOf(RULE_AFTER, r.after))
      .map(row),
    startedAt: isTime(p.startedAt) ? p.startedAt : '',
    finishedAt: isTime(p.finishedAt) ? p.finishedAt : '',
    ...(isPerson(p.approver) ? { approver: p.approver } : {}),
    ...(p.approval === 'HUMAN' || p.approval === 'TEST' ? { approval: p.approval } : {}),
  } as RuleProof;
}

/** A count in a tidy proof: a whole number that is not negative, or 0. Anything else is not shown. */
const tidyCount = (n: unknown): number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;

/** Money in a tidy proof: a number that is not negative, or 0. Cents stay cents. Anything else is not shown. */
const tidyMoney = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);

/**
 * The tidy-up's proof that a signed-out reader sees (G42 M3 slice 3.4, as `readerProof` does for a fix): built from a
 * short list of safe fields (a kind's word, a status, the money as a number, counts, times and the approver's name),
 * never by masking a copy. A row whose own values are not safe is not shown, and every resource name and note says
 * HIDDEN_NOTE. The drawer draws no doer and no reviewer for a tidy-up, so a reader gets neither. A field added to
 * TidyProof later stays hidden.
 */
function readerTidy(p: TidyProof): TidyProof {
  return {
    // A result without a known kind and a known status has no row to show.
    results: p.results
      .filter((r) => isOneOf(TIDY_KIND, r.kind) && isOneOf(TIDY_STATUS, r.status))
      .map((r) => ({
        kind: r.kind,
        name: HIDDEN_NOTE,
        monthly: tidyMoney(r.monthly),
        status: r.status,
        note: HIDDEN_NOTE,
      })),
    left: tidyCount(p.left),
    startedAt: isTime(p.startedAt) ? p.startedAt : '',
    finishedAt: isTime(p.finishedAt) ? p.finishedAt : '',
    ...(isPerson(p.approver) ? { approver: p.approver } : {}),
    ...(p.approval === 'HUMAN' || p.approval === 'TEST' ? { approval: p.approval } : {}),
    doer: '',
    reviewer: '',
  } as TidyProof;
}

/** A version that a library row may hold, or an empty string: the log names no version in that column. */
const isVersionOrNone = (v: unknown): v is string => v === '' || isVersion(v);

/** A count in a container proof: a whole number that is not negative, or 0. Anything else is not shown. */
const containerCount = (n: unknown): number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;

/**
 * The container rebuild's proof that a signed-out reader sees (G42 M3 slice 3.5, as `readerProof` does for a fix): built
 * from a short list of safe fields (image tags and new tags as names, library names and versions, a state's word,
 * counts, times and the approver's name), never by masking a copy. A result or an image whose own tags are not safe is
 * not shown, a library row whose own values are not safe is not shown, and the feed and every note say HIDDEN_NOTE. The
 * drawer draws no doer and no reviewer for a rebuild, so a reader gets neither. A field added to ContainerProof later
 * stays hidden.
 */
function readerContainers(p: ContainerProof): ContainerProof {
  const row = (r: PackageRow): PackageRow => ({
    name: r.name,
    was: r.was,
    now: r.now,
    trivy: r.trivy,
    alas: r.alas,
    state: r.state,
  });
  return {
    // A result without safe tags, or with a status that is not a known word, is not shown.
    results: p.results
      .filter((r) => isName(r.tag) && isName(r.newTag) && isOneOf(REBUILD_STATUS, r.status))
      .map((r) => ({ tag: r.tag, newTag: r.newTag, status: r.status, note: HIDDEN_NOTE })),
    // An image without safe tags is not shown; its deltas stay counts and its booleans stay booleans.
    images: p.images
      .filter((i) => isName(i.tag) && isName(i.newTag))
      .map((i) => ({
        tag: i.tag,
        newTag: i.newTag,
        base: '',
        oldDigest: '',
        newDigest: '',
        before: containerCount(i.before),
        after: containerCount(i.after),
        scanned: i.scanned === true,
        baseNow: '',
        baseOk: i.baseOk === true,
        // A library row whose name, versions or state are not of the known shapes is not shown.
        rows: i.rows
          .filter(
            (r) =>
              isName(r.name) &&
              isVersionOrNone(r.was) &&
              isVersionOrNone(r.now) &&
              isVersionOrNone(r.trivy) &&
              isVersionOrNone(r.alas) &&
              isOneOf(PACKAGE_STATE, r.state),
          )
          .map(row),
        feed: HIDDEN_NOTE,
      })),
    startedAt: isTime(p.startedAt) ? p.startedAt : '',
    finishedAt: isTime(p.finishedAt) ? p.finishedAt : '',
    ...(isPerson(p.approver) ? { approver: p.approver } : {}),
    ...(p.approval === 'HUMAN' || p.approval === 'TEST' ? { approval: p.approval } : {}),
    doer: '',
    reviewer: '',
  } as ContainerProof;
}

/**
 * A count in a function fix's proof: a whole number that is not negative, or 0. Anything else is not shown.
 */
const functionCount = (n: unknown): number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;

/** A runtime row as a signed-out reader sees it: four runtime names and a state, or nothing when a value is not safe. */
function readerRuntime(r: RuntimeRow): RuntimeRow | undefined {
  if (
    !isVersionOrNone(r.was) ||
    !isVersionOrNone(r.now) ||
    !isVersionOrNone(r.inside) ||
    !isVersionOrNone(r.to) ||
    !isOneOf(RUNTIME_STATE, r.state)
  )
    return undefined;
  return { was: r.was, now: r.now, inside: r.inside, to: r.to, state: r.state };
}

/**
 * The function fix's proof that a signed-out reader sees (G42 M3 slice 3.6, as `readerProof` does for a fix): built from
 * a short list of safe fields (function names, runtimes, library names and versions, a state's word, counts, times and
 * the approver's name), never by masking a copy. A result or a function whose own values are not safe is not shown, a
 * runtime row or a library row whose own values are not safe is not shown, and the feed and every note say HIDDEN_NOTE.
 * The drawer draws no doer and no reviewer for a function fix, so a reader gets neither. A field added to FunctionProof
 * later stays hidden.
 */
function readerFunctions(p: FunctionProof): FunctionProof {
  const row = (r: LibRow): LibRow => ({
    name: r.name,
    was: r.was,
    now: r.now,
    inside: r.inside,
    trivy: r.trivy,
    osv: r.osv,
    ids: [],
    state: r.state,
  });
  return {
    // A result without a safe function name, or with a status that is not a known word, is not shown.
    results: p.results
      .filter((r) => isName(r.name) && isOneOf(FIX_STATUS, r.status))
      .map((r) => ({ name: r.name, status: r.status, note: HIDDEN_NOTE })),
    // A function without a safe name has no row to show; its code hashes, feed and every unsafe value are hidden.
    functions: p.functions
      .filter((f) => isName(f.name))
      .map((f) => {
        const runtime = f.runtime ? readerRuntime(f.runtime) : undefined;
        return {
          name: f.name,
          oldSha: '',
          newSha: '',
          scanned: f.scanned === true,
          invoked: f.invoked === true,
          osvOk: f.osvOk === true,
          ...(runtime ? { runtime } : {}),
          // A library row whose name, versions or state are not of the known shapes is not shown.
          libs: f.libs
            .filter(
              (r) =>
                isName(r.name) &&
                isVersionOrNone(r.was) &&
                isVersionOrNone(r.now) &&
                isVersionOrNone(r.inside) &&
                isVersionOrNone(r.trivy) &&
                isVersionOrNone(r.osv) &&
                isOneOf(PACKAGE_STATE, r.state),
            )
            .map(row),
          left: functionCount(f.left),
          feed: HIDDEN_NOTE,
        };
      }),
    startedAt: isTime(p.startedAt) ? p.startedAt : '',
    finishedAt: isTime(p.finishedAt) ? p.finishedAt : '',
    ...(isPerson(p.approver) ? { approver: p.approver } : {}),
    ...(p.approval === 'HUMAN' || p.approval === 'TEST' ? { approval: p.approval } : {}),
    doer: '',
    reviewer: '',
  } as FunctionProof;
}

/**
 * The image proof that a signed-out reader sees (G42 M3 slice 3.3, as `readerProof` does for a fix): built from a short
 * list of safe fields (the kind's own words, image names, states, counts, times and the approver's name), never by
 * masking a copy. A result, a state or an image whose own values are not safe is not shown, and every note says
 * HIDDEN_NOTE. A proof whose kind is neither a replace nor a roll-back is not shown at all. The drawer draws no doer
 * and no reviewer for an image proof, so a reader gets neither. A field added to ImageProof later stays hidden.
 */
function readerImage(p: ImageProof): ImageProof | undefined {
  if (p.kind !== 'replace' && p.kind !== 'roll-back') return undefined;
  const serverImage = (s: ServerImage): ServerImage => ({
    server: s.server,
    image: s.image,
    // A patch state whose own server is not a safe name is not shown.
    ...(s.patch && isName(s.patch.server) ? { patch: readerPatchState(s.patch) } : {}),
  });
  return {
    kind: p.kind,
    // An image that is not a name is not shown.
    image: isName(p.image) ? p.image : '',
    // A result whose own values are not safe is not shown.
    results: p.results
      .filter((r) => isName(r.server) && isName(r.from) && isName(r.to) && isOneOf(REPLACE_STATUS, r.status))
      .map((r) => ({ server: r.server, from: r.from, to: r.to, status: r.status, note: HIDDEN_NOTE })),
    // A state without a safe server name or image name has no row to show.
    before: p.before.filter((s) => isName(s.server) && isName(s.image)).map(serverImage),
    after: p.after.filter((s) => isName(s.server) && isName(s.image)).map(serverImage),
    startedAt: isTime(p.startedAt) ? p.startedAt : '',
    finishedAt: isTime(p.finishedAt) ? p.finishedAt : '',
    ...(isPerson(p.approver) ? { approver: p.approver } : {}),
    ...(p.approval === 'HUMAN' || p.approval === 'TEST' ? { approval: p.approval } : {}),
    doer: '',
    reviewer: '',
  } as ImageProof;
}

/**
 * The made image that a signed-out reader sees (G42 M3 slice 3.3): the image name, two booleans and the time. An image
 * that is not a name is not shown; the rest is proof by itself.
 */
function readerMade(m: ImageMade): ImageMade {
  return {
    image: isName(m.image) ? m.image : '',
    ok: m.ok === true,
    online: m.online === true,
    finishedAt: isTime(m.finishedAt) ? m.finishedAt : '',
  };
}

/** A line as this person may see it: a signed-out reader gets the reader's proofs and no other per-kind proof; anybody else the line as it is. */
export function forViewer(entry: LedgerEntry, actor: Actor): LedgerEntry {
  if (actor.role !== READER.role) return entry;
  const safe: LedgerEntry = { ...entry };
  for (const kind of READER_HIDDEN_PROOFS) delete safe[kind];
  // An image proof, a made image, a tidy-up, a container rebuild and a function fix are drawn from safe fields only
  // (Goal 42, M3 slices 3.3 to 3.6): the line's own copy is gone until its projection below puts the safe fields back.
  delete safe.image;
  delete safe.made;
  delete safe.tidy;
  delete safe.containers;
  delete safe.functions;
  // Goal Q (#594): a signed-out reader gets which CVE numbers and packages a saved note is about, never its words.
  if (entry.note)
    safe.note = {
      label: '',
      pkgs: (entry.note.pkgs ?? []).filter(isName),
      cves: (entry.note.cves ?? []).filter(isCve),
      parts: [],
      trace: '',
    };
  // Goal S (#606): the same for a person's answer: what it is about, never its sentence.
  if (entry.review) safe.review = { ...entry.review, sentence: '' };
  const shown: LedgerEntry = entry.proof ? { ...safe, proof: readerProof(entry.proof) } : safe;
  // A patch install's proof is drawn from safe fields only (Goal 42, M3 slice 3.1: FUTURE row 56).
  const withPatch = entry.patch ? { ...shown, patch: readerPatch(entry.patch) } : shown;
  // A rule fix's proof too (Goal 42, M3 slice 3.2: FUTURE row 57).
  const withRules = entry.rules ? { ...withPatch, rules: readerRules(entry.rules) } : withPatch;
  // And an image proof and a made image, when each has safe fields to show (Goal 42, M3 slice 3.3: FUTURE row 58).
  const image = entry.image ? readerImage(entry.image) : undefined;
  const withImage = image ? { ...withRules, image } : withRules;
  // A tidy-up's proof (Goal 42, M3 slice 3.4: FUTURE row 59).
  const withTidy = entry.tidy ? { ...withImage, tidy: readerTidy(entry.tidy) } : withImage;
  // A container rebuild's proof (Goal 42, M3 slice 3.5: FUTURE row 61).
  const withContainers = entry.containers
    ? { ...withTidy, containers: readerContainers(entry.containers) }
    : withTidy;
  // A function fix's proof (Goal 42, M3 slice 3.6: FUTURE row 61).
  const withFunctions = entry.functions
    ? { ...withContainers, functions: readerFunctions(entry.functions) }
    : withContainers;
  return entry.made ? { ...withFunctions, made: readerMade(entry.made) } : withFunctions;
}

/**
 * The log as a list. Its rows are the fold's rows, newest first. The kernel breaks a tie of a sort by the
 * row's place in the source, so lines with the same time stay in the order of the file, as in the old page.
 */
export function auditList(source: Source): ListDef<LedgerEntry> {
  return {
    rev: (read) => source.rev(read),
    rows: (read) => source.entries(read),
    id: (entry) => entry.id,
    sorts: { at: (entry) => entry.at, kind: (entry) => entry.kind, who: (entry) => entry.who },
    defaultSort: { sort: 'at', order: 'desc' },
    // `who`: the person who wrote the line and the people who approved it. Each of them finds it. A signed-out
    // reader's line holds only the names that reader sees, so a name inside a proof that reader does not get is no
    // facet of theirs and finds no line (Goal 42, M3 slice 3.8). A signed-in person sees the line as it is.
    filters: {
      kind: (entry) => entry.kind,
      who: (entry, actor) =>
        actor && actor.role === READER.role ? namesOn(forViewer(entry, actor)) : namesOn(entry),
    },
    search: (rows, q) => searchLog(rows as LedgerEntry[], q),
    show: forViewer,
  };
}

/**
 * `env`: DF_LEDGER_FILE and DF_LAB_NAME, read in LIVE only. A MOCK server never looks for the lab's log.
 * M3 slice 3: the LIVE console follows the log. The bridge stays its only writer; each new state of the file goes
 * into the database with the slice 2 import, which is repeat-safe. The pages read the database.
 */
export function auditModule(env: Record<string, string | undefined> = process.env): ServerModule {
  let seen = '';
  return {
    id: 'audit',
    actions: AUDIT_ACTIONS,
    migrations: [LEDGER_SQL, LEDGER_REV_SQL],
    follow: (commit) => {
      const file = fileSource(logFile(env));
      const rev = file.rev();
      if (rev === seen) return;
      const text = rev === 'none' ? null : file.text();
      const done = commit((tx) => followLog(tx, text));
      // The count only: a line of the log may name a person.
      if (done.damaged)
        console.error(`Audit: ${done.damaged} damaged lines in the log. Nothing was removed.`);
      seen = rev;
    },
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      const list = auditList(live ? storedSource() : mockSource());
      listRoutes(kit, '/v1/audit/entries', 'audit.read', list);
      // Goal Q (#594): the earlier decisions of the log, joined by CVE number on the page. The same reader's view as the list.
      const source = live ? storedSource() : mockSource();
      kit.get('/v1/audit/decided', 'audit.read', (c) => {
        const lines = source.entries(c.var.read).map((entry) => forViewer(entry, c.var.actor));
        const all = decidedIn(lines, live ? 'LAB' : 'MOCK');
        // All of them: a cut list would let a row read as never decided.
        return c.json({ data: all, total: all.length });
      });
      // The selected lines as one file. LIVE: the old page's own format. MOCK: a format that the old import refuses.
      kit.query('/v1/audit/entries/export', 'audit.export', async (c) => {
        // The same reader's view as the list: a selected line is not a way around it.
        const rows = (await selected(c, list)).rows.map((row) => forViewer(row, c.var.actor));
        return c.json(live ? makeExport(rows) : mockExport(rows));
      });
      // AWS's own record of one line (CloudTrail, the bridge's /api/trail). LIVE only: sample lines ran nowhere.
      kit.get('/v1/audit/entries/:id/trail', 'audit.trail', async (c) => {
        if (!live || !c.var.bridge)
          throw new Refusal(409, 'Sample data: these lines ran nowhere, so AWS has no record.');
        return c.json(await c.var.bridge.trail(c.req.param('id') ?? ''));
      });
    },
  };
}
