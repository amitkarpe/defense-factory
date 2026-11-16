// The proof fields of an Audit line (G41 M2): the old proof page's checks, on the console's detail. A patch install's
// proof is its own file (Goal 42, M3 slice 3.1: FUTURE row 56), and so is a rule fix's (M3 slice 3.2: row 57), an
// image's (M3 slice 3.3: row 58), a tidy-up's (M3 slice 3.4: row 59), a container rebuild's (M3 slice 3.5: row 61) and
// a function fix's (M3 slice 3.6: row 61).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  ContainerProof,
  ImageProof as ContainerImageProof,
  PackageRow,
} from '../../../../../app/src/core/containers.ts';
import type { FnProof, FunctionProof, LibRow, RuntimeRow } from '../../../../../app/src/core/functions.ts';
import type { TidyProof, TidyResult } from '../../../../../app/src/core/costs.ts';
import type { ImageMade, ImageProof, ServerImage } from '../../../../../app/src/core/images.ts';
import type { PatchProof, PatchState } from '../../../../../app/src/core/patching.ts';
import type { Proof } from '../../../../../app/src/core/ledger.ts';
import type { RuleProof, RuleRow } from '../../../../../app/src/core/rules.ts';
import { time } from '../../kernel/ui/format.ts';
import { approvalWords, proofFields } from './proof.ts';
import { imageFields, madeFields } from './proof-image.ts';
import { patchFields } from './proof-patch.ts';
import { rulesFields } from './proof-rules.ts';
import { tidyFields } from './proof-tidy.ts';
import { containersFields } from './proof-containers.ts';
import { functionsFields } from './proof-functions.ts';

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

// ---------- the image proof and the made image (Goal 42, M3 slice 3.3: FUTURE row 58) ----------

const IMAGE = 'defense-factory-image-20261111-031500';

const serverImage = (server: string, image: string, patch?: PatchState): ServerImage => ({
  server,
  image,
  ...(patch ? { patch } : {}),
});

const imageProof = (more: Partial<ImageProof> = {}): ImageProof => ({
  kind: 'replace',
  image: IMAGE,
  results: [
    { server: 'lab-a', from: 'base image', to: IMAGE, status: 'replaced', note: '' },
    { server: 'lab-b', from: 'base image', to: IMAGE, status: 'replaced', note: '' },
  ],
  before: [
    serverImage('lab-a', 'base image', patchState('lab-a', 98, 0)),
    serverImage('lab-b', 'base image', patchState('lab-b', 12, 1)),
  ],
  after: [
    serverImage('lab-a', IMAGE, patchState('lab-a', 0, 2)),
    serverImage('lab-b', IMAGE, patchState('lab-b', 0, 0)),
  ],
  startedAt: '2026-11-14T10:00:00.000Z',
  finishedAt: '2026-11-14T10:20:00.000Z',
  approver: 'TEST approval by agent, as Mei Lin (Manager)',
  approval: 'TEST',
  doer: 'AWS Systems Manager, copy command',
  reviewer: 'Patch state read back from AWS Patch Manager',
  ...more,
});

test('an image replace’s proof: how it ended, the approved image, and every server before and after', () => {
  const f = byLabel(imageFields(imageProof()));
  assert.equal(f['Proof'], 'Replaced and checked 2 servers, one at a time.');
  assert.equal(f['Approved image'], IMAGE);
  assert.equal(
    f['Server lab-a'],
    `Image before Base image, after ${IMAGE}; missing before 98, after 0; waiting for a restart before 0, after 2. Result: replaced.`,
  );
  assert.equal(
    f['Server lab-b'],
    `Image before Base image, after ${IMAGE}; missing before 12, after 0; waiting for a restart before 1, after 0. Result: replaced.`,
  );
  assert.equal(f['Approved by'], 'TEST approval by agent, as Mei Lin (Manager)');
});

