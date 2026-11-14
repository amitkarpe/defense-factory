// The rule "one revision on screen" (docs/foundation/M1.md, section 5.3), without a browser.
// The source here answers when the test says so, so the test decides which answer is late.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GridCache, KEEP_PAGES, type Answer } from './cache.ts';

type Row = { id: string };
interface Ask {
  page: number;
  size: number;
  answer(rev: string, total?: number): Promise<void>;
  fail(words: string): Promise<void>;
}
/** A source that keeps every question until the test answers it. */
function source() {
  const asks: Ask[] = [];
  const tick = () => new Promise<void>((done) => setImmediate(done));
  const load = (page: number, size: number) =>
    new Promise<Answer<Row>>((resolve, reject) => {
      asks.push({
        page,
        size,
        answer: async (rev, total = 1000) => {
          const from = page * size;
          const count = Math.max(0, Math.min(size, total - from));
          const data = Array.from({ length: count }, (_, i) => ({ id: `${rev}-${from + i}` }));
          resolve({ data, total, rev, asOf: `time-${rev}` });
          await tick();
        },
        fail: async (words) => {
          reject(new Error(words));
          await tick();
        },
      });
    });
  return { asks, load };
}
const id = (cache: GridCache<Row>, index: number): string => {
  const cell = cache.cell(index);
  return cell.state === 'ready' ? cell.row.id : cell.state;
};

/** A source whose rows keep their id and change their words: one line of the log that a later step fills in. */
function live() {
  const asks: Ask[] = [];
  const tick = () => new Promise<void>((done) => setImmediate(done));
  const load = (page: number, size: number) =>
    new Promise<Answer<Row & { text: string }>>((resolve, reject) => {
      asks.push({
        page,
        size,
        answer: async (rev, total = 1000) => {
          const from = page * size;
          const count = Math.max(0, Math.min(size, total - from));
          const data = Array.from({ length: count }, (_, i) => ({ id: `row-${from + i}`, text: rev }));
          resolve({ data, total, rev, asOf: `time-${rev}` });
          await tick();
        },
        fail: async (words) => {
          reject(new Error(words));
          await tick();
        },
      });
    });
  return { asks, load };
}

test('the rows in view are asked for by page, once', async () => {
  const s = source();
  const cache = new GridCache(s.load, 100);
  cache.want(0, 30);
  cache.want(0, 30);
  assert.deepEqual(
    s.asks.map((a) => [a.page, a.size]),
    [[0, 100]],
  );
  assert.equal(id(cache, 5), 'loading');
  await s.asks[0].answer('r1');
  assert.equal(id(cache, 5), 'r1-5');
  assert.deepEqual([cache.rev, cache.total, cache.asOf], ['r1', 1000, 'time-r1']);

  // A view that lies on a page border asks for both pages (G1).
  cache.want(180, 220);
  assert.deepEqual(
    s.asks.slice(1).map((a) => a.page),
    [1, 2],
  );
  // The view never asks past the end of the list.
  cache.want(990, 1200);
  assert.deepEqual(
    s.asks.slice(3).map((a) => a.page),
    [9],
  );
});

test('an answer with another revision drops the whole cache, and the pages in view are asked again', async () => {
  const s = source();
  const cache = new GridCache(s.load, 100);
  cache.want(0, 150);
  await s.asks[0].answer('r1');
  await s.asks[1].answer('r1');
  assert.equal(id(cache, 120), 'r1-120');

  cache.want(150, 250);
  await s.asks[2].answer('r2'); // page 2 comes from a changed source
  assert.equal(cache.rev, null, 'the revision is not known until an answer asked after the drop arrives');
  assert.equal(cache.updates, 1);
  for (const index of [0, 120, 160, 240]) assert.equal(id(cache, index), 'loading', `row ${index}`);
  // Only the pages in view are asked again: 1 and 2, not 0.
  assert.deepEqual(
    s.asks.slice(3).map((a) => a.page),
    [1, 2],
  );
  await s.asks[3].answer('r2');
  await s.asks[4].answer('r2');
  assert.equal(id(cache, 160), 'r2-160');
  assert.equal(id(cache, 240), 'r2-240');
  assert.equal(cache.rev, 'r2');
});

