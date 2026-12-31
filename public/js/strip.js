import { GRADES, OVERLAYS, GRAIN_MULT, addGrain } from './filters.js';
import { FRAMES } from './frames.js';

// Centre-crop a source to w x h instead of squashing it.
export function cover(ctx, src, x, y, w, h) {
  const sw = src.width, sh = src.height, r = w / h;
  let cw = sw, ch = sh;
  if (sw / sh > r) cw = sh * r; else ch = sw / r;
  ctx.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, x, y, w, h);
}

export function developPhoto(src, o, w = 600, h = 450) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  cover(ctx, src, 0, 0, w, h);
  const id = ctx.getImageData(0, 0, w, h), d = id.data;
  GRADES[o.film]?.(d, w, h);
  const k = o.contrast / 100, b = o.brightness / 100;
  for (let p = 0; p < d.length; p += 4) {
    for (let i = 0; i < 3; i++) d[p + i] = Math.min(255, Math.max(0, (d[p + i] - 128) * k + 128) * b);
  }
  ctx.putImageData(id, 0, 0);
  addGrain(ctx, w, h, (o.grain / 4) * (GRAIN_MULT[o.film] || 1));
  OVERLAYS[o.film]?.(ctx, w, h);
  return c;
}

export async function fontsReady() {
  const wanted = ["80px 'Pinyon Script'", "500 34px 'Bodoni Moda'", "24px 'Jost'"];
  const load = Promise.all(wanted.map((f) => document.fonts.load(f)));
  await Promise.race([load, new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
}

// One physical strip: photos stacked, then the caption, wordmark and date.
export function composeStrip(canvas, photos, o) {
  const W = 696, side = 48, pw = 600, ph = 450, gap = 30, foot = 230;
  canvas.width = W;
  canvas.height = side + photos.length * (ph + gap) - gap + foot;
  const ctx = canvas.getContext('2d');
  const frame = FRAMES[o.frame];
  frame.paint(ctx, W, canvas.height);
  photos.forEach((p, i) => ctx.drawImage(p, side, side + i * (ph + gap), pw, ph));
  const base = canvas.height - foot;
  if (frame.plaque) {
    ctx.fillStyle = frame.plaque;
    ctx.fillRect(side, base + 16, pw, foot - 36);
  }
  ctx.fillStyle = frame.ink;
  ctx.textAlign = 'center';
  ctx.font = "88px 'Pinyon Script', cursive";
  ctx.fillText('L’Art de Poser', W / 2, base + 92);
  if (o.caption) {
    ctx.font = "500 32px 'Bodoni Moda', serif";
    ctx.fillText(o.caption, W / 2, base + 144, pw);
  }
  if (o.date) {
    ctx.font = "24px 'Jost', sans-serif";
    ctx.fillText(new Date().toLocaleDateString('en-GB').replaceAll('/', ' . '), W / 2, base + 186);
  }
  return canvas;
}

// Placeholder strip for the home page, drawn here so no stock photos are needed.
export function sampleStrip() {
  const frames = ['smile', 'closer', 'silly one', 'last one'].map((word, i) => {
    const c = document.createElement('canvas');
    c.width = 600; c.height = 450;
    const ctx = c.getContext('2d');
    for (let x = 0; x < 600; x += 50) {
      const g = ctx.createLinearGradient(x, 0, x + 50, 0);
      g.addColorStop(0, '#242224'); g.addColorStop(0.5, '#8d8a8b'); g.addColorStop(1, '#242224');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 50, 450);
    }
    const spot = ctx.createRadialGradient(300, 200, 40, 300, 225, 380);
    spot.addColorStop(0, '#ffffff66'); spot.addColorStop(1, '#000000aa');
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, 600, 450);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = "120px 'Pinyon Script', cursive";
    ctx.save();
    ctx.translate(300, 260);
    ctx.rotate([-0.08, 0.05, -0.04, 0.07][i]);
    ctx.fillText(word, 0, 0);
    ctx.restore();
    return c;
  });
  return composeStrip(document.createElement('canvas'), frames, { frame: 'white', caption: 'your names here', date: true });
}
