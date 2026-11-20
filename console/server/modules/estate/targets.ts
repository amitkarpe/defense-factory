// Goal D, SAMPLE interim (Issue #172): two invented accounts and one notice run over both. No AWS call, no real id.
import { runTargets, type Fixture, type Target } from '../../../../app/src/core/targets.ts';
import type { TargetRun } from '../../../contract/estate.ts';
import type { Bridge } from '../../kernel/bridge.ts';

const RULE = 's3-block-public-access';
const NOTICE = 'S3 buckets must block public access';
const A: Target = { alias: 'Sample A', region: 'sample-region-1' };
const B: Target = { alias: 'Sample B', region: 'sample-region-2' };
// "shared-logs" is in both fixtures on purpose: the same name in two accounts must stay two findings.
const FIXTURES: Record<string, Fixture> = {
  'Sample A': () => [
    { rule: RULE, resource: 'shared-logs', status: 'FAIL' },
    { rule: RULE, resource: 'a-app-data', status: 'PASS' },
  ],
  'Sample B': () => [
    { rule: RULE, resource: 'shared-logs', status: 'FAIL' },
    { rule: RULE, resource: 'b-reports', status: 'FAIL' },
  ],
};

/** `names`: the targets to run (default both). `broken`: a target whose fixture fails, to show "not checked". */
export function sampleRun(names?: string[], broken?: string): TargetRun {
  const known = new Map(
    [A, B].map((target) => [
      target.alias,
      {
        target,
        fixture: (): ReturnType<Fixture> => {
          if (target.alias === broken) throw new Error('sample fixture failed');
          return FIXTURES[target.alias]();
        },
      },
    ]),
  );
  const results = runTargets(RULE, names ?? [A.alias, B.alias], known);
  return {
    badge: 'SAMPLE',
    notice: NOTICE,
    rule: RULE,
    targets: results.map((r) => ({
      target: r.target,
      region: r.region,
      state: r.state,
      reason: r.reason,
      counts: r.counts,
      findings: r.findings.map((f) => ({ key: f.key, resource: f.resource, status: f.status })),
      audit: r.audit,
    })),
  };
}

const LIVE_RULE = 'servers';
const asObject = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : {};

/**
 * LIVE (Goal D M3): each target is one bridge, read through its read-only /api/health (it checks the account) and
 * /api/servers. A bridge that fails or refuses is "Not checked", never zero servers; the others stay. Each target's
 * /api/ledger gives its Audit lines; with more than one target the target name goes in front of each line.
 * A server with findings is a FAIL, one without is a PASS.
 */
export async function liveRun(bridge: Bridge): Promise<TargetRun> {
  const names = bridge.targets;
  const read = await Promise.all(
    names.map(async (name) => {
      const at = bridge.at(name);
      // The health read checks the account first: no other read starts on an account that did not pass it.
      const [health] = await Promise.allSettled([at.health()]);
      const none = Promise.reject(new Error('account not checked'));
      none.catch(() => undefined);
      const [servers, ledger] =
        health.status === 'fulfilled'
          ? await Promise.allSettled([at.servers(), at.ledger()])
          : await Promise.allSettled([none, none]);
      return { name, health, servers, ledger };
    }),
  );
  const seen = new Map(read.map((r) => [r.name, r]));
  const unscanned = new Set<string>();
  const known = new Map(
    read.map((r) => {
      const region = r.health.status === 'fulfilled' ? String(asObject(r.health.value).region ?? '') : '';
      const fixture = (): ReturnType<Fixture> => {
        if (r.health.status !== 'fulfilled' || r.servers.status !== 'fulfilled') throw new Error('not read');
        const list = asObject(r.servers.value).servers;
        if (!Array.isArray(list)) throw new Error('not read');
        // A server whose scan did not finish (no Inspector coverage, or the scan still runs) is not a PASS: the account is not checked.
        if (list.some((x) => asObject(x).scanned === false)) {
          unscanned.add(r.name);
          throw new Error('scan not finished');
        }
        return list.map((x) => ({
          rule: LIVE_RULE,
          resource: String(asObject(x).name ?? ''),
          status: Number(asObject(x).findings) > 0 ? 'FAIL' : 'PASS',
        }));
      };
      return [r.name, { target: { alias: r.name, region }, fixture }] as const;
    }),
  );
  const prefix = names.length > 1;
  return {
    badge: 'LIVE',
    notice: '',
    rule: LIVE_RULE,
    targets: runTargets(LIVE_RULE, names, known).map((r) => {
      const led = seen.get(r.target)?.ledger;
      const entries = led?.status === 'fulfilled' ? asObject(led.value).entries : undefined;
      const lines = Array.isArray(entries)
        ? entries.slice(0, 5).map((e) => {
            const x = asObject(e);
            return `${prefix ? `${r.target}: ` : ''}${String(x.at ?? '')} ${String(x.who ?? '')}: ${String(x.what ?? '')}`;
          })
        : [`${prefix ? `${r.target}: ` : ''}The audit lines could not be read.`];
      return {
        target: r.target,
        region: r.region,
        state: r.state,
        reason:
          r.state === 'checked'
            ? ''
            : unscanned.has(r.target)
              ? 'A server of this account is not scanned yet, so the account is not checked.'
              : 'The bridge of this account did not answer, or refused it.',
        counts: r.counts,
        findings: r.findings.map((f) => ({ key: f.key, resource: f.resource, status: f.status })),
        audit: [...r.audit, ...lines],
      };
    }),
  };
}
