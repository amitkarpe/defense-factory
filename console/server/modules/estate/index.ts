import { namedActions, Refusal } from '../../kernel/auth.ts';
import { listRoutes, type ListDef } from '../../kernel/list.ts';
import type { ServerModule } from '../../kernel/module.ts';
import type { Resource } from '../../../contract/estate.ts';
import { seed } from './seed.ts';
import { parseImport, compareImport } from './import.ts';
import { sampleRun } from './targets.ts';
export const estateModule: ServerModule = {
  id: 'estate',
  actions: namedActions({ read: ['estate.read', 'estate.compare'], write: [] }),
  routes(kit) {
    if (kit.mode === 'LIVE') {
      const locked = () => {
        throw new Refusal(403, 'Live mode locked');
      };
      kit.get('/v1/estate/resources', 'estate.read', locked);
      kit.get('/v1/estate/resources/facets', 'estate.read', locked);
      kit.get('/v1/estate/targets', 'estate.read', locked);
      kit.query('/v1/estate/compare', 'estate.compare', locked);
      return;
    }
    const rows = seed();
    const def: ListDef<Resource> = {
      rev: () => 'goal39-seed-v1',
      rows: () => rows,
      id: (r) => r.id,
      sorts: {
        id: (r) => r.id,
        account: (r) => r.account,
        type: (r) => r.type,
        name: (r) => r.name,
        finding: (r) => r.finding,
      },
      defaultSort: { sort: 'name', order: 'asc' },
      filters: { account: (r) => r.account, type: (r) => r.type, finding: (r) => r.finding },
      search: (items, q) => items.filter((r) => r.name.toLowerCase().includes(q.toLowerCase())),
    };
    // Goal D, SAMPLE interim: ?targets=a,b names the targets; ?broken=name makes that sample fixture fail (the test).
    kit.get('/v1/estate/targets', 'estate.read', (c) => {
      const names = c.req.query('targets');
      return c.json(
        sampleRun(
          names
            ? names
                .split(',')
                .map((n) => n.trim())
                .filter(Boolean)
            : undefined,
          c.req.query('broken'),
        ),
      );
    });
    listRoutes(kit, '/v1/estate/resources', 'estate.read', def);
    kit.query(
      '/v1/estate/compare',
      'estate.compare',
      async (c) => {
        try {
          const { csv, mapping } = await c.req.json();
          if (mapping !== undefined) return c.json(compareImport(rows, csv, mapping));
          const parsed = parseImport(csv);
          return c.json({ columns: parsed.columns, mapping: parsed.mapping, rows: parsed.rows.length });
        } catch {
          throw new Refusal(400, 'CSV could not be read. Check file size, rows and column mapping.');
        }
      },
      6 * 1024 * 1024 + 65536,
    );
  },
};
