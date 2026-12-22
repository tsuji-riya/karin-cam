// 片耳の待機モーション。数秒ごとに気まぐれに向きを変え、その間もゆっくり揺れ続ける。
const RANGE = [0.14, 0.2, 0.17]; // ラジアン。前後・ひねり・左右の傾き
const SWAY = 0.035;
const SOFTNESS = 2.2; // 大きいほど素早く動く

export class Ear {
  constructor(random = Math.random) {
    this.random = random;
    this.phase = random() * Math.PI * 2;
    this.time = this.wait = 0;
    this.goal = [0, 0, 0];
    this.angles = [0, 0, 0];
    this.speed = [0, 0, 0];
  }

  // 前後・ひねり・傾きの角度
  next(dt) {
    this.time += dt;
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 1.2 + this.random() * 3.5;
      this.goal = RANGE.map((range) => (this.random() * 2 - 1) * range);
    }
    return this.angles.map((angle, i) => {
      // 行き過ぎずに止まるばね。動き出しも止まり際もなめらかになる。
      this.speed[i] += ((this.goal[i] - angle) * SOFTNESS ** 2 - 2 * SOFTNESS * this.speed[i]) * dt;
      this.angles[i] = angle + this.speed[i] * dt;
      return this.angles[i] + SWAY * Math.sin(this.time * (0.9 + i * 0.37) + this.phase + i);
    });
  }
}