test('G7: a late answer of the old revision is thrown away, also when it is the first to arrive after the drop', async () => {
  const s = source();
  const cache = new GridCache(s.load, 100);
  cache.want(0, 250); // pages 0, 1, 2 are on their way
  const [p0, p1, p2] = s.asks;
  await p0.answer('r1');
  await p1.answer('r2'); // the source changed: drop. p2 was asked before the drop and is still on its way
  assert.equal(cache.updates, 1);
  const again = s.asks.slice(3);
  assert.deepEqual(
    again.map((a) => a.page),
    [0, 1, 2],
  );

  await p2.answer('r1'); // late, old revision
  assert.equal(id(cache, 210), 'loading', 'the late old rows are not shown');
  assert.equal(cache.rev, null, 'and the old revision does not come back');
  assert.equal(cache.updates, 1);

  // The source changes AGAIN while the new pages are on their way.
  await again[0].answer('r2');
  await again[1].answer('r3');
  assert.equal(cache.updates, 2);
  assert.equal(id(cache, 0), 'loading', 'rows of r2 and r3 are never one list');
  await again[2].answer('r2'); // late again
  assert.equal(id(cache, 210), 'loading');
  for (const ask of s.asks.slice(6)) await ask.answer('r3');
  assert.deepEqual([id(cache, 0), id(cache, 110), id(cache, 210)], ['r3-0', 'r3-110', 'r3-210']);
  assert.equal(cache.rev, 'r3');
});

test('a late answer with the SAME revision name as before the drop is thrown away too', async () => {
  // The answer was asked before the drop. What it says about the revision does not matter.
  const s = source();
  const cache = new GridCache(s.load, 100);
  cache.want(0, 150);
  const [p0, p1] = s.asks;
  await p0.answer('r2'); // first answer: r2
  cache.want(200, 250);
  await s.asks[2].answer('r3'); // drop; p1 is still on its way
  await p1.answer('r3'); // it names the new revision, and it is still an answer to an old question
  assert.equal(id(cache, 120), 'loading');
  assert.equal(cache.rev, null);
});

test('a late failure of the old revision does not mark a page of the new one as failed', async () => {
  const s = source();
  const cache = new GridCache(s.load, 100);
  cache.want(0, 150); // pages 0 and 1 are on their way
  const [p0, p1] = s.asks;
  await p0.answer('r1');
  cache.want(100, 250); // page 2 is asked for; page 1 is still on its way
  const p2 = s.asks[2];
  await p2.answer('r2'); // the source changed: drop. Pages 1 and 2 are asked again
  assert.deepEqual(
    s.asks.slice(3).map((a) => a.page),
    [1, 2],
  );
  await p1.fail('The console server does not answer.'); // late: asked before the drop
  assert.equal(id(cache, 150), 'loading', 'the page of the new revision is still on its way');
  assert.equal(cache.problem(150), null);
  await s.asks[3].answer('r2');
  assert.equal(id(cache, 150), 'r2-150');
});

test('G41 slice 2.3b: find gives the newest copy of one row, so an open detail follows the source', async () => {
  const s = live();
  const cache = new GridCache(s.load, 100);
  cache.want(0, 2);
  await s.asks[0].answer('waiting');
  const has = (row: Row): boolean => row.id === 'row-1';
  assert.equal(cache.find(has)?.text, 'waiting', 'the row as it was loaded');
  assert.equal(
    cache.find((row) => row.id === 'row-999'),
    null,
    'a row that is not loaded: nothing',
  );

  // The same line changes later: the scanner's second check arrives minutes after the fix.
  const check = cache.check();
  await s.asks[1].answer('agrees');
  await check;
  assert.equal(cache.updates, 1);
  assert.equal(
    cache.find(has),
    null,
    'the rows of the old revision are gone until the pages are asked again',
  );
  await s.asks[2].answer('agrees');
  assert.equal(cache.find(has)?.text, 'agrees', 'the newest words of the same row');
});

test('a late answer to "which revision" from before a drop changes nothing', async () => {
  const s = source();
  const cache = new GridCache(s.load, 100);
  cache.want(0, 50);
  await s.asks[0].answer('r1');
  const check = cache.check(); // asked at r1, and slow
  const slow = s.asks[1];
  cache.want(100, 150);
  await s.asks[2].answer('r2'); // the source changed: drop, and page 1 is asked again
  await s.asks[3].answer('r2');
  assert.deepEqual([cache.rev, cache.updates], ['r2', 1]);

  await slow.answer('r1'); // late, and it names the old revision
  await check;
  assert.deepEqual([cache.rev, cache.updates], ['r2', 1], 'no second "the list changed"');
  assert.equal(id(cache, 110), 'r2-110', 'and the rows of the new revision stay');
});

