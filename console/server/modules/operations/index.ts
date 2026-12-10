// The Operations module (docs/foundation/M4.md): the old Operations cards as read pages.
// M5: their fixed changes, in commands.ts. A change has the second look; the bridge does the work in LIVE.
// MOCK: the old cards' own sample, from a fresh start (app/src/sampleOps.ts, its read functions only).
// LIVE: the bridge's read route of the card, with the person's session. The bridge reads AWS; the console does not.
import { CARDS, type Card, type OperationRow } from '../../../contract/operations.ts';
import { sampleOps } from '../../../../app/src/sampleOps.ts';
import { HIDDEN_ERROR, READER, Refusal, type Actor } from '../../kernel/auth.ts';
import { listRoutes } from '../../kernel/list.ts';
import type { ServerModule } from '../../kernel/module.ts';
import type { Reader } from '../../kernel/db.ts';
import { COMMANDS, operationRows, secondOutcomes } from './commands.ts';
import { FIX_SAMPLE } from './fixes.ts';
import { OPERATIONS_ACTIONS } from './actions.ts';
import { windowFor } from '../automation/api.ts';

export { OPERATIONS_ACTIONS };
export { OPERATIONS_MOCK } from './commands.ts';

/** A job of a card, by its id. MOCK: the sample's own job, which moves on when it is read, as on the old card. */
const JOBS: Partial<Record<Card, (id: string) => unknown>> = {
  patching: (id) => sampleOps.patchJob(id),
  images: (id) => sampleOps.imageJob(id),
  rules: (id) => sampleOps.ruleJob(id),
  costs: (id) => sampleOps.costJob(id),
  containers: (id) => sampleOps.containerJob(id),
  functions: (id) => sampleOps.functionJob(id),
};
/** A job id: the sample's short ones in MOCK; the bridge seam checks the LIVE ones again. */
const JOB_ID = /^[A-Za-z0-9-]{1,64}$/;
/** A signed-out reader sees that work ended with an error, never its words: they can name a file on this Mac (PR #270). */
export { HIDDEN_ERROR };
/** The same for the Requests list (#276): a failed command keeps its name, state and time; its words stay hidden. */
const unsaid = (row: OperationRow, actor: Actor): OperationRow =>
  actor.role === READER.role && row.said ? { ...row, said: HIDDEN_ERROR } : row;
/** Words that hold an absolute path (a file on this Mac) or a home path. */
const PATH_WORDS = /(^|[\s"'(=:])(\/(?!v1\/)[\w.-]+\/[\w.-]|~\/)/;
/** A signed-out reader gets a job or run without the words of its error, and without any text that names a path (a step's note can). */
const unpath = (value: unknown): unknown =>
  typeof value === 'string'
    ? PATH_WORDS.test(value)
      ? HIDDEN_ERROR
      : value
    : Array.isArray(value)
      ? value.map(unpath)
      : value && typeof value === 'object'
        ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, unpath(v)]))
        : value;
const forReader = (actor: Actor, body: unknown): unknown => {
  if (actor.role !== READER.role) return body;
  const masked = unpath(body);
  return masked && typeof masked === 'object' && 'error' in masked && masked.error
    ? { ...masked, error: HIDDEN_ERROR }
    : masked;
};

/** The old card's sample answer. Only the read functions: nothing of the sample changes. */
const SAMPLE: Record<Card, () => unknown> = {
  patching: () => sampleOps.patching(),
  images: () => sampleOps.images(),
  rules: () => sampleOps.rules(),
  containers: () => sampleOps.containers(),
  functions: () => sampleOps.functions(),
  costs: () => sampleOps.costs(),
};

/**
 * A fresh sample has no rule, container, function or cost check yet. As a person presses "Check" on the old card, the server runs the sample's
 * own check once, on its own copy of the sample: nothing outside this process changes (M4.md, decision 2).
 */
function checkSample(): void {
  if (!sampleOps.rules().checked) {
    const { jobId } = sampleOps.ruleCheck();
    // The sample answers "running" on the first look and "done" on the second.
    sampleOps.ruleJob(jobId);
    sampleOps.ruleJob(jobId);
  }
  if (!sampleOps.costs().checked) sampleOps.costCheck();
  if (!sampleOps.containers().checked) {
    const { jobId } = sampleOps.containerCheck();
    sampleOps.containerJob(jobId);
    sampleOps.containerJob(jobId);
  }
  if (!sampleOps.functions().checked) {
    const { jobId } = sampleOps.functionCheck();
    sampleOps.functionJob(jobId);
    sampleOps.functionJob(jobId);
  }
}

