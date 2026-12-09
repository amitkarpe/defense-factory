// Goal J M3 (#561): the words of "Where it listens". A server that was not read is never "nothing listens"; an unknown owner is counted;
// the limits sentence is always last; no line says reachable, safe or exploitable.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exposureFromRun } from '../../../../../app/src/core/exposure.ts';
import { sampleOps } from '../../../../../app/src/sampleOps.ts';
import { LIBRARY_NOTE, listenFact, listenLines } from './exposure.ts';

test('the sample: one server read, one not read, the limits last', () => {
  const lines = listenLines(
    'sample-openssl',
    ['sample-server-a', 'sample-server-b'],
    sampleOps.listeners(),
  ).map((l) => l.text);
  // Goal X (#613): each line with the network rules read also says what they show for its port.
  assert.ok(
    lines.some((l) =>
      l.startsWith(
        'sample-server-a: sample-proxy: port 443 (tcp), all addresses. The network rules let the whole internet reach tcp 443',
      ),
    ),
  );
  assert.ok(
    lines.some((l) =>
      l.startsWith(
        'sample-server-a: sample-proxy: port 8443 (tcp), this machine only. tcp 8443 listens on this machine only',
      ),
    ),
  );
  assert.ok(lines.some((l) => l.startsWith('sample-server-b: Not read:')));
  assert.ok(!lines.some((l) => l.startsWith('sample-server-b: no listening')));
  assert.match(lines.at(-1)!, /^The server's own socket table was read\. Only AWS network rules were read/);
  for (const l of lines) assert.doesNotMatch(l, /\b(is|are) (reachable|exploitable|safe)\b/);
});

test('a package with no listener says so, and counts the unknown owners', () => {
  const out = [`tcp LISTEN 0 128 0.0.0.0:8080 0.0.0.0:* users:(("python3",pid=2,fd=3))`, 'END 1'].join('\n');
  const one = exposureFromRun('srv', { status: 'Success', output: out });
  const lines = listenLines('openssh-server', ['srv'], { servers: [one], limits: 'LIMITS' }).map(
    (l) => l.text,
  );
  assert.match(lines[0], /^srv: no listening program of the package openssh-server was found/);
  assert.match(lines[0], /1 listener of this server has an unknown owner/);
  assert.equal(lines.at(-1), 'LIMITS');
});

test('a server missing from the answer is not read, never empty', () => {
  const lines = listenLines('x', ['gone'], { servers: [], limits: 'L' }).map((l) => l.text);
  assert.equal(lines[0], 'gone: not read (this server gave no answer).');
});

test('the sample: a server answers the same whichever servers were asked for (Codex P2 round 2 on #564)', () => {
  const both = sampleOps.listeners().servers;
  const onlyB = sampleOps.listeners(['sample-server-b']).servers;
  assert.deepEqual(
    onlyB.map((s) => [s.name, s.read]),
    [['sample-server-b', false]],
  );
  assert.deepEqual(
    onlyB[0],
    both.find((s) => s.name === 'sample-server-b'),
  );
});

test('the library note is always there, before the limits (Codex P1 on #564)', () => {
  const lines = listenLines('openssl-libs', [], { servers: [], limits: 'LIMITS' }).map((l) => l.text);
  assert.deepEqual(lines, [LIBRARY_NOTE, 'LIMITS']);
  assert.match(LIBRARY_NOTE, /load this package as a library/);
  assert.match(LIBRARY_NOTE, /does not mean nothing uses it/);
});

test('the score card fact: what listens, what was not read, and never "nothing blocks it"', () => {
  const fact = listenFact('sample-openssl', ['sample-server-a', 'sample-server-b'], sampleOps.listeners());
  assert.match(fact, /^AWS network rules, read \d+ \w+ \d{4} \(SGT\), for IPv4 only\./);
  assert.match(
    fact,
    /sample-server-a: sample-proxy: port 443 \(tcp\), all addresses\. The network rules let the whole internet reach tcp 443/,
  );
  assert.match(fact, /A firewall on the server, a load balancer and IPv6 are not known\.$/);
  assert.doesNotMatch(fact, /exploitable|\bsafe\b/);
  // With no network rules read (an older bridge, or every read failed), the old words stand.
  const none = {
    servers: sampleOps
      .listeners()
      .servers.map((s) =>
        s.read ? { ...s, net: { groups: [], rules: null, publicIp: null, route: null, nacl: null } } : s,
      ),
  };
  assert.match(
    listenFact('sample-openssl', ['sample-server-a'], none),
    /^What blocks it is not known\. Listening/,
  );
  assert.match(fact, /sample-server-b: not read\./);
  assert.match(listenFact('x', ['gone'], { servers: [] }), /gone: not read\./);
});