test('a roll-back’s proof names the image it went back to, and a replace that stopped says which server', () => {
  const back = byLabel(
    imageFields(
      imageProof({
        kind: 'roll-back',
        image: 'base image',
        results: [{ server: 'lab-a', from: IMAGE, to: 'base image', status: 'replaced', note: '' }],
        before: [serverImage('lab-a', IMAGE, patchState('lab-a', 0, 2))],
        after: [serverImage('lab-a', 'base image', patchState('lab-a', 3, 0))],
      }),
    ),
  );
  assert.equal(back['Proof'], 'Rolled back and checked 1 server, one at a time.');
  assert.equal(back['Back to'], 'Base image');
  assert.equal(
    back['Server lab-a'],
    'Image before defense-factory-image-20261111-031500, after Base image; missing before 0, after 3; waiting for a restart before 2, after 0. Result: replaced.',
  );

  const stopped = byLabel(
    imageFields(
      imageProof({
        results: [
          { server: 'lab-a', from: 'base image', to: IMAGE, status: 'replaced', note: '' },
          { server: 'lab-b', from: 'base image', to: IMAGE, status: 'failed', note: 'did not start' },
        ],
      }),
    ),
  );
  assert.equal(stopped['Proof'], 'Stopped. 1 of 2 servers replaced; lab-b needs a look.');
  assert.equal(
    stopped['Server lab-b'],
    `Image before Base image, after ${IMAGE}; missing before 12, after 0; waiting for a restart before 1, after 0. Result: failed.`,
  );
});

test('an image proof with a server that has no patch state, or no row after it', () => {
  const proof = imageProof({
    results: [{ server: 'lab-c', from: 'base image', to: IMAGE, status: 'replaced', note: '' }],
    before: [serverImage('lab-a', 'base image')],
    after: [],
  });
  const f = byLabel(imageFields(proof));
  assert.equal(
    f['Server lab-c'],
    `Image before Base image, after ${IMAGE}; missing before not read, after not read; waiting for a restart before not read, after not read. Result: replaced.`,
  );
  assert.equal(
    f['Server lab-a'],
    'Image before Base image, after ?; missing before not read, after not read; waiting for a restart before not read, after not read. Result: Not run.',
  );
});

test('a made image’s proof: the image, whether it is available, the builder online again, and the time', () => {
  const made: ImageMade = {
    image: IMAGE,
    ok: true,
    online: true,
    finishedAt: '2026-11-14T10:20:00.000Z',
  };
  const f = byLabel(madeFields(made, time));
  assert.equal(f['Image'], IMAGE);
  assert.equal(f['Available'], 'Yes');
  assert.equal(f['Builder online again'], 'Yes');
  assert.equal(f['Finished'], time(made.finishedAt));
});

test('a made image’s proof: an image that was not made, and a builder that did not come back', () => {
  const f = byLabel(
    madeFields({ image: IMAGE, ok: false, online: false, finishedAt: '2026-11-14T10:20:00.000Z' }, time),
  );
  assert.equal(f['Available'], 'No');
  assert.equal(f['Builder online again'], 'No');
});

// ---------- the tidy-up's proof (Goal 42, M3 slice 3.4: FUTURE row 59) ----------

const tidyResult = (
  kind: TidyResult['kind'],
  name: string,
  monthly: number,
  status: TidyResult['status'] = 'deleted',
): TidyResult => ({
  kind,
  name,
  monthly,
  status,
  note: '',
});

const tidyProof = (more: Partial<TidyProof> = {}): TidyProof => ({
  results: [
    tidyResult('disk', 'sample-lab-leftover-disk', 0.1),
    tidyResult('snapshot', 'sample-lab-leftover-snapshot', 0.05),
  ],
  left: 0,
  startedAt: '2026-11-14T10:00:00.000Z',
  finishedAt: '2026-11-14T10:05:00.000Z',
  approver: 'TEST approval by agent, as Mei Lin (Manager)',
  approval: 'TEST',
  doer: 'AWS Systems Manager, delete command',
  reviewer: 'AWS read back',
  ...more,
});

test('a tidy-up’s proof: one row per leftover, the read-back, the saved money and the approver', () => {
  const f = byLabel(tidyFields(tidyProof()));
  // One row for each leftover: its kind, its name, and that it was deleted.
  assert.equal(f['Leftover 1'], 'disk sample-lab-leftover-disk: deleted.');
  assert.equal(f['Leftover 2'], 'snapshot sample-lab-leftover-snapshot: deleted.');
  assert.equal(f['Read back'], 'Still there after the read-back: 0');
  // The same number the line states, from the rows' own monthly money.
  assert.equal(f['Saves'], 'Saves up to USD 0.15 a month');
  assert.equal(f['Approved by'], 'TEST approval by agent, as Mei Lin (Manager)');
});

