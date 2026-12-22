import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Voice } from '../src/voice.js';

const run = (voice, rms, seconds) => {
  let level;
  for (let t = 0; t < seconds; t += 1 / 30) level = voice.level(rms, 1 / 30);
  return level;
};

test('無音と一定の雑音では口を閉じ、声で開く', () => {
  const voice = new Voice();
  assert.equal(run(voice, 0, 5), 0);
  assert.equal(run(voice, 0.004, 5), 0); // 部屋の雑音 約-48dB
  assert.ok(voice.level(0.06, 1 / 30) > 0.3); // 話し声 約-24dB
});

test('大きめの雑音が続いても、慣れて口を閉じる', () => {
  assert.equal(run(new Voice(), 0.015, 10), 0);
});
