import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { EXERCISES } from '@fitzen/engines';

test('the exercise count written on the landing page is the real one', async () => {
  const src = await readFile(new URL('../src/x/XLanding.tsx', import.meta.url), 'utf8');
  assert.equal(Number(/const COUNT = (\d+)/.exec(src)[1]), EXERCISES.length);
});