test('a tidy-up that stopped: a row that was not deleted, what AWS still holds, and less money saved', () => {
  const f = byLabel(
    tidyFields(
      tidyProof({
        results: [
          tidyResult('disk', 'sample-lab-leftover-disk', 0.1),
          tidyResult('snapshot', 'sample-lab-leftover-snapshot', 0.05, 'failed'),
        ],
        left: 1,
        approver: '',
      }),
    ),
  );
  assert.equal(f['Leftover 2'], 'snapshot sample-lab-leftover-snapshot: failed.');
  assert.equal(f['Read back'], 'Still there after the read-back: 1');
  assert.equal(f['Saves'], 'Saves up to USD 0.10 a month');
  assert.ok(!('Approved by' in f), 'a proof with no approver names nobody');
});

// ---------- the container rebuild's proof (Goal 42, M3 slice 3.5: FUTURE row 61) ----------

const packageRow = (
  name: string,
  was: string,
  now: string,
  trivy: string,
  alas: string,
  state: PackageRow['state'],
): PackageRow => ({ name, was, now, trivy, alas, state });

const containerImage = (more: Partial<ContainerImageProof> = {}): ContainerImageProof => ({
  tag: 'sample-a-old',
  newTag: 'sample-a-old-on-2023.12.20261109.0',
  base: '2023.12.20261109.0',
  oldDigest: '5a3c1e9d2b40',
  newDigest: '5a3c1efeeeee',
  before: 34,
  after: 0,
  scanned: true,
  baseNow: 'Amazon Linux 2023.12.20261109',
  baseOk: true,
  rows: [
    packageRow('sample-openssl-libs', '3.0.1-1', '3.0.9-1', '3.0.9-1', '3.0.9-1', 'fixed'),
    packageRow('sample-glibc', '2.34-1', '', '2.34-3', '2.34-3', 'gone'),
  ],
  feed: 'Sample advisory data. Nothing real ran.',
  ...more,
});

const containerProof = (more: Partial<ContainerProof> = {}): ContainerProof => ({
  results: [
    {
      tag: 'sample-a-old',
      newTag: 'sample-a-old-on-2023.12.20261109.0',
      status: 'rebuilt',
      note: 'sample-a-old-on-2023.12.20261109.0 is in the sample repo.',
    },
  ],
  images: [containerImage()],
  startedAt: '2026-11-14T10:00:00.000Z',
  finishedAt: '2026-11-14T10:20:00.000Z',
  approver: 'TEST approval by agent, as Mei Lin (Manager)',
  approval: 'TEST',
  doer: 'Docker',
  reviewer: 'Trivy and the Amazon Linux advisories',
  ...more,
});

test('a container rebuild’s proof: one field per image and one per library, before and after in both sources', () => {
  const fields = containersFields(containerProof());
  // The approver is first: a long list of libraries must not push the name out of sight.
  assert.equal(fields[0].label, 'Approved by');
  const f = byLabel(fields);
  assert.equal(
    f['Image sample-a-old'],
    'New tag sample-a-old-on-2023.12.20261109.0; result rebuilt; scanned: Yes; known vulnerabilities before 34, after 0.',
  );
  // One field for each library: what it was, what it is now, and the version each source names.
  assert.equal(
    f['Library 1'],
    'sample-openssl-libs: was 3.0.1-1, now 3.0.9-1; Trivy 3.0.9-1, advisories 3.0.9-1; fixed.',
  );
  // A library that is not in the new image any more: its state says that it is not proof.
  assert.equal(f['Library 2'], 'sample-glibc: was 2.34-1, now none; Trivy 2.34-3, advisories 2.34-3; gone.');
  assert.equal(f['Approved by'], 'TEST approval by agent, as Mei Lin (Manager)');
});

test('a container rebuild that stopped: each image names its own result, or that it did not run', () => {
  const f = byLabel(
    containersFields(
      containerProof({
        results: [
          {
            tag: 'sample-a-old',
            newTag: 'sample-a-old-on-2023.12.20261109.0',
            status: 'failed',
            note: 'The push failed.',
          },
        ],
        images: [
          containerImage(),
          containerImage({
            tag: 'sample-b-old',
            newTag: 'sample-b-old-on-2023.12.20261109.0',
            scanned: false,
            baseOk: false,
            after: 34,
            rows: [],
          }),
        ],
      }),
    ),
  );
  assert.equal(
    f['Image sample-a-old'],
    'New tag sample-a-old-on-2023.12.20261109.0; result failed; scanned: Yes; known vulnerabilities before 34, after 0.',
  );
  assert.equal(
    f['Image sample-b-old'],
    'New tag sample-b-old-on-2023.12.20261109.0; result not run; scanned: No; known vulnerabilities before 34, after 34.',
  );
});

