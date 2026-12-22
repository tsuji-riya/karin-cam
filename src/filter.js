// One Euroフィルター: 止まっている間は震えを抑え、速く動く間は遅れを減らす。
const MIN_CUTOFF = 1.5; // Hz。小さいほど静止時に滑らか
const BETA = 20; // 大きいほど動きへの追従が速い（値の単位はm）
const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

export class OneEuro {
  reset() {
    this.values = undefined;
  }

  next(input, time) {
    if (!this.values) {
      this.values = [...input];
      this.speeds = input.map(() => 0);
    } else {
      const dt = Math.max((time - this.time) / 1000, 0.001);
      input.forEach((value, i) => {
        const speed = (value - this.values[i]) / dt;
        this.speeds[i] += alpha(1, dt) * (speed - this.speeds[i]);
        this.values[i] += alpha(MIN_CUTOFF + BETA * Math.abs(this.speeds[i]), dt) * (value - this.values[i]);
      });
    }
    this.time = time;
    return this.values;
  }
}
