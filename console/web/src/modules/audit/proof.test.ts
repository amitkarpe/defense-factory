// The proof fields of an Audit line (G41 M2): the old proof page's checks, on the console's detail. A patch install's
// proof is its own file (Goal 42, M3 slice 3.1: FUTURE row 56), and so is a rule fix's (M3 slice 3.2: row 57).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PatchProof, PatchState } from '../../../../../app/src/core/patching.ts';
import type { Proof } from '../../../../../app/src/core/ledger.ts';
import type { RuleProof, RuleRow } from '../../../../../app/src/core/rules.ts';
import { approvalWords, proofFields } from './proof.ts';
import { patchFields } from './proof-patch.ts';
import { rulesFields } from './proof-rules.ts';

const result = (server: string, status: 'fixed' | 'failed') =>
  ({
    server,
    pkg: 'rsync',
    fixedVersion: '3.4.1',
    status,
    note: status === 'fixed' ? 'checked' : 'did not install',
  }) as Proof['results'][number];

const target = (server: string, pkg = 'rsync') =>
  ({ server, pkg, fixedVersion: '3.4.1' }) as Proof['plan']['targets'][number];

test('a critical lab fix: both people, why it was critical, the clock, and every server fixed', () => {
  const proof = {
    plan: { files: ['critical-notice.csv'] },
    results: [result('lab-a', 'fixed'), result('lab-b', 'fixed')],
    finishedAt: '2026-11-14T10:00:00.000Z',
    openItems: [],
    mode: 'LAB',
    approval: 'TEST',
    approver: 'TEST approval by agent, as Ben Tan (Ops engineer)',
    secondApprover: 'TEST approval by agent, as Dev Kumar (Manager)',
    doer: 'AWS Systems Manager, fixed command',
    reviewer: 'Package read-back',
    critical: { why: ['rsync: CVE-2026-70458 is rated critical.'], receivedAt: '2026-11-14T08:00:00.000Z' },
    scanner: {
      state: 'agrees',
      at: '2026-11-14T10:20:00.000Z',
      note: 'The scanner agrees, 1200 seconds after the fix.',
    },
  } as unknown as Proof;
  const f = Object.fromEntries(proofFields(proof).map((x) => [x.label, x.value]));
  assert.equal(f['Proof'], '2 of 2 servers fixed and checked again.');
  assert.equal(f['First approval'], 'TEST approval by agent, as Ben Tan (Ops engineer)');
  assert.equal(f['Management approval'], 'TEST approval by agent, as Dev Kumar (Manager)');
  assert.equal(f['Done by'], 'AWS Systems Manager, fixed command');
  assert.equal(
    f['Critical'],
    'rsync: CVE-2026-70458 is rated critical. This fix was finished 2 hours after the notice arrived. The limit is 7 days.',
  );
  assert.equal(f['Second check'], 'The scanner agrees, 1200 seconds after the fix.');
  assert.equal(approvalWords('TEST'), 'Test approval by agent. Not a human approval.');
});

test('a fix that stopped: the server not fixed is named, and one approver is "Approved by"', () => {
  const proof = {
    plan: { files: ['lab-advisory.csv'] },
    results: [result('lab-a', 'fixed'), result('lab-a', 'failed')],
    finishedAt: '2026-11-14T10:00:00.000Z',
    openItems: [],
    approver: 'Ben Tan',
  } as unknown as Proof;
  const fields = proofFields(proof);
  assert.equal(fields[0].value, '0 of 1 server fixed and checked again.');
  assert.ok(fields.some((x) => x.label === 'Approved by'));
  assert.ok(fields.some((x) => x.label === 'Not fixed 1' && x.value.startsWith('lab-a: rsync.')));
});

test('what changed on each server: fixed, stopped, and a server of the plan with no result', () => {
  const proof = {
    plan: {
      files: ['lab-advisory.csv'],
      targets: [target('lab-a'), target('lab-b'), target('lab-c')],
    },
    results: [result('lab-a', 'fixed'), result('lab-b', 'failed')],
    finishedAt: '2026-11-14T10:00:00.000Z',
    openItems: [],
  } as unknown as Proof;
  const lines = proofFields(proof).filter((x) => x.label.startsWith('What changed on '));
  assert.deepEqual(lines, [
    { label: 'What changed on lab-a', value: 'Changed and checked' },
    { label: 'What changed on lab-b', value: 'Did not complete: did not install' },
    { label: 'What changed on lab-c', value: 'Not touched' },
  ]);
});

