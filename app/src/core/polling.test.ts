import assert from "node:assert/strict";
import { test } from "node:test";
import { lostContact, pollWait } from "./polling.ts";

test("Issue #213: a page that loses the bridge slows its polling and keeps trying for about 30 minutes", () => {
  assert.equal(pollWait(0), 2000);
  assert.equal(pollWait(29), 2000);
  assert.equal(pollWait(30), 10_000);
  assert.equal(pollWait(5, 3000), 3000); // each card keeps its own pace
  assert.equal(pollWait(100, 3000), 10_000);
  assert.equal(lostContact(30), false); // the old limit: the page used to give up here (about 60 seconds)
  assert.equal(lostContact(209), false);
  assert.equal(lostContact(210), true);
  const minutes = (Array.from({ length: 210 }, (_, i) => pollWait(i)).reduce((a, b) => a + b, 0)) / 60_000;
  assert.ok(minutes > 25 && minutes < 35, `${minutes} minutes`);
});
