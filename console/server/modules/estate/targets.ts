// Goal D, SAMPLE interim (Issue #172): two invented accounts and one notice run over both. No AWS call, no real id.
import { runTargets, type Fixture, type Target } from '../../../../app/src/core/targets.ts';
import type { TargetRun } from '../../../contract/estate.ts';

const RULE = 's3-block-public-access';
const NOTICE = 'SAMPLE notice: S3 buckets must block public access';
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
