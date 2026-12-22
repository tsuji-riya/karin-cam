import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BACKGROUNDS, backgroundAt } from '../src/backgrounds.js';

test('自動の背景は時間帯で変わる', () => {
  const day = Array.from({ length: 24 }, (_, hour) => backgroundAt('auto', hour));
  assert.deepEqual([day[0], day[4], day[5], day[9], day[10], day[15], day[16], day[18], day[19], day[23]],
    ['night', 'night', 'room', 'room', 'sky', 'sky', 'sunset', 'sunset', 'night', 'night']);
  assert.ok(day.every((id) => BACKGROUNDS[id]));
});

test('選んだ背景は時刻で変わらず、未設定や不明なら自動になる', () => {
  assert.equal(backgroundAt('sakura', 23), 'sakura');
  assert.equal(backgroundAt(undefined, 12), 'sky');
  assert.equal(backgroundAt('removed', 12), 'sky');
});
