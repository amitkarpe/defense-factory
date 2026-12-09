// The fix run of a notice (docs/foundation/M5.md, slice 5): record a notice and match it (a check that only reads),
// then fix, decline, confirm, roll back and mark "replied" (changes, each with the second look). In LIVE each one
// posts its one bridge route with the deciding person's session; the bridge keeps the match, the critical fix's
// waiting approval and the run, and its own rules (a critical fix needs a second manager by name, the window).
// MOCK: the old page's own sample backend, in this process.
import { MAX_BYTES } from '../../../../app/src/core/advisory.ts';
import type { FixGroup } from '../../../../app/src/core/match.ts';
import { patchEntry, readLedger, type LedgerEntry, type Proof } from '../../../../app/src/core/ledger.ts';
import type { Installed } from '../../../../app/src/core/lab.ts';
import { packagesOf, provenRows, stillCheckOf, stillText } from '../../../../app/src/core/still.ts';
import type { TargetResult } from '../../../../app/src/core/run.ts';
import { mockProvider } from '../../../../app/src/core/run.ts';
import { SAMPLE_TEAM_LEADER } from '../../../../app/src/core/sample.ts';
import { SAMPLE_SERVERS } from '../../../../app/src/core/samplenotice.ts';
import { sampleBackend, type DropAnswer, type PendingFix } from '../../../../app/src/backend.ts';
import { Refusal } from '../../kernel/auth.ts';
import { MAX_BODY } from '../../kernel/http.ts';
import type { OperationCommand } from '../../kernel/module.ts';
import type { Provider } from '../../kernel/module.ts';
import {
  FILES_TOO_LARGE,
  MAIL_NAME,
  MAX_FILES,
  PILOT_READS_ONLY,
  TOO_MANY_FILES,
} from '../../../contract/notice.ts';
import { change, check, fields, text } from './kinds.ts';

const ID = /^[A-Za-z0-9-]{1,64}$/;
const LOG_ID = /^[A-Za-z0-9:.-]{1,64}$/;
/** A group of a match: a package and its fixed version, for example "openssl@3.0.7" or "@scope/name@1.2.3". */
const GROUP = /^[A-Za-z0-9@._+:~/-]{1,200}$/;
const id = (raw: unknown, what: string): string => {
  if (typeof raw !== 'string' || !ID.test(raw)) throw new Refusal(400, `Name the ${what}.`);
  return raw;
};
/** A line of the lab's log is named by its time and a tail, for example "2026-11-15T01:47:28.123Z-abc123". */
const logId = (raw: unknown, what: string): string => {
  if (typeof raw !== 'string' || !LOG_ID.test(raw)) throw new Refusal(400, `Name the ${what}.`);
  return raw;
};
const groups = (raw: unknown): string[] => {
  const list = Array.isArray(raw) ? [...new Set(raw)] : [];
  if (!list.length || list.length > 200 || !list.every((g) => typeof g === 'string' && GROUP.test(g)))
    throw new Refusal(400, 'Tick at least one group.');
  return list as string[];
};
const reason = (raw: unknown): string => text(raw, 80) || 'No reason';
/** The approving manager's own reason to restart outside the maintenance window (#264, FUTURE row 40): given at each
 * approval, never by the asker and never taken from a stored request. The bridge asks for it only then. */
export const windowOf = (raw: unknown): { windowReason?: string } => {
  const w = text(fields(raw).windowReason, 200);
  if (fields(raw).windowReason !== undefined && !w)
    throw new Refusal(400, 'Write the reason, in 200 characters at most.');
  return w ? { windowReason: w } : {};
};

