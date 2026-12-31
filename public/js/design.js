// The design table: strips and stickers are objects you can drag, turn, resize and layer.
import { composeStrip } from './strip.js';
import { STICKERS, stickerUrl } from './stickers.js';

export const TABLES = { wine: '#4a0d19', black: '#0e0b0c', white: '#f7f4ee', silver: '#b9bdc1', green: '#123f2c', blue: '#b9d3e3' };
const HANDLE = 22; // handle radius in screen pixels

export function createDesigner(canvas, onChange) {
  const ctx = canvas.getContext('2d');
  let items = [], selected = null, table = 'wine', photos = [], text = {}, key = null;
  const history = [];
  const pointers = new Map();
  let gesture = null;

  const snapshot = () => ({ table, items: items.map((i) => ({ ...i })), sel: items.indexOf(selected) });
  const remember = () => { history.push(snapshot()); if (history.length > 40) history.shift(); };
  const changed = () => { draw(); onChange({ selected, canUndo: history.length > 0 }); };
  const stripImage = (frame) => composeStrip(document.createElement('canvas'), photos, { ...text, frame });

  // Reprinting the same photos keeps the layout; new photos start a fresh table.
  function load(print) {
    const same = key && key.shots === print.photoSource && key.copies === print.copies;
    const reprinted = same && key.print !== print;
    photos = print.photos;
    text = { caption: print.caption, date: print.date };
    if (reprinted) {
      history.length = 0;
      items.filter((i) => i.type === 'strip').forEach((i) => { i.frame = print.frame; i.img = stripImage(print.frame); });
    } else if (!same) {
      const n = print.copies;
      canvas.width = n === 2 ? 1400 : 1100;
      canvas.height = 1600;
      const img = stripImage(print.frame);
      const s = Math.min(1360 / img.height, 500 / img.width);
      items = Array.from({ length: n }, (_, i) => ({
        type: 'strip', frame: print.frame, img, s, flip: false,
        x: n === 2 ? 420 + i * 560 : 550, y: 800, r: n === 2 ? (i ? 0.06 : -0.06) : -0.03,
      }));
      table = 'wine';
      selected = null;
      history.length = 0;
    }
    key = { shots: print.photoSource, copies: print.copies, print };
    changed();
  }

  // ---- drawing ----
  function drawItem(c, it) {
    const w = it.img.width * it.s, h = it.img.height * it.s;
    c.save();
    c.translate(it.x, it.y);
    c.rotate(it.r);
    if (it.flip) c.scale(-1, 1);
    c.shadowColor = '#00000070';
    c.shadowBlur = it.type === 'strip' ? 28 : 12;
    c.shadowOffsetY = it.type === 'strip' ? 14 : 6;
    c.drawImage(it.img, -w / 2, -h / 2, w, h);
    c.restore();
  }
  function paintScene(c) {
    c.fillStyle = TABLES[table];
    c.fillRect(0, 0, canvas.width, canvas.height);
    items.forEach((i) => drawItem(c, i));
  }
  const unit = () => canvas.width / (canvas.clientWidth || canvas.width); // canvas px per screen px
  const toWorld = (it, lx, ly) => ({
    x: it.x + lx * Math.cos(it.r) - ly * Math.sin(it.r),
    y: it.y + lx * Math.sin(it.r) + ly * Math.cos(it.r),
  });
  function handles(it) {
    const w = (it.img.width * it.s) / 2, h = (it.img.height * it.s) / 2;
    const pad = HANDLE * unit();
    const inside = (p) => ({
      x: Math.min(canvas.width - pad, Math.max(pad, p.x)), y: Math.min(canvas.height - pad, Math.max(pad, p.y)),
    });
    return { turn: inside(toWorld(it, w, h)), remove: inside(toWorld(it, w, -h)), w, h };
  }
  function draw() {
    paintScene(ctx);
    if (!selected) return;
    const u = unit(), { turn, remove, w, h } = handles(selected);
    ctx.save();
    ctx.translate(selected.x, selected.y);
    ctx.rotate(selected.r);
    ctx.lineWidth = 2 * u;
    ctx.strokeStyle = '#000';
    ctx.strokeRect(-w, -h, w * 2, h * 2);
    ctx.setLineDash([8 * u, 6 * u]);
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(-w, -h, w * 2, h * 2);
    ctx.restore();
    for (const [p, kind] of [[turn, 'turn'], ...(selected.type === 'sticker' ? [[remove, 'remove']] : [])]) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(u, u);
      ctx.fillStyle = '#f5f2ec'; ctx.strokeStyle = '#4a0d19'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      if (kind === 'remove') { ctx.moveTo(-5, -5); ctx.lineTo(5, 5); ctx.moveTo(5, -5); ctx.lineTo(-5, 5); }
      else { ctx.arc(0, 0, 6, -0.3, Math.PI * 1.5); ctx.moveTo(1, -10); ctx.lineTo(6, -6); ctx.lineTo(1, -2); }
      ctx.stroke();
      ctx.restore();
    }
  }

  // ---- hit testing: transparent parts of a sticker let clicks through ----
  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = alphaCanvas.height = 1;
  const alphaCtx = alphaCanvas.getContext('2d', { willReadFrequently: true });
  function hits(it, p) {
    const dx = p.x - it.x, dy = p.y - it.y;
    let lx = (dx * Math.cos(-it.r) - dy * Math.sin(-it.r)) / it.s;
    const ly = (dx * Math.sin(-it.r) + dy * Math.cos(-it.r)) / it.s;
    if (it.flip) lx = -lx;
    const px = lx + it.img.width / 2, py = ly + it.img.height / 2;
    if (px < 0 || py < 0 || px >= it.img.width || py >= it.img.height) return false;
    if (it.type === 'strip') return true;
    alphaCtx.clearRect(0, 0, 1, 1);
    alphaCtx.drawImage(it.img, px, py, 1, 1, 0, 0, 1, 1);
    return alphaCtx.getImageData(0, 0, 1, 1).data[3] > 20;
  }
  const point = (e) => {
    const box = canvas.getBoundingClientRect();
    return { x: ((e.clientX - box.left) / box.width) * canvas.width, y: ((e.clientY - box.top) / box.height) * canvas.height };
  };
  const clampScale = (it, s) => {
    const longest = Math.max(it.img.width, it.img.height);
    return Math.min(1500 / longest, Math.max(60 / longest, s));
  };
  const keepOnTable = (it) => {
    it.x = Math.min(canvas.width, Math.max(0, it.x));
    it.y = Math.min(canvas.height, Math.max(0, it.y));
  };

  // ---- pointer gestures: drag, turn handle, two-finger pinch ----
  const pinchState = () => {
    const [a, b] = [...pointers.values()];
    return { d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x) };
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    const p = point(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2 && selected) {
      gesture = { kind: 'pinch', from: pinchState(), s: selected.s, r: selected.r };
      return;
    }
    if (selected) {
      const { turn, remove } = handles(selected);
      const near = (q) => Math.hypot(p.x - q.x, p.y - q.y) < HANDLE * unit();
      if (selected.type === 'sticker' && near(remove)) return api.remove();
      if (near(turn)) {
        remember();
        const dx = p.x - selected.x, dy = p.y - selected.y;
        gesture = { kind: 'turn', d: Math.hypot(dx, dy) || 1, a: Math.atan2(dy, dx), s: selected.s, r: selected.r };
        return;
      }
    }
    selected = [...items].reverse().find((i) => hits(i, p)) || null;
    if (selected) {
      remember();
      gesture = { kind: 'move', dx: selected.x - p.x, dy: selected.y - p.y };
    }
    changed();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    const p = point(e);
    pointers.set(e.pointerId, p);
    if (!gesture || !selected) return;
    if (gesture.kind === 'move') {
      selected.x = p.x + gesture.dx; selected.y = p.y + gesture.dy;
      keepOnTable(selected);
    } else if (gesture.kind === 'turn') {
      const dx = p.x - selected.x, dy = p.y - selected.y;
      selected.s = clampScale(selected, gesture.s * (Math.hypot(dx, dy) / gesture.d));
      selected.r = gesture.r + Math.atan2(dy, dx) - gesture.a;
    } else if (pointers.size === 2) {
      const now = pinchState();
      selected.s = clampScale(selected, gesture.s * (now.d / gesture.from.d));
      selected.r = gesture.r + now.a - gesture.from.a;
    }
    draw();
  });
  const release = (e) => { pointers.delete(e.pointerId); gesture = null; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); return api.undo(); }
    if (!selected) return;
    const step = e.shiftKey ? 40 : 10;
    const actions = {
      ArrowLeft: () => api.move(-step, 0), ArrowRight: () => api.move(step, 0),
      ArrowUp: () => api.move(0, -step), ArrowDown: () => api.move(0, step),
      '+': () => api.scale(1.1), '=': () => api.scale(1.1), '-': () => api.scale(1 / 1.1),
      '[': () => api.turn(-0.13), ']': () => api.turn(0.13),
      Delete: () => api.remove(), Backspace: () => api.remove(),
    };
    if (actions[e.key]) { e.preventDefault(); actions[e.key](); }
  });
  window.addEventListener('resize', () => { if (canvas.clientWidth) draw(); });

  const edit = (fn) => { if (!selected) return; remember(); fn(selected); changed(); };
  const images = new Map();
  function image(id) {
    if (!images.has(id)) {
      const img = new Image();
      img.src = stickerUrl(id);
      images.set(id, img.decode().then(() => img).catch((e) => { images.delete(id); throw e; }));
    }
    return images.get(id);
  }

  const api = {
    load,
    reset() { key = null; items = []; selected = null; history.length = 0; },
    // Place a sticker where it was dropped, or in open space when tapped in the tray.
    async addSticker(id, at) {
      const forKey = key;
      const img = await image(id);
      if (key !== forKey) return;
      remember();
      const s = 250 / Math.max(img.width, img.height);
      const n = items.filter((i) => i.type === 'sticker').length;
      const p = at ? point(at) : { x: canvas.width / 2 + ((n % 3) - 1) * 130, y: 300 + (n % 5) * 230 };
      selected = { type: 'sticker', id, name: STICKERS.find((k) => k[0] === id)[1], img, s, x: p.x, y: p.y, r: 0, flip: false };
      items.push(selected);
      changed();
    },
    // Changes the selected strip, or every strip when none is selected.
    setFrame(frame) {
      remember();
      const targets = selected?.type === 'strip' ? [selected] : items.filter((i) => i.type === 'strip');
      const img = stripImage(frame);
      targets.forEach((i) => { i.frame = frame; i.img = img; });
      changed();
    },
    setTable(name) { remember(); table = name; changed(); },
    move: (dx, dy) => edit((i) => { i.x += dx; i.y += dy; keepOnTable(i); }),
    scale: (k) => edit((i) => { i.s = clampScale(i, i.s * k); }),
    turn: (a) => edit((i) => { i.r += a; }),
    flip: () => { if (selected?.type === 'sticker') edit((i) => { i.flip = !i.flip; }); },
    front: () => edit((i) => { items.splice(items.indexOf(i), 1); items.push(i); }),
    back: () => edit((i) => { items.splice(items.indexOf(i), 1); items.unshift(i); }),
    copy: () => edit((i) => { selected = { ...i, x: i.x + 50, y: i.y + 50 }; items.push(selected); }),
    // Strips stay on the table; only stickers can be removed.
    remove() { if (selected?.type === 'sticker') edit((i) => { items.splice(items.indexOf(i), 1); selected = null; }); },
    clearStickers() { remember(); items = items.filter((i) => i.type === 'strip'); selected = null; changed(); },
    undo() {
      const last = history.pop();
      if (!last) return;
      ({ table, items } = last);
      selected = items[last.sel] || null;
      changed();
    },
    // The finished picture, without the selection outline.
    export() {
      const out = document.createElement('canvas');
      out.width = canvas.width; out.height = canvas.height;
      paintScene(out.getContext('2d'));
      return out;
    },
    state: () => ({ table, items, selected }),
  };
  return api;
}