export function operationsModule(): ServerModule {
  return {
    id: 'operations',
    actions: OPERATIONS_ACTIONS,
    commands: COMMANDS,
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      if (!live) checkSample();
      for (const card of CARDS) {
        kit.get(`/v1/operations/${card}`, 'operations.read', async (c) => {
          if (!live) return c.json(SAMPLE[card]());
          if (!c.var.bridge) throw new Refusal(503, 'The bridge on this Mac does not answer.');
          const answer = await c.var.bridge.card(card);
          // The Costs answer names the owner's list file (a path on this Mac). A signed-out reader never sees a file path (#265).
          if (card === 'costs' && c.var.actor === READER && answer && typeof answer === 'object') {
            const { listFile: _path, ...rest } = answer as Record<string, unknown>;
            return c.json(rest);
          }
          return c.json(answer);
        });
      }
      for (const [card, job] of Object.entries(JOBS) as [Card, (id: string) => unknown][]) {
        kit.get(`/v1/operations/${card}/jobs/:id`, 'operations.read', async (c) => {
          const id = c.req.param('id') ?? '';
          if (!JOB_ID.test(id)) throw new Refusal(400, 'Name the job.');
          if (!live) {
            try {
              return c.json(forReader(c.var.actor, job(id)));
            } catch {
              throw new Refusal(404, 'No such job.');
            }
          }
          if (!c.var.bridge) throw new Refusal(503, 'The bridge on this Mac does not answer.');
          return c.json(forReader(c.var.actor, await c.var.bridge.job(card, id)));
        });
      }
      // Goal J (#561): where each lab server listens. MOCK: the sample's own answer. LIVE: the bridge sends one read-only command to each
      // server. Only the server's own socket table is read; firewalls and security groups are not.
      kit.get('/v1/operations/listeners', 'operations.listeners', async (c) => {
        if (!live) return c.json(sampleOps.listeners(c.req.queries('server') ?? []));
        if (!c.var.bridge) throw new Refusal(503, 'The bridge on this Mac does not answer.');
        return c.json(await c.var.bridge.listeners(c.req.queries('server') ?? []));
      });
      // Goal Z (#616): the asked CVE numbers found in the libraries of a few app folders. MOCK: the sample's answer. LIVE: one read-only command to each server.
      kit.get('/v1/operations/libraries', 'operations.libraries', async (c) => {
        if (!live) return c.json(sampleOps.libraries(c.req.queries('server') ?? []));
        if (!c.var.bridge) throw new Refusal(503, 'The bridge on this Mac does not answer.');
        return c.json(
          await c.var.bridge.libraries(c.req.queries('server') ?? [], c.req.queries('cve') ?? []),
        );
      });
      // Goal Y (#619): the dry run of a shield. MOCK: the sample's answer. LIVE: one read-only command and AWS describe calls. Nothing changes.
      kit.get('/v1/operations/shield', 'operations.shield', async (c) => {
        const server = c.req.query('server') ?? '',
          service = c.req.query('service') ?? '';
        if (!/^[\w.:-]{1,80}$/.test(server) || !/^[\w.@-]{1,60}$/.test(service))
          throw new Refusal(400, 'Name one server and one service.');
        if (!live) return c.json(sampleOps.shield(server, service));
        if (!c.var.bridge) throw new Refusal(503, 'The bridge on this Mac does not answer.');
        return c.json(await c.var.bridge.shield(server, service));
      });
      // A fix run of a notice (slice 5): MOCK, the sample's run here; LIVE, the bridge's read route.
      kit.get('/v1/operations/runs/:id', 'operations.read', async (c) => {
        const id = c.req.param('id') ?? '';
        if (!JOB_ID.test(id)) throw new Refusal(400, 'Name the run.');
        if (!live) {
          try {
            return c.json(forReader(c.var.actor, FIX_SAMPLE.run(id)));
          } catch {
            throw new Refusal(404, 'No such run.');
          }
        }
        if (!c.var.bridge) throw new Refusal(503, 'The bridge on this Mac does not answer.');
        return c.json(forReader(c.var.actor, await c.var.bridge.run(id)));
      });
      // Every request of every Operations command, newest first: the second person decides in Requests.
      const windowNow = (read: Reader) => windowFor(read, live ? 'LAB' : 'MOCK');
      // Approvals lists only requests that wait for a different person. A read-only command (a scan, a check, a
      // record of a notice) runs at once for the one who asked, so there is nobody to approve it.
      const asked = (read: Reader, window = windowNow(read)) => {
        const seconds = secondOutcomes(
          kit.requests(read, 'operations.fix-second'),
          kit.requests(read, 'operations.fix-decline-second'),
        );
        return COMMANDS.filter((cmd) => !('readOnly' in cmd && cmd.readOnly))
          .flatMap((cmd) => operationRows(cmd.action, kit.requests(read, cmd.action), window, seconds))
          .sort((a, b) => b.askedAt.localeCompare(a.askedAt));
      };
      listRoutes(kit, '/v1/operations/requests', 'operations.read', {
        // The window is part of a row's words, so a changed window is a new list, even when no request changed.
        rev: (read) => {
          const window = windowNow(read);
          return `${asked(read, window)
            .map((r) => `${r.id}.${r.state}.${r.stateText}.${r.pendingId ?? ''}`)
            .join()}:${JSON.stringify(window)}`;
        },
        rows: (read) => asked(read),
        id: (row) => row.id,
        sorts: { askedAt: (row) => row.askedAt, name: (row) => row.name },
        defaultSort: { sort: 'askedAt', order: 'desc' },
        filters: { state: (row) => row.stateText },
        show: unsaid,
      });
      // One request, by its row id: Approvals reads it to ask for a critical fix's second approval (slice 5).
      kit.get('/v1/operations/requests/:id', 'operations.read', (c) => {
        const row = asked(c.var.read).find((r) => r.id === c.req.param('id'));
        if (!row) throw new Refusal(404, 'No such request.');
        return c.json(unsaid(row, c.var.actor));
      });
    },
  };
}