test('what changed on a server with a confirmed change and a fix that did not complete', () => {
  const proof = {
    plan: {
      files: ['lab-advisory.csv'],
      targets: [target('lab-a', 'curl-minimal'), target('lab-a', 'sudo'), target('lab-b', 'sudo')],
    },
    results: [
      {
        server: 'lab-a',
        pkg: 'curl-minimal',
        fixedVersion: '8.0.1',
        status: 'fixed',
        note: 'checked',
      },
      {
        server: 'lab-a',
        pkg: 'sudo',
        fixedVersion: '1.9.15',
        status: 'not-fixed',
        note: 'did not install',
      },
      {
        server: 'lab-b',
        pkg: 'sudo',
        fixedVersion: '1.9.15',
        status: 'not-started',
        note: 'Not touched, because the fix did not complete on lab-a.',
      },
    ],
    finishedAt: '2026-11-14T10:00:00.000Z',
    openItems: [],
  } as unknown as Proof;
  const lines = proofFields(proof).filter((x) => x.label.startsWith('What changed on '));
  assert.deepEqual(lines, [
    {
      label: 'What changed on lab-a',
      value: 'Changed and checked. Did not complete: did not install',
    },
    { label: 'What changed on lab-b', value: 'Not touched' },
  ]);
});

// ---------- the patch proof (Goal 42, M3 slice 3.1: FUTURE row 56) ----------

const patchState = (server: string, missing: number, restartPending: number): PatchState => ({
  server,
  operation: 'Install',
  at: '2026-11-14T10:10:00.000Z',
  missing,
  security: Math.min(missing, 2),
  installed: 40,
  restartPending,
  failed: 0,
});

const patchProof = (more: Partial<PatchProof> = {}): PatchProof => ({
  before: [patchState('lab-a', 98, 0), patchState('lab-b', 12, 1)],
  after: [patchState('lab-a', 0, 2), patchState('lab-b', 0, 0)],
  results: [
    { server: 'lab-a', status: 'installed', note: 'Patch Manager reports the install as done.' },
    { server: 'lab-b', status: 'installed', note: 'Patch Manager reports the install as done.' },
  ],
  restart: false,
  patches: 98,
  startedAt: '2026-11-14T10:00:00.000Z',
  finishedAt: '2026-11-14T10:20:00.000Z',
  approver: 'TEST approval by agent, as Mei Lin (Manager)',
  approval: 'TEST',
  doer: 'AWS Systems Manager, AWS document AWS-RunPatchBaseline',
  reviewer: 'Patch state read back from AWS Patch Manager',
  ...more,
});

const byLabel = (fields: { label: string; value: string }[]): Record<string, string> =>
  Object.fromEntries(fields.map((f) => [f.label, f.value]));

test('a patch proof: what the install did, the restart, the set, and every server before and after', () => {
  const f = byLabel(patchFields(patchProof()));
  const plural = 'Installed and read back on 2 servers; restart pending: lab-a.';
  assert.equal(f['Proof'], plural);
  assert.equal(f['Restart'], 'The servers were not allowed to restart.');
  assert.equal(f['Patches'], '98 patches in the approved set');
  assert.equal(
    f['Server lab-a'],
    'Missing before 98, after 0; waiting for a restart before 0, after 2. Result: installed.',
  );
  assert.equal(
    f['Server lab-b'],
    'Missing before 12, after 0; waiting for a restart before 1, after 0. Result: installed.',
  );
  assert.equal(f['Approved by'], 'TEST approval by agent, as Mei Lin (Manager)');
});

test('a patch proof of an install that was allowed to restart, and one that stopped on a server', () => {
  const restarted = byLabel(patchFields(patchProof({ restart: true, patches: 1 })));
  assert.equal(restarted['Restart'], 'The servers were allowed to restart after the install.');
  assert.equal(restarted['Patches'], '1 patch in the approved set');

  const stopped = patchProof({
    results: [
      { server: 'lab-a', status: 'installed', note: 'Patch Manager reports the install as done.' },
      { server: 'lab-b', status: 'failed', note: 'The install did not complete. It was not tried again.' },
    ],
  });
  const f = byLabel(patchFields(stopped));
  assert.equal(f['Proof'], 'Stopped. 1 of 2 servers patched; restart pending: lab-a.');
  assert.equal(
    f['Server lab-b'],
    'Missing before 12, after 0; waiting for a restart before 1, after 0. Result: failed.',
  );
});

