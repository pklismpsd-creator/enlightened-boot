import test from 'node:test';
import assert from 'node:assert/strict';
import { fillSlots, coverRect } from '../booth-core.js';

test('fillSlots repeats in order and caps at n', () => {
  assert.deepEqual(fillSlots(['a']), ['a', 'a', 'a']);
  assert.deepEqual(fillSlots(['a', 'b']), ['a', 'b', 'a']);
  assert.deepEqual(fillSlots(['a', 'b', 'c']), ['a', 'b', 'c']);
  assert.deepEqual(fillSlots(['a', 'b', 'c', 'd']), ['a', 'b', 'c']);
  assert.throws(() => fillSlots([]));
});

test('coverRect: portrait source into 4:3 slot keeps full width, crops height centred', () => {
  const r = coverRect(3000, 4000, 485, 369);
  assert.equal(r.sx, 0);
  assert.equal(r.sw, 3000);
  assert.ok(Math.abs(r.sh - 2282.5) < 1, `sh ${r.sh}`);
  assert.ok(Math.abs(r.sy - 858.7) < 1, `sy ${r.sy}`);
});

test('coverRect: wide source keeps full height, crops width centred', () => {
  const r = coverRect(4000, 1000, 485, 369);
  assert.equal(r.sy, 0);
  assert.equal(r.sh, 1000);
  assert.ok(Math.abs(r.sw - 1314.4) < 1, `sw ${r.sw}`);
  assert.ok(Math.abs(r.sx - (4000 - r.sw) / 2) < 1e-6);
});
