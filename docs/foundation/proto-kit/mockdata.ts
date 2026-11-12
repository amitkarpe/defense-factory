// Goal 40 prototypes: ONE mock estate for options A, B and C. Copy this file as it is; do not edit it in a prototype.
// Pure and seeded: the same call always gives the same 10 accounts, 4,000 resources and 12,000 findings.
// Every name here is invented sample data. No AWS call, no real account, no real advisory.

/** The fixed "now" of the mock estate, so charts and screenshots never change. */
export const NOW = '2026-11-13T00:00:00+08:00';
const DAY = 86_400_000;

export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type Status = 'open' | 'requested' | 'fixed' | 'accepted';
export type Module = 'compliance' | 'patching' | 'cost' | 'monitoring';
export type Role = 'viewer' | 'ops' | 'manager';

export interface Account { id: string; alias: string; env: 'prod' | 'staging' | 'dev' | 'shared' }
export interface Resource { id: string; account_id: string; type: string; name: string; region: string; owner: string }
export interface Rule { id: string; module: Module; type: string; title: string; severity: Severity; why: string; expected: string; found: string; fix: string }
export interface Finding {
  id: string; module: Module; rule: string; title: string; severity: Severity; status: Status;
  resource_id: string; first_seen: string; due_at: string; fixed_at: string | null; revision: number;
}
export interface Person { name: string; role: Role }

export const PEOPLE: Person[] = [
  { name: 'Asha Rao', role: 'ops' },
  { name: 'Ben Tan', role: 'ops' },
  { name: 'Mei Lin', role: 'manager' },
  { name: 'Dev Kumar', role: 'manager' },
  { name: 'Vera Ong', role: 'viewer' },
];

export const ACCOUNTS: Account[] = [
  ['payments-prod', 'prod'], ['web-prod', 'prod'], ['data-prod', 'prod'], ['web-staging', 'staging'], ['data-staging', 'staging'],
  ['sandbox-dev', 'dev'], ['network-shared', 'shared'], ['logging-shared', 'shared'], ['security-tools', 'shared'], ['ml-platform', 'prod'],
].map(([alias, env], i) => ({ id: `acct-${String(i + 1).padStart(2, '0')}`, alias, env } as Account));

/** Resources of each type in every account: 400 per account, 4,000 in all. */
export const TYPES: Record<string, number> = { EC2: 100, S3: 70, RDS: 25, Lambda: 80, IAM: 40, SG: 45, EBS: 35, ECR: 5 };

/** Days a finding may stay open, by severity. */
export const SLA_DAYS: Record<Severity, number> = { critical: 3, high: 7, medium: 30, low: 90 };