/** Record a notice and match it: the bridge writes the drop's log line and keeps the match for a fix. */
export const noticeDrop = {
  ...check('notice-drop', 'Read and match a notice'),
  input: (raw: unknown) => {
    const f = fields(raw);
    // The old one-file shape (a pasted notice), or every chosen file of one read. The one record names all of them.
    const listed = Array.isArray(f.files) ? f.files : [{ name: f.name, text: f.text }];
    if (!listed.length) throw new Refusal(400, 'Paste the notice.');
    if (listed.length > MAX_FILES) throw new Refusal(400, TOO_MANY_FILES);
    const files = listed.map((item) => {
      const x = fields(item);
      const name = text(x.name, 120);
      const body = typeof x.text === 'string' && x.text.length <= MAX_BYTES ? x.text : '';
      if (!name || !body.trim()) throw new Refusal(400, 'Paste the notice.');
      return { name, text: body };
    });
    // Two files can arrive under one name (picked in two goes, or a mail's attachments): the next one gets a
    // number, as a saved copy does. The drop's answers name their file, so two may never carry the same one.
    const used = new Set<string>();
    for (const file of files) {
      const ext = /\.[^.]*$/.exec(file.name)?.[0] ?? '';
      const base = file.name.slice(0, file.name.length - ext.length);
      for (let n = 2; used.has(file.name); n += 1) {
        const tag = ` (${n})`;
        file.name = `${base.slice(0, 120 - ext.length - tag.length)}${tag}${ext}`;
      }
      used.add(file.name);
    }
    // The request itself is limited to 1 MB (this route's MAX_BODY): the JSON around the files, their names and
    // the escaping count too. So the encoded request is checked, with room for the fields next to `input`.
    const sent = new TextEncoder().encode(JSON.stringify({ input: { files } })).length;
    if (sent > MAX_BODY - 256) throw new Refusal(400, FILES_TOO_LARGE);
    // recordOnly: the bridge records the notice and never starts a fix by itself, also of an earned type (PR #270).
    return { files, names: files.map((x) => x.name), recordOnly: true };
  },
};
export const fixRun = change(
  'fix-run',
  (raw) => ({ matchId: id(fields(raw).matchId, 'notice'), groupIds: groups(fields(raw).groupIds) }),
  (input) => `Fix, ${input.groupIds.length} group${input.groupIds.length === 1 ? '' : 's'}`,
  windowOf,
);
export const fixSecond = {
  ...change(
    'fix-second',
    (raw) => ({ pendingId: id(fields(raw).pendingId, 'critical fix') }),
    () => 'Second approval of a critical fix',
    windowOf,
  ),
  // The manager who gave the first approval is refused here, before anything is stored: after the first move the
  // request would be final ("Did not start"), and the other manager could no longer give the second approval.
  mayDecide: (tx, input, actor) => {
    const first = tx.get<{ approved_by: string | null }>(
      "SELECT approved_by FROM commands WHERE action = 'operations.fix-run' AND json_extract(result, '$.pendingId') = ?",
      input.pendingId,
    );
    if (first?.approved_by === actor.name)
      throw new Refusal(403, 'The manager who gave the first approval cannot give the second one.');
  },
} satisfies OperationCommand<{ pendingId: string }>;
export const fixDeclineSecond = change(
  'fix-decline-second',
  (raw) => ({ pendingId: id(fields(raw).pendingId, 'critical fix'), reason: reason(fields(raw).reason) }),
  // A fixed target: the reason is free text, and the request list is public to signed-out readers (PR #270).
  () => 'Decline a critical fix',
);
export const fixDecline = change(
  'fix-decline',
  (raw) => ({
    matchId: id(fields(raw).matchId, 'notice'),
    groupIds: groups(fields(raw).groupIds),
    reason: reason(fields(raw).reason),
  }),
  () => 'Decline a notice',
);
export const noticeAnswer = change(
  'notice-answer',
  (raw) => {
    const outcome = fields(raw).outcome;
    if (outcome !== 'hosted' && outcome !== 'not-ours')
      throw new Refusal(400, 'Only "hosted" and "not ours" can be confirmed this way.');
    return { matchId: id(fields(raw).matchId, 'notice'), outcome };
  },
  (input) => `Confirm: ${input.outcome === 'hosted' ? 'no action needed' : 'not ours'}`,
);
export const fixRollback = change(
  'fix-rollback',
  (raw) => ({ entryId: logId(fields(raw).entryId, 'fix') }),
  () => 'Roll back a fix',
);
export const noticeReplied = change(
  'notice-replied',
  (raw) => {
    const file = text(fields(raw).file, 200);
    if (!file) throw new Refusal(400, 'Name the file of the notice.');
    return { dropId: logId(fields(raw).dropId, 'notice'), file };
  },
  (input) => `Send the reply for ${input.file}`,
);

/** After a notice from mail is recorded: its mails move into "read". Only the bridge's mail folder changes. */
export const mailDone = {
  ...check('mail-done', 'Move the mail into read'),
  input: (raw: unknown) => {
    const names = Array.isArray(fields(raw).names) ? (fields(raw).names as unknown[]) : [];
    if (!names.length || names.length > 5 || !names.every((n) => typeof n === 'string' && MAIL_NAME.test(n)))
      throw new Refusal(400, 'Name the mail files, 1 to 5.');
    return { names: names as string[] };
  },
};
/** New mail of the test mailbox, copied into the mail folder. Receive only. */
export const mailPull = check('mail-pull', 'Get new mail');