test('a patch proof with a server that has no state before or after, and no result', () => {
  const proof = patchProof({
    before: [patchState('lab-a', 98, 0)],
    after: [patchState('lab-a', 0, 2), patchState('lab-c', 0, 0)],
    results: [{ server: 'lab-a', status: 'installed', note: '' }],
  });
  const f = byLabel(patchFields(proof));
  assert.equal(
    f['Server lab-c'],
    'Missing before not read, after 0; waiting for a restart before not read, after 0. Result: Not run.',
  );
  assert.ok(!('Server lab-b' in f), 'a server of no state and no result is not drawn');
});

// ---------- the rule fix's proof (Goal 42, M3 slice 3.2: FUTURE row 57) ----------

const ruleRow = (rule: string, resource: string, after: RuleRow['after'], picked = false): RuleRow => ({
  rule,
  title: 'S3 buckets have versioning turned on',
  severity: 'medium',
  resource,
  before: 'FAIL',
  after,
  picked,
});

const ruleProof = (more: Partial<RuleProof> = {}): RuleProof => ({
  results: [
    { fix: 'bucket-versioning', resource: 'sample-lab-bucket-a', status: 'fixed', note: '' },
    { fix: 'bucket-versioning', resource: 'sample-lab-bucket-b', status: 'fixed', note: '' },
  ],
  rows: [
    ruleRow('s3_bucket_object_versioning', 'sample-lab-bucket-a', 'PASS', true),
    ruleRow('s3_bucket_versioning_b', 'sample-lab-bucket-b', 'PASS', true),
    ruleRow('ec2_instance_detailed_monitoring_enabled', 'sample-server-a', 'FAIL'),
  ],
  startedAt: '2026-11-14T10:00:00.000Z',
  finishedAt: '2026-11-14T10:05:00.000Z',
  approver: 'TEST approval by agent, as Mei Lin (Manager)',
  approval: 'TEST',
  doer: 'AWS Systems Manager, fixed command',
  reviewer: 'Rule checked again by Prowler',
  ...more,
});

test('a rule fix’s proof: the job’s note, one row per finding before and after, the picked rows, the approver', () => {
  const fields = rulesFields(ruleProof());
  const f = byLabel(fields);
  // The note of the job: how many fixes on how many resources were made, and that Prowler checked again.
  assert.match(
    f['Proof'],
    /^2 fixes on 2 resources made\. Prowler checked again: 2 of 2 approved findings pass now\./,
  );
  // One field per finding: its rule, the resource, PASS or FAIL before and after, and whether it was picked.
  assert.equal(
    f['Finding 1'],
    'S3 buckets have versioning turned on (s3_bucket_object_versioning) on sample-lab-bucket-a: FAIL before, PASS after. Picked for a fix.',
  );
  assert.equal(
    f['Finding 3'],
    'S3 buckets have versioning turned on (ec2_instance_detailed_monitoring_enabled) on sample-server-a: FAIL before, FAIL after.',
  );
  assert.equal(f['Picked'], '2 of 3 findings picked for a fix');
  assert.equal(f['Approved by'], 'TEST approval by agent, as Mei Lin (Manager)');
});

test('a rule fix’s proof: a finding the new check did not list, and one for a person, are not proof', () => {
  const proof = ruleProof({
    rows: [
      ruleRow('s3_bucket_object_versioning', 'sample-lab-bucket-a', 'gone', true),
      ruleRow('s3_bucket_public_access', 'sample-other-bucket-1', 'manual'),
    ],
    approver: '',
  });
  const fields = rulesFields(proof);
  const f = byLabel(fields);
  assert.equal(
    f['Finding 1'],
    'S3 buckets have versioning turned on (s3_bucket_object_versioning) on sample-lab-bucket-a: FAIL before, not seen in the new check after. Picked for a fix.',
  );
  assert.equal(
    f['Finding 2'],
    'S3 buckets have versioning turned on (s3_bucket_public_access) on sample-other-bucket-1: FAIL before, MANUAL, a person looks after.',
  );
  assert.ok(!('Approved by' in f), 'a proof with no approver names nobody');
});

test('a rule fix’s proof with no rows draws no finding and no picked count', () => {
  const f = byLabel(rulesFields(ruleProof({ rows: [] })));
  assert.ok(!Object.keys(f).some((label) => label.startsWith('Finding')));
  assert.ok(!('Picked' in f));
  assert.match(f['Proof'], /Prowler checked again/);
});
