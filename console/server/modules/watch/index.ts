// Goal AE (#626): watched servers, read only. This module has no command: a change asked for a watched server is
// refused here, and the bridge refuses it again on its own.
import { sampleWatched, watchedRefusal } from '../../../../app/src/core/watch.ts';
import { namedActions, Refusal } from '../../kernel/auth.ts';
import type { ServerModule } from '../../kernel/module.ts';

export const watchModule: ServerModule = {
  id: 'watch',
  actions: namedActions({ read: ['watch.read'], write: [] }),
  routes(kit) {
    kit.get('/v1/watch/servers', 'watch.read', async (c) => {
      if (kit.mode !== 'LIVE') return c.json({ ...sampleWatched(), note: 'Sample data.' });
      if (!c.var.bridge) throw new Refusal(503, 'The bridge on this Mac does not answer.');
      return c.json((await c.var.bridge.watched()) as object);
    });
    kit.query('/v1/watch/change', 'watch.read', async (c) => {
      const body = (await c.req.json().catch(() => null)) as { server?: unknown } | null;
      const server = typeof body?.server === 'string' ? body.server.slice(0, 80) : '';
      if (!server) throw new Refusal(400, 'Name one server.');
      throw new Refusal(403, watchedRefusal(server));
    });
  },
};
