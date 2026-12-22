// 背景。どれも1280x720の2Dキャンバスに描く。
export const WIDTH = 1280;
export const HEIGHT = 720;

// 毎回同じ絵になる乱数
function random(seed) {
  let state = seed;
  return (min = 0, max = 1) => {
    state = (state * 16807) % 2147483647;
    return min + (state / 2147483647) * (max - min);
  };
}

function gradient(ctx, ...colors) {
  const fill = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function rect(ctx, color, x, y, w, h, radius = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
}

function circle(ctx, color, x, y, r) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function glow(ctx, rgb, alpha, x, y, r) {
  const fill = ctx.createRadialGradient(x, y, 0, x, y, r);
  fill.addColorStop(0, `rgba(${rgb},${alpha})`);
  fill.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = fill;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function clouds(ctx, color, seed, count, top, bottom) {
  const r = random(seed);
  ctx.filter = 'blur(14px)';
  for (let i = 0; i < count; i++) {
    const [x, y, size] = [r(0, WIDTH), r(top, bottom), r(30, 60)];
    for (let j = 0; j < 7; j++) circle(ctx, color, x + (j - 3) * size * 0.75, y + r(-0.3, 0.3) * size, size * (1 - Math.abs(j - 3) * 0.2));
  }
  ctx.filter = 'none';
}

function plain(ctx) {
  ctx.fillStyle = '#dfe7f2';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function room(ctx) {
  gradient(ctx, '#f3ebe0', '#e8dccb'); // 端まで不透明に塗ってからぼかす。前の背景が透けないように
  ctx.filter = 'blur(5px)';
  // 窓とカーテン
  rect(ctx, '#ffffff', 90, 50, 380, 400, 6);
  const outside = ctx.createLinearGradient(0, 60, 0, 440);
  outside.addColorStop(0, '#bfe0f5');
  outside.addColorStop(0.65, '#eaf6fb');
  outside.addColorStop(0.66, '#b9d3a4');
  outside.addColorStop(1, '#9cc088');
  ctx.fillStyle = outside;
  ctx.fillRect(106, 66, 168, 368);
  ctx.fillRect(286, 66, 168, 368);
  for (let i = 0; i < 6; i++) {
    rect(ctx, i % 2 ? '#f7ede4' : '#eadccd', 40 + i * 16, 30, 17, 470);
    rect(ctx, i % 2 ? '#f7ede4' : '#eadccd', 425 + i * 16, 30, 17, 470);
  }
  // 棚と小物
  rect(ctx, '#b98d64', 800, 210, 400, 16, 3);
  const books = ['#7d9bb5', '#d9a08b', '#e6cf9c', '#93ab8c', '#a78fae', '#cf8f97'];
  books.forEach((color, i) => rect(ctx, color, 825 + i * 27, 210 - 88 - (i % 3) * 10, 23, 88 + (i % 3) * 10, 2));
  rect(ctx, '#f8f5ef', 1080, 160, 60, 50, 8);
  for (let i = 0; i < 9; i++) circle(ctx, i % 2 ? '#7fa877' : '#95ba88', 1110 + Math.cos(i * 2.4) * 34, 125 + Math.sin(i * 2.4) * 30, 22);
  rect(ctx, '#c9a27c', 890, 300, 150, 110, 4);
  rect(ctx, '#f6f1e8', 902, 312, 126, 86);
  circle(ctx, '#e3b7a0', 965, 355, 24);
  // 机とランプ
  rect(ctx, '#c39a72', 0, 600, WIDTH, 120);
  rect(ctx, '#8f7a68', 1148, 450, 10, 150);
  rect(ctx, '#8f7a68', 1110, 590, 86, 12, 6);
  ctx.filter = 'none';
  glow(ctx, '255,225,170', 0.75, 1153, 430, 240);
  ctx.filter = 'blur(5px)';
  rect(ctx, '#fff0cf', 1095, 385, 116, 76, 14);
  ctx.filter = 'none';
  glow(ctx, '255,255,255', 0.45, 280, 250, 420);
}

function library(ctx) {
  const r = random(7);
  const colors = ['#8c4a42', '#3f5d73', '#c29a5b', '#56705a', '#6d5673', '#d8c8a8', '#a86a4a', '#47536b', '#7d8a6a'];
  rect(ctx, '#4a3324', 0, 0, WIDTH, HEIGHT);
  ctx.filter = 'blur(4px)';
  for (let row = 0; row < 4; row++) {
    const floor = 170 + row * 185;
    rect(ctx, '#33221a', 0, floor - 165, WIDTH, 165);
    for (let x = 6; x < WIDTH; ) {
      const width = r(18, 40);
      if (r() < 0.07) {
        x += r(30, 70); // 本のすき間
        continue;
      }
      const height = r(105, 150);
      const color = colors[Math.floor(r(0, colors.length))];
      rect(ctx, color, x, floor - height, width - 2, height, 2);
      rect(ctx, 'rgba(255,235,190,0.45)', x + 4, floor - height + 16, width - 10, 5);
      x += width;
    }
    rect(ctx, '#7a5638', 0, floor, WIDTH, 20);
  }
  for (const x of [0, 418, 842, 1262]) rect(ctx, '#6b4a30', x, 0, 18, HEIGHT);
  ctx.filter = 'none';
  glow(ctx, '255,205,130', 0.4, 640, 120, 760);
}

function sky(ctx) {
  gradient(ctx, '#6db5ec', '#a9d6f5', '#e6f5fc');
  glow(ctx, '255,255,240', 0.9, 1080, 90, 330);
  clouds(ctx, 'rgba(255,255,255,0.8)', 21, 8, 120, 620);
}

function sunset(ctx) {
  gradient(ctx, '#4d4a86', '#b86a96', '#f59b7c', '#ffd49a');
  glow(ctx, '255,235,180', 0.9, 340, 500, 420);
  circle(ctx, '#fff1cf', 340, 500, 58);
  clouds(ctx, 'rgba(255,190,170,0.4)', 5, 6, 90, 360);
  [['#8d5c86', 560, 46, 0.006], ['#634a76', 610, 38, 0.009], ['#3f365f', 660, 26, 0.013]].forEach(([color, base, height, rate], i) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, HEIGHT);
    for (let x = 0; x <= WIDTH; x += 10) ctx.lineTo(x, base + Math.sin(x * rate + i * 2) * height + Math.sin(x * rate * 2.7) * height * 0.3);
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.fill();
  });
}

function night(ctx) {
  gradient(ctx, '#11132e', '#262a5c', '#4d4785');
  glow(ctx, '150,130,220', 0.35, 900, 380, 520);
  glow(ctx, '110,150,230', 0.3, 320, 260, 460);
  const r = random(42);
  for (let i = 0; i < 260; i++) circle(ctx, `rgba(255,255,255,${r(0.3, 1)})`, r(0, WIDTH), r(0, HEIGHT), r(0.6, 2.1));
  for (let i = 0; i < 14; i++) glow(ctx, '215,225,255', 0.8, r(0, WIDTH), r(0, HEIGHT), r(8, 18));
  glow(ctx, '255,245,210', 0.45, 1070, 140, 210);
  circle(ctx, '#fff6d8', 1070, 140, 54);
}

function sakura(ctx) {
  gradient(ctx, '#fbdce6', '#fdeef2', '#f6e4ee');
  const r = random(11);
  for (let i = 0; i < 26; i++) glow(ctx, i % 3 ? '247,176,200' : '255,255,255', r(0.25, 0.6), r(0, WIDTH), r(0, HEIGHT), r(60, 170));
  for (let i = 0; i < 46; i++) {
    const size = r(8, 20);
    ctx.save();
    ctx.translate(r(0, WIDTH), r(0, HEIGHT));
    ctx.rotate(r(0, Math.PI * 2));
    ctx.filter = `blur(${size > 15 ? 3 : 0.5}px)`;
    ctx.fillStyle = `rgba(243,150,182,${r(0.45, 0.85)})`;
    // 先に切れ込みのある花びら
    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.bezierCurveTo(-size, size * 0.3, -size * 0.7, -size, -size * 0.2, -size);
    ctx.lineTo(0, -size * 0.75);
    ctx.lineTo(size * 0.2, -size);
    ctx.bezierCurveTo(size * 0.7, -size, size, size * 0.3, 0, size);
    ctx.fill();
    ctx.restore();
  }
}

export const BACKGROUNDS = {
  plain: { label: '無地', draw: plain },
  room: { label: '部屋', draw: room },
  library: { label: '本棚', draw: library },
  sky: { label: '青空', draw: sky },
  sunset: { label: '夕焼け', draw: sunset },
  night: { label: '星空', draw: night },
  sakura: { label: '桜', draw: sakura },
};

export const AUTO = 'auto'; // 時間帯で変わる。初期設定

// 選択と現在の時（0〜23）から、実際に描く背景を決める。
export function backgroundAt(choice, hour) {
  if (Object.hasOwn(BACKGROUNDS, choice ?? AUTO)) return choice;
  if (hour < 5 || hour >= 19) return 'night';
  if (hour < 10) return 'room';
  return hour < 16 ? 'sky' : 'sunset';
}
