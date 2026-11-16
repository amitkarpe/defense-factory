// The proof fields of an Audit line (G41 M2): the old proof page's checks, on the console's detail.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Proof } from '../../../../../app/src/core/ledger.ts';
import { approvalWords, proofFields } from './proof.ts';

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