export const RULES: Rule[] = [
  { id: 's3-public-block-off', module: 'compliance', type: 'S3', title: 'Bucket public access block is off', severity: 'critical', why: 'Anyone on the internet could be given access to this bucket by mistake.', expected: 'Block public access: on (all four settings)', found: 'Block public access: off', fix: 'enable-s3-public-access-block' },
  { id: 's3-versioning-off', module: 'compliance', type: 'S3', title: 'Bucket versioning is off', severity: 'medium', why: 'A deleted or overwritten object cannot be brought back.', expected: 'Versioning: Enabled', found: 'Versioning: Off', fix: 'enable-s3-versioning' },
  { id: 'sg-open-ssh', module: 'compliance', type: 'SG', title: 'Security group allows SSH from anywhere', severity: 'high', why: 'Port 22 is open to the whole internet.', expected: 'No rule for 0.0.0.0/0 on port 22', found: '0.0.0.0/0 on port 22', fix: 'remove-open-ingress' },
  { id: 'sg-open-rdp', module: 'compliance', type: 'SG', title: 'Security group allows RDP from anywhere', severity: 'high', why: 'Port 3389 is open to the whole internet.', expected: 'No rule for 0.0.0.0/0 on port 3389', found: '0.0.0.0/0 on port 3389', fix: 'remove-open-ingress' },
  { id: 'iam-role-unused', module: 'compliance', type: 'IAM', title: 'Role has permissions it did not use for 90 days', severity: 'medium', why: 'Unused permissions are risk with no benefit.', expected: 'Every allowed service was used in 90 days', found: '4 services allowed, never used', fix: 'trim-role-permissions' },
  { id: 'rds-public', module: 'compliance', type: 'RDS', title: 'Database can be reached from the internet', severity: 'critical', why: 'The database endpoint has a public address.', expected: 'Publicly accessible: No', found: 'Publicly accessible: Yes', fix: 'make-database-private' },
  { id: 'rds-no-encryption', module: 'compliance', type: 'RDS', title: 'Database storage is not encrypted', severity: 'high', why: 'Data on the disk can be read if the disk is copied.', expected: 'Storage encrypted: Yes', found: 'Storage encrypted: No', fix: 'encrypt-database-copy' },
  { id: 'ebs-unencrypted', module: 'compliance', type: 'EBS', title: 'Disk is not encrypted', severity: 'medium', why: 'Data on the disk can be read if the disk is copied.', expected: 'Encrypted: Yes', found: 'Encrypted: No', fix: 'encrypt-disk-copy' },
  { id: 'patch-critical-missing', module: 'patching', type: 'EC2', title: 'Critical security patch is missing', severity: 'critical', why: 'A sample advisory (SAMPLE-2026-0012) affects a package on this server.', expected: 'openssl-libs 3.2.2-7 or newer', found: 'openssl-libs 3.2.2-1', fix: 'update-named-packages' },
  { id: 'patch-kernel-old', module: 'patching', type: 'EC2', title: 'Kernel is older than 60 days', severity: 'high', why: 'Kernel fixes need a restart and are often left behind.', expected: 'Kernel released in the last 60 days', found: 'Kernel is 94 days old', fix: 'patch-and-restart-in-window' },
  { id: 'ami-old', module: 'patching', type: 'EC2', title: 'Server image is older than 90 days', severity: 'low', why: 'A new server from this image starts with old packages.', expected: 'Image built in the last 90 days', found: 'Image is 131 days old', fix: 'replace-with-fresh-image' },
  { id: 'lambda-runtime-eol', module: 'patching', type: 'Lambda', title: 'Function runtime is past its end of life', severity: 'high', why: 'The runtime no longer gets security fixes.', expected: 'A supported runtime', found: 'A runtime past end of life', fix: 'update-function-runtime' },
  { id: 'image-base-old', module: 'patching', type: 'ECR', title: 'Container base image is older than 90 days', severity: 'medium', why: 'Old base images carry known problems into every build.', expected: 'Base image from the last 90 days', found: 'Base image is 180 days old', fix: 'rebuild-container-image' },
  { id: 'ec2-idle', module: 'cost', type: 'EC2', title: 'Server was idle for 14 days', severity: 'medium', why: 'It costs money every hour and does no work.', expected: 'CPU above 2% on some days', found: 'CPU below 2% for 14 days', fix: 'stop-idle-server' },
  { id: 'ebs-unattached', module: 'cost', type: 'EBS', title: 'Disk is not attached to a server', severity: 'low', why: 'An unattached disk is paid for and not used.', expected: 'Attached, or deleted after a snapshot', found: 'Unattached for 30 days', fix: 'snapshot-and-delete-disk' },
  { id: 'rds-oversized', module: 'cost', type: 'RDS', title: 'Database is larger than it needs', severity: 'low', why: 'A smaller size would do the same work.', expected: 'CPU above 20% at peak', found: 'CPU peak 6% in 30 days', fix: 'resize-database-in-window' },
  { id: 's3-no-lifecycle', module: 'cost', type: 'S3', title: 'Bucket has no lifecycle rule', severity: 'low', why: 'Old objects stay in the most expensive storage class for ever.', expected: 'At least one lifecycle rule', found: 'No lifecycle rule', fix: 'add-lifecycle-rule' },
  { id: 'lambda-over-memory', module: 'cost', type: 'Lambda', title: 'Function has more memory than it uses', severity: 'low', why: 'Memory is paid for on every call.', expected: 'Peak use above 60% of memory', found: 'Peak use 18% of memory', fix: 'resize-function-memory' },
  { id: 'alarm-missing-cpu', module: 'monitoring', type: 'EC2', title: 'Server has no CPU alarm', severity: 'medium', why: 'Nobody is told when this server is overloaded.', expected: 'One CPU alarm', found: 'No alarm', fix: 'add-standard-alarm' },
  { id: 'alarm-missing-storage', module: 'monitoring', type: 'RDS', title: 'Database has no free-storage alarm', severity: 'high', why: 'A full disk stops the database with no warning.', expected: 'One free-storage alarm', found: 'No alarm', fix: 'add-standard-alarm' },
  { id: 'backup-missing', module: 'monitoring', type: 'RDS', title: 'Database has no backup plan', severity: 'high', why: 'After a mistake there is nothing to restore.', expected: 'A daily backup, kept 7 days', found: 'No backup plan', fix: 'add-backup-plan' },
  { id: 'logs-kept-forever', module: 'monitoring', type: 'Lambda', title: 'Function logs are kept for ever', severity: 'low', why: 'Log storage grows without limit.', expected: 'Retention set (for example 90 days)', found: 'Never expire', fix: 'set-log-retention' },
  { id: 's3-no-logging', module: 'monitoring', type: 'S3', title: 'Bucket access logging is off', severity: 'low', why: 'There is no record of who read the bucket.', expected: 'Server access logging: on', found: 'Server access logging: off', fix: 'enable-bucket-logging' },
];

