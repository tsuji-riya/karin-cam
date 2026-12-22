import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Euler, Matrix4, Vector3 } from 'three';
import { expressions, headAngles } from '../src/face.js';

test('行列から元の角度を復元する（拡大率に影響されない）', () => {
  const matrix = new Matrix4().makeRotationFromEuler(new Euler(0.2, -0.5, 0.1, 'YXZ')).scale(new Vector3(2, 2, 2));
  const { pitch, yaw, roll } = headAngles(matrix.elements);
  assert.ok(Math.abs(pitch - 0.2) < 1e-6);
  assert.ok(Math.abs(yaw + 0.5) < 1e-6);
  assert.ok(Math.abs(roll - 0.1) < 1e-6);
});

test('表情の値を0〜1に収め、左右の目を分ける', () => {
  const scores = { eyeBlinkLeft: 0.9, eyeBlinkRight: 0, jawOpen: 0.01, mouthSmileLeft: 1, mouthSmileRight: 1 };
  const result = expressions(Object.entries(scores).map(([categoryName, score]) => ({ categoryName, score })));
  assert.deepEqual(result, { blinkLeft: 1, blinkRight: 0, blink: 0.5, aa: 0, happy: 1 });
});