test('G5: a failed page says so, the rest stays, and Retry asks for that page again', async () => {
  const s = source();
  const cache = new GridCache(s.load, 200);
  cache.want(0, 399);
  await s.asks[0].answer('r1');
  await s.asks[1].fail('The server could not answer.');
  assert.equal(id(cache, 10), 'r1-10');
  assert.equal(id(cache, 250), 'failed');
  assert.deepEqual(cache.problem(250), {
    page: 1,
    from: 201,
    to: 400,
    error: 'The server could not answer.',
  });
  assert.equal(cache.problem(10), null);
  assert.equal(cache.firstError(), null, 'the list itself is loaded');

  cache.retry(1);
  assert.equal(id(cache, 250), 'loading');
  await s.asks[2].answer('r1');
  assert.equal(id(cache, 250), 'r1-250');
});

test('the first read fails: the list has an error, not an empty table', async () => {
  const s = source();
  const cache = new GridCache(s.load, 100);
  cache.want(0, 0);
  await s.asks[0].fail('The console server does not answer.');
  assert.equal(cache.total, null);
  assert.equal(cache.firstError(), 'The console server does not answer.');
  cache.retry();
  await s.asks[1].answer('r1', 0);
  assert.equal(cache.firstError(), null);
  assert.equal(cache.total, 0);
});

test('check: one row tells the revision. The same one keeps the rows, another one drops them', async () => {
  const s = source();
  const cache = new GridCache(s.load, 100);
  cache.want(0, 50);
  await s.asks[0].answer('r1');

  let check = cache.check();
  assert.deepEqual([s.asks[1].page, s.asks[1].size], [0, 1]);
  await s.asks[1].answer('r1');
  await check;
  assert.equal(id(cache, 5), 'r1-5');
  assert.equal(cache.updates, 0);

  // No answer: the rows stay.
  check = cache.check();
  await s.asks[2].fail('The console server does not answer.');
  await check;
  assert.equal(id(cache, 5), 'r1-5');

  check = cache.check();
  await s.asks[3].answer('r2');
  await check;
  assert.equal(cache.updates, 1);
  assert.equal(id(cache, 5), 'loading');
  assert.equal(s.asks[4].page, 0, 'the page in view is asked again');
});

test('pages far from the view are forgotten, and asked again when they come back in view', async () => {
  const s = source();
  const cache = new GridCache(s.load, 10);
  for (let page = 0; page < KEEP_PAGES + 10; page += 1) {
    cache.want(page * 10, page * 10 + 9);
    await s.asks.at(-1)!.answer('r1', 10_000);
  }
  assert.equal(id(cache, (KEEP_PAGES + 9) * 10), `r1-${(KEEP_PAGES + 9) * 10}`);
  assert.equal(id(cache, 0), 'loading', 'page 0 is forgotten');
  const asked = s.asks.length;
  cache.want(0, 9);
  assert.equal(s.asks.length, asked + 1);
});

test('a page that is forgotten while it loads stays forgotten when its answer arrives', async () => {
  const s = source();
  const cache = new GridCache(s.load, 10);
  // A fast scroll: more pages than the cache keeps are asked for, and none has answered yet.
  for (let page = 0; page < KEEP_PAGES + 5; page += 1) cache.want(page * 10, page * 10 + 9);
  await s.asks.at(-1)!.answer('r1', 10_000);
  assert.equal(id(cache, (KEEP_PAGES + 4) * 10), `r1-${(KEEP_PAGES + 4) * 10}`);
  // The answer for page 0 arrives late. The page was forgotten, and it does not come back.
  await s.asks[0].answer('r1', 10_000);
  assert.equal(id(cache, 0), 'loading');
  await s.asks[1].fail('too late');
  assert.equal(id(cache, 10), 'loading');
  assert.equal(cache.firstError(), null);
  // In view again, it is asked for again.
  const asked = s.asks.length;
  cache.want(0, 9);
  assert.equal(s.asks.length, asked + 1);
});