/** mulberry32: a small seeded random number generator, 0 <= n < 1. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OWNERS = ['Payments', 'Web', 'Data', 'Platform', 'Security'];
export const FINDING_COUNT = 12_000;

export function mockData(seed = 40) {
  const rnd = random(seed);
  const now = Date.parse(NOW);
  const iso = (ms: number) => new Date(ms).toISOString();

  const resources: Resource[] = [];
  for (const account of ACCOUNTS) {
    for (const [type, count] of Object.entries(TYPES)) {
      for (let n = 1; n <= count; n++) {
        resources.push({
          id: `res-${String(resources.length + 1).padStart(4, '0')}`,
          account_id: account.id, type,
          name: `${account.alias}-${type.toLowerCase()}-${String(n).padStart(3, '0')}`,
          region: rnd() < 0.85 ? 'ap-southeast-1' : 'us-east-1',
          owner: OWNERS[Math.floor(rnd() * OWNERS.length)],
        });
      }
    }
  }

  // Every (resource, rule) pair that can exist, shuffled, then the first 12,000.
  const pairs: [Resource, Rule][] = [];
  for (const r of resources) for (const rule of RULES) if (rule.type === r.type) pairs.push([r, rule]);
  for (let i = pairs.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pairs[i], pairs[j]] = [pairs[j], pairs[i]]; }

  const findings: Finding[] = pairs.slice(0, FINDING_COUNT).map(([r, rule], i) => {
    const sla = SLA_DAYS[rule.severity] * DAY;
    const roll = rnd();
    const status: Status = roll < 0.58 ? 'open' : roll < 0.88 ? 'fixed' : 'accepted';
    // Open findings are mostly young; some are late. Fixed ones were seen up to 90 days ago.
    const age = status === 'open' ? Math.floor(rnd() * rnd() * 60 * DAY) : Math.floor(rnd() * 90 * DAY);
    const first = now - age - Math.floor(rnd() * DAY);
    const fixed = status === 'fixed' ? Math.min(now - Math.floor(rnd() * DAY), first + Math.floor(rnd() * Math.min(age, 2 * sla))) : null;
    return {
      id: `F-${String(i + 1).padStart(5, '0')}`, module: rule.module, rule: rule.id, title: rule.title, severity: rule.severity, status,
      resource_id: r.id, first_seen: iso(first), due_at: iso(first + sla), fixed_at: fixed === null ? null : iso(fixed), revision: 1,
    };
  });

  return { now: NOW, people: PEOPLE, accounts: ACCOUNTS, resources, rules: RULES, findings };
}

export interface SeedRequest { id: string; requester: string; reason: string; created_at: string; items: { id: string; revision: number }[] }

/**
 * Three change requests that already wait for approval, so the first screen is not empty.
 * Load them after the findings: each item's finding gets the status "requested".
 */
export function seedRequests(data: ReturnType<typeof mockData>): SeedRequest[] {
  const now = Date.parse(data.now);
  const account = (alias: string) => data.accounts.find(a => a.alias === alias)!.id;
  const inAccount = new Map(data.resources.map(r => [r.id, r.account_id]));
  const pick = (rule: string, alias: string, count: number) => data.findings
    .filter(f => f.status === 'open' && f.rule === rule && inAccount.get(f.resource_id) === account(alias))
    .slice(0, count).map(f => ({ id: f.id, revision: f.revision }));
  return [
    { id: 'REQ-0001', requester: 'Asha Rao', reason: 'Close public access before the audit on Monday.', created_at: new Date(now - 50 * 3_600_000).toISOString(), items: pick('s3-public-block-off', 'payments-prod', 12) },
    { id: 'REQ-0002', requester: 'Ben Tan', reason: 'Sample advisory SAMPLE-2026-0012: patch the web servers.', created_at: new Date(now - 5 * 3_600_000).toISOString(), items: pick('patch-critical-missing', 'web-prod', 4) },
    { id: 'REQ-0003', requester: 'Asha Rao', reason: 'This database must not be public.', created_at: new Date(now - 1 * 3_600_000).toISOString(), items: pick('rds-public', 'data-prod', 1) },
  ];
}
