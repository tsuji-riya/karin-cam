import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OneEuro } from '../src/filter.js';

test('静止時の震えを減らし、大きな動きにはすぐ追いつく', () => {
  const filter = new OneEuro();
  let time = 0;
  let value;
  for (let i = 0; i < 60; i++) [value] = filter.next([i % 2 ? 0.002 : -0.002], (time += 33));
  assert.ok(Math.abs(value) < 0.001);
  for (let i = 0; i < 4; i++) [value] = filter.next([0.3], (time += 33));
  assert.ok(value > 0.25);
});
