// マイクの音量（RMS）を、口の開き（0〜1）に変える。
// 周囲の雑音の大きさを追いかけ、それより十分大きい音だけを声とみなす。
const FLOOR_MIN = -55; // dB。ミュート中の無音に合わせると、解除直後の雑音で口が開いてしまう
const FLOOR_MAX = -30;
const FLOOR_RISE = 3; // dB/秒。声の合間に下がるので、話し続けても声は雑音扱いにならない

export class Voice {
  floor = FLOOR_MIN;

  level(rms, dt) {
    const db = 20 * Math.log10(Math.max(rms, 1e-6));
    this.floor = Math.min(FLOOR_MAX, Math.max(FLOOR_MIN, Math.min(db, this.floor + FLOOR_RISE * dt)));
    return Math.min(1, Math.max(0, (db - this.floor - 10) / 30));
  }
}
