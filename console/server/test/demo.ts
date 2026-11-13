// A test module: one route for each row of a small policy table. It is not in modules/index.ts.
import type { Policy } from '../kernel/auth.ts';
import type { ServerModule } from '../kernel/module.ts';

export const DEMO_ACTIONS: Policy = {
  'demo.read': ['reader', 'ops', 'manager'],
  'demo.work': ['ops', 'manager'],
  'demo.manage': ['manager'],
  'demo.export': ['ops'],
};

/** The module, and a count of how many times any of its handlers ran. */
export function demoModule(): { module: ServerModule; ran: () => number } {
  let ran = 0;
  const module: ServerModule = {
    id: 'demo',
    actions: DEMO_ACTIONS,
    routes: (kit) => {
      const answer = (what: string) => () => {
        ran += 1;
        return Response.json({ what });
      };
      kit.get('/v1/demo/read', 'demo.read', answer('read'));
      kit.get('/v1/demo/work', 'demo.work', answer('work'));
      kit.get('/v1/demo/manage', 'demo.manage', answer('manage'));
      kit.query('/v1/demo/export', 'demo.export', answer('export'));
    },
  };
  return { module, ran: () => ran };
}
