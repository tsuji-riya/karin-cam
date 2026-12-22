import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ear } from '../src/ear.js';

test('耳は動き続け、急に跳ねず、決めた範囲に収まる', () => {
  for (const dt of [1 / 30, 0.1]) {
    const ear = new Ear();
    let last = ear.next(dt);
    const tilts = [];
    for (let t = 0; t < 120; t += dt) {
      const angles = ear.next(dt);
      angles.forEach((angle, i) => {
        assert.ok(Math.abs(angle) < 0.25);
        assert.ok(Math.abs(angle - last[i]) < 0.5 * dt);
      });
      tilts.push(angles[2]);
      last = angles;
    }
    assert.ok(Math.max(...tilts) - Math.min(...tilts) > 0.1);
  }
});
