// MediaPipeの顔データを、アバターの頭の角度と表情の値に変換する。
const ramp = (value, from, to) => Math.min(1, Math.max(0, (value - from) / (to - from)));

// matrix: 列優先の4x4行列。角度はラジアンで、回転順はYXZ。
export function headAngles(matrix) {
  const scale = Math.hypot(matrix[8], matrix[9], matrix[10]);
  return {
    pitch: Math.asin(Math.min(1, Math.max(-1, -matrix[9] / scale))),
    yaw: Math.atan2(matrix[8], matrix[10]),
    roll: Math.atan2(matrix[1], matrix[5]),
  };
}

// カメラを原点とした顔の位置（m、+Y上、+Z手前）。
// MediaPipeは縦画角63度を前提に距離を出すので、実際の画角での距離に直す。
export function facePosition(matrix, fov) {
  const correction = Math.tan((63 * Math.PI) / 360) / Math.tan((fov * Math.PI) / 360);
  return [matrix[12] / 100, matrix[13] / 100, (matrix[14] / 100) * correction];
}

export function expressions(categories) {
  const score = Object.fromEntries(categories.map((c) => [c.categoryName, c.score]));
  const blinkLeft = ramp(score.eyeBlinkLeft, 0.2, 0.6);
  const blinkRight = ramp(score.eyeBlinkRight, 0.2, 0.6);
  return {
    blinkLeft,
    blinkRight,
    blink: (blinkLeft + blinkRight) / 2,
    aa: ramp(score.jawOpen, 0.05, 0.5),
    happy: ramp((score.mouthSmileLeft + score.mouthSmileRight) / 2, 0.4, 0.9),
  };
}