test('a very long container proof stops at 50 library rows and says how many are left', () => {
  const rows = (n: number): PackageRow[] =>
    Array.from({ length: n }, (_, i) =>
      packageRow(`sample-library-${i + 1}`, '1.0-1', '1.0-2', '1.0-2', '1.0-2', 'fixed'),
    );
  const f = byLabel(
    containersFields(
      containerProof({
        images: [
          containerImage({ rows: rows(52) }),
          containerImage({
            tag: 'sample-b-old',
            newTag: 'sample-b-old-on-2023.12.20261109.0',
            rows: rows(3),
          }),
        ],
      }),
    ),
  );
  assert.equal(
    f['Library 50'],
    'sample-library-50: was 1.0-1, now 1.0-2; Trivy 1.0-2, advisories 1.0-2; fixed.',
  );
  assert.ok(!('Library 51' in f), 'a proof of 55 rows stops at 50');
  assert.ok(!('Image sample-b-old' in f), 'an image with no row under it is not drawn');
  assert.equal(f['More rows'], '5 more rows');
});

const libRow = (
  name: string,
  was: string,
  now: string,
  inside: string,
  trivy: string,
  osv: string,
  state: LibRow['state'],
): LibRow => ({ name, was, now, inside, trivy, osv, ids: ['SAMPLE-CVE-21'], state });

const runtimeRow = (more: Partial<RuntimeRow> = {}): RuntimeRow => ({
  was: 'python3.8',
  now: 'python3.13',
  inside: '3.13',
  to: 'python3.13',
  state: 'fixed',
  ...more,
});

const fnProof = (more: Partial<FnProof> = {}): FnProof => ({
  name: 'sample-fn-old-library',
  oldSha: 'a1b2c3d4e5f6',
  newSha: 'a1b2c3ffffff',
  scanned: true,
  invoked: true,
  osvOk: true,
  libs: [libRow('urllib3', '1.26.4', '1.26.19', '1.26.19', '1.26.19', '1.26.19', 'fixed')],
  left: 0,
  feed: 'Sample advisory data. Nothing real ran.',
  ...more,
});

const functionProof = (more: Partial<FunctionProof> = {}): FunctionProof => ({
  results: [
    { name: 'sample-fn-old-runtime', status: 'done', note: 'Changed and read back.' },
    { name: 'sample-fn-old-library', status: 'done', note: 'Changed and read back.' },
  ],
  functions: [fnProof({ name: 'sample-fn-old-runtime', libs: [], runtime: runtimeRow() }), fnProof()],
  startedAt: '2026-11-14T10:00:00.000Z',
  finishedAt: '2026-11-14T10:20:00.000Z',
  approver: 'TEST approval by agent, as Mei Lin (Manager)',
  approval: 'TEST',
  doer: 'AWS Lambda',
  reviewer: 'Trivy and OSV',
  ...more,
});

test('a function fix’s proof: one field per function and one per library, the function’s own version too', () => {
  const fields = functionsFields(functionProof());
  // The approver is first: a long list of libraries must not push the name out of sight.
  assert.equal(fields[0].label, 'Approved by');
  const f = byLabel(fields);
  assert.equal(
    f['Function sample-fn-old-runtime'],
    'Result fixed; runtime was python3.8, AWS says python3.13, the function says it runs Python 3.13; the runtime is fixed; scanned: Yes; run: Yes; libraries judged: Yes; known vulnerabilities left 0.',
  );
  // A function that only had a library: no runtime row, so the proof says that the runtime was not changed.
  assert.equal(
    f['Function sample-fn-old-library'],
    'Result fixed; no runtime change; scanned: Yes; run: Yes; libraries judged: Yes; known vulnerabilities left 0.',
  );
  // One field for each library: what it was, what it is now, what the function says, and both sources' fixed version.
  assert.equal(
    f['Library 1'],
    'urllib3: was 1.26.4, now 1.26.19, the function says 1.26.19; Trivy fixed in 1.26.19, OSV fixed in 1.26.19; fixed.',
  );
  assert.equal(f['Approved by'], 'TEST approval by agent, as Mei Lin (Manager)');
});

