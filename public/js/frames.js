// Seasonal frames, drawn in code. Each one paints the whole strip before the photos go on.
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const fill = (ctx, W, H, color) => { ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); };

// Scatter shapes down both margins and the footer corners, leaving the footer text clear.
function scatter(ctx, W, H, count, seed, draw) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const y = (i / count) * H + r() * 60;
    const spread = y > H - 230 ? 110 : 56;
    const x = i % 2 === 0 ? r() * spread : W - r() * spread;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(r() * Math.PI * 2);
    draw(ctx, r, i);
    ctx.restore();
  }
}
const dot = (ctx, x, y, radius, color) => {
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
};
function leaf(ctx, size, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * 0.9, -size * 0.2, 0, size);
  ctx.quadraticCurveTo(-size * 0.9, -size * 0.2, 0, -size);
  ctx.fill();
  ctx.strokeStyle = '#00000055'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -size * 0.8); ctx.lineTo(0, size * 1.3); ctx.stroke();
}
function rays(ctx, arms, size, color, width, barbs) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  for (let a = 0; a < arms; a++) {
    ctx.rotate((Math.PI * 2) / arms);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -size);
    if (barbs) {
      ctx.moveTo(0, -size * 0.55); ctx.lineTo(size * 0.28, -size * 0.8);
      ctx.moveTo(0, -size * 0.55); ctx.lineTo(-size * 0.28, -size * 0.8);
    }
    ctx.stroke();
  }
}
const confetti = (colors) => (ctx, r, i) => {
  const color = colors[i % colors.length];
  if (i % 7 === 0) return rays(ctx, 8, 16 + r() * 16, color, 2.5);
  ctx.fillStyle = color;
  if (i % 2) ctx.fillRect(-9, -3, 18, 6);
  else dot(ctx, 0, 0, 3 + r() * 4, color);
};
const solid = (name, color, ink) => ({ name, ink, paint: (c, W, H) => fill(c, W, H, color) });
const leaves = (name, base, ink, colors, seed) => ({
  name, ink,
  paint(c, W, H) {
    fill(c, W, H, base);
    scatter(c, W, H, 44, seed, (ctx, r, i) => leaf(ctx, 16 + r() * 16, colors[i % colors.length]));
  },
});

export const FRAMES = {
  white: solid('White', '#f7f4ee', '#1c0a0f'),
  black: solid('Black', '#0e0b0c', '#f5f2ec'),
  wine: solid('Burgundy', '#5a0f1f', '#f5f2ec'),
  silver: {
    name: 'Silver', ink: '#1c0a0f',
    paint(c, W, H) {
      fill(c, W, H, '#c9ccce');
      for (let x = 0; x < W; x += 3) { c.fillStyle = x % 2 ? '#ffffff38' : '#00000014'; c.fillRect(x, 0, 1, H); }
    },
  },
  christmas: {
    name: 'Christmas', ink: '#fbf3e4',
    paint(c, W, H) {
      fill(c, W, H, '#123f2c');
      scatter(c, W, H, 70, 25, (ctx, r, i) => {
        if (i % 3) return dot(ctx, 0, 0, 2 + r() * 4, '#ffffffcc');
        leaf(ctx, 20, '#2f7a48'); ctx.rotate(2.1); leaf(ctx, 20, '#3d8f56');
        dot(ctx, 0, 0, 8, '#c4202f'); dot(ctx, 11, 5, 7, '#e0313f');
      });
    },
  },
  candy: {
    name: 'Candy cane', ink: '#8e1020', plaque: '#fff8f1',
    paint(c, W, H) {
      fill(c, W, H, '#fff8f1');
      c.strokeStyle = '#c4202f'; c.lineWidth = 30;
      for (let y = -W; y < H + W; y += 78) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y + W); c.stroke(); }
    },
  },
  newyear: {
    name: 'New Year', ink: '#f4d991',
    paint(c, W, H) {
      fill(c, W, H, '#10112a');
      scatter(c, W, H, 110, 2027, confetti(['#f4d991', '#d8a83e', '#ffffff', '#c9ccce']));
    },
  },
  champagne: {
    name: 'Champagne', ink: '#5c4310',
    paint(c, W, H) {
      fill(c, W, H, '#f3e6c4');
      scatter(c, W, H, 110, 31, confetti(['#b8860b', '#d8a83e', '#8e8f94', '#7a172c']));
    },
  },
  autumn: leaves('Autumn', '#e8b45a', '#4a2106', ['#a8431a', '#c9621f', '#7c3a12', '#f7d98b'], 9),
  fall: leaves('Fall', '#5b2314', '#fbe3bd', ['#e07b24', '#f2b134', '#b33a1e', '#8a8a3a'], 77),
  winter: {
    name: 'Winter', ink: '#17324d',
    paint(c, W, H) {
      fill(c, W, H, '#d3e4ee');
      scatter(c, W, H, 52, 12, (ctx, r, i) => {
        if (i % 3 === 0) return dot(ctx, 0, 0, 3 + r() * 4, '#ffffff');
        rays(ctx, 6, 13 + r() * 14, i % 2 ? '#ffffff' : '#5d89ab', 3, true);
      });
    },
  },
  summer: {
    name: 'Summer', ink: '#0d3b66',
    paint(c, W, H) {
      fill(c, W, H, '#ffd768');
      scatter(c, W, H, 30, 6, (ctx, r, i) => {
        if (i % 2) return dot(ctx, 0, 0, 4 + r() * 6, i % 4 === 1 ? '#f26b4f' : '#1f9fb5');
        rays(ctx, 10, 24, '#f08a24', 4); dot(ctx, 0, 0, 11, '#f08a24');
      });
      ['#5cc4d0', '#2a9db5', '#14708f'].forEach((color, k) => {
        const top = H - 58 + k * 18;
        c.fillStyle = color; c.beginPath(); c.moveTo(0, H); c.lineTo(0, top);
        for (let x = 0; x < W; x += 58) c.quadraticCurveTo(x + 29, top - 18, x + 58, top);
        c.lineTo(W, H); c.fill();
      });
    },
  },
};

// Small preview of a frame for the picker buttons.
export function frameSwatch(key) {
  const big = document.createElement('canvas');
  big.width = 348; big.height = 480;
  const c = big.getContext('2d');
  FRAMES[key].paint(c, 348, 480);
  c.fillStyle = '#777274aa';
  c.fillRect(48, 40, 252, 170);
  c.fillRect(48, 235, 252, 170);
  const small = document.createElement('canvas');
  small.width = 87; small.height = 120;
  small.getContext('2d').drawImage(big, 0, 0, 87, 120);
  return small;
}