/** Goal W (#612): read the servers of one proven fix again. A check: it reads only, so the person who asks runs it at once. */
export const stillCheck = {
  ...check('still-check', 'Check whether a fix still holds'),
  input: (raw: unknown) => ({ entryId: logId(fields(raw).entryId, 'fix') }),
};

/** Goal AB (#618): the same read for every proof of the last 90 days. A check too: it reads only. */
export const stillCheckAll = check('still-check-all', 'Check whether all fixes still hold');

export const FIX_COMMANDS = [
  stillCheck,
  stillCheckAll,
  noticeDrop,
  fixRun,
  fixSecond,
  fixDeclineSecond,
  fixDecline,
  noticeAnswer,
  fixRollback,
  noticeReplied,
  mailDone,
  mailPull,
];

/** One run, as the bridge's GET /api/runs/<id> answers it. */
interface Run {
  state: 'running' | 'done';
  results: TargetResult[];
  proof?: Proof;
  error?: string;
}
const NO_MAIL = 'Sample data: the mail folder is on the lab Mac.';
const LAB_ONLY = 'Sample data: this is for the lab only. Nothing changed on a server here.';

/** MOCK: the old page's sample backend. It keeps the matches, the waiting critical fixes and the runs, as the bridge does. */
export function fixSample() {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  const backend = sampleBackend(SAMPLE_SERVERS, () => mockProvider(), storage);
  const drops = new Map<string, DropAnswer>();
  /** A critical fix after its first approval, with the manager who gave it. */
  const waiting = new Map<string, PendingFix & { firstWho: string }>();
  const runs = new Map<string, Run>();
  let n = 0;
  const next = (kind: string) => `sample-${kind}-${++n}`;
  /** A run goes on here; the page follows it by its id, as in the lab. */
  const start = (go: (onUpdate: (results: TargetResult[]) => void) => Promise<Proof | PendingFix>) => {
    const runId = next('run');
    const run: Run = { state: 'running', results: [] };
    runs.set(runId, run);
    go((results) => void (run.results = results)).then(
      (proof) => {
        Object.assign(run, { state: 'done', proof: proof as Proof });
      },
      (e: Error) => Object.assign(run, { state: 'done', error: e.message }),
    );
    return { runId };
  };
  const chosen = (input: {
    matchId: string;
    groupIds: string[];
  }): { answer: DropAnswer; chosen: FixGroup[] } => {
    const answer = drops.get(input.matchId);
    if (!answer) throw new Error('This list is no longer known. Drop the files again.');
    const picked = answer.match.groups.filter((g) => input.groupIds.includes(g.id));
    if (!picked.length) throw new Error('Tick at least one group.');
    drops.delete(input.matchId); // a list is decided once
    return { answer, chosen: picked };
  };
  const pendingOf = (pendingId: string) => {
    const p = waiting.get(pendingId);
    if (!p) throw new Error('This approval is not known any more. Drop the files again.');
    return p;
  };
  const provider: Provider = {
    'notice-drop': {
      apply: async (input) => {
        // Pilot mode (Goal 41): a notice is read on the person's inventory, never recorded on the invented servers.
        if (process.env.DF_PILOT_INVENTORY) throw new Error(PILOT_READS_ONLY);
        const i = input as { files: { name: string; text: string }[]; names: string[] };
        const answer = await backend.drop(i.files, [], i.names);
        const matchId = next('match');
        drops.set(matchId, answer);
        return { ...answer, matchId };
      },
    },
    'fix-run': {
      apply: async (input, run) => {
        const i = input as { matchId: string; groupIds: string[] };
        const windowReason = run.decision?.windowReason as string | undefined;
        const { answer, chosen: picked } = chosen(i);
        // A critical fix: this approval is the first one. Nothing runs; it waits for a second manager.
        if (picked.some((g) => g.critical)) {
          const pending = (await backend.approve(
            answer,
            picked,
            () => undefined,
            windowReason,
          )) as PendingFix;
          waiting.set(pending.pendingId, { ...pending, firstWho: run.who ?? '' });
          return pending;
        }
        return start((onUpdate) =>
          backend.approve(answer, picked, onUpdate, windowReason, undefined, run.who),
        );
      },
    },
    'fix-second': {
      apply: async (input, run) => {
        const i = input as { pendingId: string };
        const windowReason = run.decision?.windowReason as string | undefined;
        const p = pendingOf(i.pendingId);
        // The bridge's rule: the manager who gave the first approval cannot give the second one.
        if (!run.who || run.who === p.firstWho)
          throw new Error('The manager who gave the first approval cannot give the second one.');
        waiting.delete(p.pendingId);
        // The old sample backend names one second approver, the Team leader; the proof says who decided here.
        return start(async (onUpdate) => ({
          ...(await backend.second!(p, SAMPLE_TEAM_LEADER, onUpdate, windowReason, undefined, run.who)),
          secondApprover: run.who!,
        }));
      },
    },
    'fix-decline-second': {
      apply: async (input) => {
        const i = input as { pendingId: string; reason: string };
        const p = pendingOf(i.pendingId);
        waiting.delete(p.pendingId);
        await backend.declineSecond!(p, i.reason);
        return { ok: true };
      },
    },
    'fix-decline': {
      apply: async (input) => {
        const i = input as { matchId: string; groupIds: string[]; reason: string };
        const { answer, chosen: picked } = chosen(i);
        await backend.decline(answer, picked, i.reason);
        return { ok: true };
      },
    },
    // Sample servers never change, so a sample proof always holds. The check says so, on the sample proof.
    'still-check': {
      apply: (input, run) => {
        const entryId = (input as { entryId: string }).entryId;
        const found = readLedger(storage).find((e) => e.id === entryId && e.proof);
        if (!found?.proof)
          return Promise.reject(new Error('There is no proof of a fix to check on this line.'));
        // A sample server holds every fix it was given: all packages of all rows of that server.
        const now = new Map<string, Installed>();
        for (const r of provenRows(found.proof.results)) {
          const have = now.get(r.server) ?? { kernel: 'sample', packages: new Map<string, string[]>() };
          for (const p of packagesOf(r)) {
            have.packages.set(p.name, [p.fixed]);
            if (p.name === 'kernel') have.kernel = p.fixed;
          }
          now.set(r.server, have);
        }
        const still = stillCheckOf(found.proof.results, now, new Date().toISOString(), run.who ?? 'Someone');
        patchEntry(storage, entryId, { proof: { ...found.proof, still } });
        return Promise.resolve({ ok: true, still, text: stillText(still) });
      },
    },
    // Goal AB (#618): the same for every sample proof of the last 90 days (sample time is the newest line's, so the sample log always counts).
    'still-check-all': {
      apply: (_input, run) => {
        const at = new Date().toISOString();
        let checked = 0;
        for (const e of readLedger(storage)) {
          if (e.kind !== 'approved' || e.imported || !e.proof || !provenRows(e.proof.results).length)
            continue;
          const now = new Map<string, Installed>();
          for (const r of provenRows(e.proof.results)) {
            const have = now.get(r.server) ?? { kernel: 'sample', packages: new Map<string, string[]>() };
            for (const p of packagesOf(r)) {
              have.packages.set(p.name, [p.fixed]);
              if (p.name === 'kernel') have.kernel = p.fixed;
            }
            now.set(r.server, have);
          }
          patchEntry(storage, e.id, {
            proof: { ...e.proof, still: stillCheckOf(e.proof.results, now, at, run.who ?? 'Someone') },
          });
          checked += 1;
        }
        return Promise.resolve({
          ok: true,
          checked,
          text: `Checked ${checked} sample proof${checked === 1 ? '' : 's'}: all hold. Sample servers never change.`,
        });
      },
    },
    'notice-answer': { apply: () => Promise.reject(new Error(LAB_ONLY)) },
    'fix-rollback': { apply: () => Promise.reject(new Error(LAB_ONLY)) },
    'notice-replied': { apply: () => Promise.reject(new Error(LAB_ONLY)) },
    'mail-done': { apply: () => Promise.reject(new Error(NO_MAIL)) },
    'mail-pull': { apply: () => Promise.reject(new Error(NO_MAIL)) },
  };
  return {
    provider,
    /** The sample log: what the sample fixes wrote. A read of a notice asks it for "handled before". */
    ledger: (): LedgerEntry[] => readLedger(storage),
    run: (runId: string): Run => {
      const run = runs.get(runId);
      if (!run) throw new Error('Run not found.');
      return run;
    },
  };
}
export const FIX_SAMPLE = fixSample();