test('a function fix that stopped: the result, an unread runtime and OSV’s missing answer are all named', () => {
  const f = byLabel(
    functionsFields(
      functionProof({
        results: [
          { name: 'sample-fn-old-runtime', status: 'failed', note: 'The runtime update was refused.' },
          { name: 'sample-fn-old-library', status: 'done', note: 'Changed and read back.' },
        ],
        functions: [
          fnProof({
            name: 'sample-fn-old-runtime',
            libs: [],
            invoked: false,
            runtime: runtimeRow({ now: '', inside: '', state: 'unread' }),
          }),
          fnProof({ osvOk: false }),
        ],
      }),
    ),
  );
  assert.equal(
    f['Function sample-fn-old-runtime'],
    'Result not fixed; runtime was python3.8, AWS says none, the function says it runs Python none; the runtime is not read; scanned: Yes; run: No; libraries judged: Yes; known vulnerabilities left 0.',
  );
  // OSV did not answer, so a write that went through is "changed, not proven".
  assert.equal(
    f['Function sample-fn-old-library'],
    'Result changed, not proven; no runtime change; scanned: Yes; run: Yes; libraries judged: No; known vulnerabilities left 0.',
  );
});

// Goal 42, M3 slice 3.7 (FUTURE row 63): a fix over several servers lists its batches on its Audit line in the old
// proof page's words, in order, with a health check after each one.
test('a fleet fix lists its batches in order, with each server and a health check after each', () => {
  const proof = {
    plan: { files: ['fleet-batches-notice.csv'], targets: [target('lab-a'), target('lab-b')] },
    results: [result('lab-a', 'fixed'), result('lab-b', 'fixed')],
    finishedAt: '2026-11-14T10:00:00.000Z',
    openItems: [],
    batches: [
      { servers: ['lab-a'], state: 'healthy', note: 'It restarts once.' },
      { servers: ['lab-c', 'lab-b'], state: 'unhealthy', note: '', sick: ['lab-c'] },
      { servers: ['lab-d'], state: 'not-started', note: '' },
    ],
  } as unknown as Proof;
  const fields = proofFields(proof);
  assert.deepEqual(
    fields.filter((x) => x.label.startsWith('Batch ')),
    [
      { label: 'Batch 1', value: 'lab-a: ✅ Fixed, healthy.' },
      // A batch that was not healthy names the server that was sick, then the servers that passed it.
      { label: 'Batch 2', value: 'lab-c: ⚠️ Fixed, but not healthy. lab-b: ✅ Fixed, healthy.' },
      { label: 'Batch 3', value: 'lab-d: ⏸️ Not started.' },
    ],
  );
  assert.deepEqual(
    fields.find((x) => x.label === 'Health check'),
    {
      label: 'Health check',
      value: 'After each batch.',
    },
  );
});

test('a fix on one server in one batch draws no batch list', () => {
  const proof = {
    plan: { files: ['lab-advisory.csv'] },
    results: [result('lab-a', 'fixed')],
    finishedAt: '2026-11-14T10:00:00.000Z',
    openItems: [],
    batches: [{ servers: ['lab-a'], state: 'healthy', note: '' }],
  } as unknown as Proof;
  const labels = proofFields(proof).map((x) => x.label);
  assert.ok(!labels.some((l) => l.startsWith('Batch ')));
  assert.ok(!labels.includes('Health check'));
});

test('a very long function proof stops at 50 library rows and says how many are left', () => {
  const rows = (n: number): LibRow[] =>
    Array.from({ length: n }, (_, i) =>
      libRow(`sample-library-${i + 1}`, '1.0.1', '1.0.2', '1.0.2', '1.0.2', '1.0.2', 'fixed'),
    );
  const f = byLabel(
    functionsFields(
      functionProof({
        functions: [
          fnProof({ name: 'sample-fn-a', libs: rows(52) }),
          fnProof({ name: 'sample-fn-b', libs: rows(3), runtime: runtimeRow() }),
        ],
      }),
    ),
  );
  assert.equal(
    f['Library 50'],
    'sample-library-50: was 1.0.1, now 1.0.2, the function says 1.0.2; Trivy fixed in 1.0.2, OSV fixed in 1.0.2; fixed.',
  );
  assert.ok(!('Library 51' in f), 'a proof of 55 rows stops at 50');
  assert.ok(!('Function sample-fn-b' in f), 'a function with no library row under it is not drawn');
  assert.equal(f['More rows'], '5 more rows');
});
