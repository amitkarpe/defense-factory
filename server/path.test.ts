import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, symlinkSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { cachePathOutside } from './path.ts';
test('cache path: refused inside the checkout, also through symlinks; allowed outside',() => {
  const base = realpathSync(mkdtempSync(join(tmpdir(),'df-estate-path-')));
  try {
    const repo = join(base,'repo'), outside = join(base,'outside');
    mkdirSync(join(repo,'server'),{recursive:true}); mkdirSync(outside);
    symlinkSync(repo,join(base,'alias'));                                  // directory alias into the checkout
    symlinkSync(join(repo,'server','estate.sqlite'),join(outside,'dangling.sqlite')); // file link, target not there yet
    assert.throws(() => cachePathOutside(join(repo,'estate.sqlite'),repo),/outside Git/);
    assert.throws(() => cachePathOutside(join(base,'alias','server','estate.sqlite'),repo),/outside Git/);
    assert.throws(() => cachePathOutside(join(outside,'dangling.sqlite'),repo),/outside Git/);
    assert.equal(cachePathOutside(join(outside,'new','estate.sqlite'),repo),join(outside,'new','estate.sqlite'));
  } finally { rmSync(base,{recursive:true,force:true}); }
});
