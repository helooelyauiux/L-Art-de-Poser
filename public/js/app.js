import { FILMS } from './filters.js';
import { developPhoto, composeStrip, sampleStrip, fontsReady, cover } from './strip.js';
import { createMachine } from './printer.js';
import { qrModules } from './qr.js';
import { FRAMES, frameSwatch } from './frames.js';
import { STICKERS, stickerUrl } from './stickers.js';
import { createDesigner, TABLES } from './design.js';
import { beep, shutter, soundOn, setSound } from './sound.js';

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const state = {
  shotCount: 4, seconds: 3, facing: 'user', shots: [], stream: null, session: 0, busy: false,
  opts: { film: 'classic', frame: 'white', caption: '', date: true, brightness: 100, contrast: 100, grain: 20 },
  copies: 1,
  print: null, // { url, canvas, copies, caption, shots, saved }
};

async function api(path, method = 'GET', body) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body),
    });
  } catch { throw new Error('Cannot reach the server. Check that it is running, then try again.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

let toastTimer;
function toast(message) {
  const t = $('#toast');
  t.textContent = message;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}
// Run a user action, showing any failure and blocking double clicks.
async function act(button, fn) {
  if (button) button.disabled = true;
  try { await fn(); } catch (e) { toast(e.message); }
  finally { if (button) button.disabled = false; }
}

// ---------- segmented controls ----------
function segment(root, items, value, onPick, label = (v) => v) {
  root.replaceChildren(...items.map((v) => {
    const b = el('button', { type: 'button', textContent: label(v) });
    b.setAttribute('aria-pressed', v === value);
    b.onclick = () => {
      if (state.busy) return;
      [...root.children].forEach((c) => c.setAttribute('aria-pressed', c === b));
      onPick(v);
    };
    return b;
  }));
}

// ---------- camera ----------
const video = $('#video');
const stage = $('.stage');
const status = (msg) => { $('#boothStatus').textContent = msg; };

function stopCamera() {
  state.stream?.getTracks().forEach((t) => t.stop());
  state.stream = null;
  video.srcObject = null;
  stage.classList.remove('open');
  $('#captureBtn').disabled = true;
}
async function startCamera() {
  stopCamera();
  const session = state.session;
  status('Opening the curtain.');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'Insecure' });
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: state.facing, width: { ideal: 1280 } } });
    if (session !== state.session) return stream.getTracks().forEach((t) => t.stop());
    state.stream = stream;
    video.srcObject = stream;
    await video.play();
    video.classList.toggle('mirror', isMirrored());
    stage.classList.add('open');
    $('#captureBtn').disabled = false;
    status('Get comfortable, then press Start.');
  } catch (e) {
    status(e.name === 'NotAllowedError' ? 'Camera access is blocked. Allow it in your browser, or use your own photos.'
      : e.name === 'Insecure' ? 'The camera needs https or localhost. You can still use your own photos.'
      : 'No camera was found. You can still use your own photos.');
  }
}

const isMirrored = () => state.facing === 'user';
function grab() {
  const c = el('canvas', { width: video.videoWidth || 640, height: video.videoHeight || 480 });
  const ctx = c.getContext('2d');
  if (isMirrored()) { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(video, 0, 0, c.width, c.height);
  return c;
}

// A card suggesting what to do, shown while the countdown runs. Add your own here.
const POSES = ['Wink', 'Back to back', 'Blow a kiss', 'Big laugh', 'Peace sign', 'Look surprised',
  'Chin on hand', 'Over the shoulder', 'Silly face', 'Serious model', 'Make a heart', 'Cheek to cheek'];
let deck = [];
function nextPose() {
  if (!deck.length) deck = [...POSES].sort(() => Math.random() - 0.5);
  return deck.pop();
}

async function takeShot(session) {
  const card = el('p', { className: 'pose', textContent: nextPose() });
  const count = $('#countdown');
  const lamps = [...document.querySelectorAll('.lamps i')];
  for (let n = state.seconds; n > 0; n--) {
    count.replaceChildren(el('span', { textContent: n }), card);
    lamps.forEach((l, i) => l.classList.toggle('on', i < Math.min(n, 3)));
    beep(n === 1);
    await wait(1000);
    if (session !== state.session) return null;
  }
  count.replaceChildren();
  lamps.forEach((l) => l.classList.remove('on'));
  shutter();
  $('#flash').animate([{ opacity: 1 }, { opacity: 0 }], 500);
  return grab();
}

async function capture(retakeIndex) {
  if (state.busy || !state.stream) return;
  state.busy = true;
  state.shots = [...state.shots];
  const session = state.session;
  $('#captureBtn').disabled = true;
  $('#toStudioBtn').hidden = true;
  const indices = retakeIndex === undefined ? [...Array(state.shotCount).keys()] : [retakeIndex];
  if (retakeIndex === undefined) { state.shots = []; renderFrames(); }
  for (const i of indices) {
    status(`Pose ${i + 1} of ${state.shotCount}.`);
    const shot = await takeShot(session);
    if (!shot) { state.busy = false; return; }
    state.shots[i] = shot;
    renderFrames();
    await wait(700);
  }
  state.busy = false;
  $('#captureBtn').disabled = !state.stream;
  status('Lovely. Tap a frame to retake it.');
  if (retakeIndex === undefined && session === state.session) location.hash = '#/studio';
}

function renderFrames() {
  $('#frames').replaceChildren(...state.shots.map((shot, i) => {
    const thumb = el('canvas', { width: 232, height: 174 });
    cover(thumb.getContext('2d'), shot, 0, 0, 232, 174);
    const b = el('button', { type: 'button', title: state.stream ? 'Retake this pose' : 'Pose' },
      el('img', { src: thumb.toDataURL('image/jpeg', 0.8), alt: `Pose ${i + 1}` }));
    b.onclick = () => capture(i);
    return b;
  }));
  $('#toStudioBtn').hidden = state.shots.filter(Boolean).length !== state.shotCount;
}

async function useFiles(files) {
  if (state.busy || !files.length) return;
  const loaded = [];
  for (const file of [...files].slice(0, state.shotCount)) {
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = el('canvas', { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      loaded.push(c);
    } catch { toast(`${file.name} is not a photo this browser can open.`); }
  }
  if (!loaded.length) return;
  // Fewer photos than poses: repeat them in order.
  state.shots = Array.from({ length: state.shotCount }, (_, i) => loaded[i % loaded.length]);
  renderFrames();
  location.hash = '#/studio';
}

// ---------- studio ----------
let renderQueued = false;
function renderPreview() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    composeStrip($('#preview'), state.shots.map((s) => developPhoto(s, state.opts)), state.opts);
  });
}
function renderFilms() {
  $('#filmGrid').replaceChildren(...FILMS.map(([key, name]) => {
    const thumb = developPhoto(state.shots[0], { ...state.opts, film: key, grain: 0, brightness: 100, contrast: 100 }, 160, 120);
    const b = el('button', { type: 'button' }, thumb, name);
    b.setAttribute('aria-pressed', key === state.opts.film);
    b.onclick = () => {
      state.opts.film = key;
      [...$('#filmGrid').children].forEach((c) => c.setAttribute('aria-pressed', c === b));
      renderPreview();
    };
    return b;
  }));
}

// ---------- printing ----------
const printMachine = createMachine($('#printMachine'));

async function startPrint() {
  await fontsReady();
  const photos = state.shots.map((s) => developPhoto(s, state.opts));
  const canvas = composeStrip(document.createElement('canvas'), photos, state.opts);
  state.print = {
    url: canvas.toDataURL('image/png'), canvas, caption: state.opts.caption, date: state.opts.date, frame: state.opts.frame,
    photos, photoSource: state.shots, shots: state.shots.length, saved: null, copies: state.copies,
  };
  location.hash = '#/print';
}

async function showPrint() {
  const p = state.print;
  if (!p) return;
  $('#printTitle').textContent = 'Printing';
  $('#printNote').textContent = 'Your strip is on its way out.';
  paintWallButton();
  await printMachine.print(p.url, p.copies);
  if (state.print === p) {
    $('#printTitle').textContent = p.copies > 1 ? 'Here are your strips' : 'Here is your strip';
    $('#printNote').textContent = 'Drag it around, then keep it however you like.';
  }
}
// Only a shared strip is uploaded; everything else stays in the browser.
async function ensureSaved() {
  const p = state.print;
  if (p.saved) return p.saved;
  p.saving ??= api('/strips', 'POST', { image: p.url, caption: p.caption, shots: p.shots })
    .then(({ strip, key }) => { remember(strip.id, key); return (p.saved = strip); })
    .finally(() => { p.saving = null; });
  return p.saving;
}

function download() {
  const { canvas, copies, url } = state.print;
  let href = url;
  if (copies > 1) {
    const sheet = el('canvas', { width: canvas.width * 2 + 120, height: canvas.height + 80 });
    const ctx = sheet.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.drawImage(canvas, 40, 40);
    ctx.drawImage(canvas, canvas.width + 80, 40);
    href = sheet.toDataURL('image/png');
  }
  saveAs(href, 'lart-de-poser-strip.png');
}
const saveAs = (href, name) => el('a', { href, download: name }).click();

function qrCanvas(text) {
  const grid = qrModules(text);
  if (!grid) return null;
  const scale = 8, quiet = 4, side = (grid.length + quiet * 2) * scale;
  const canvas = el('canvas', { width: side, height: side, className: 'qr' });
  canvas.setAttribute('aria-label', 'QR code for the share link');
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, side, side);
  ctx.fillStyle = '#000';
  grid.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
  }));
  return canvas;
}
async function shareLink(strip) {
  const link = `${location.origin}/#/s/${strip.id}`;
  let copied = true;
  try { await navigator.clipboard.writeText(link); } catch { copied = false; }
  const dialog = el('dialog', { className: 'share' });
  const close = el('button', { type: 'button', className: 'link', textContent: 'Close' });
  close.onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  dialog.append(...[
    qrCanvas(link),
    el('p', { textContent: copied ? 'Scan to get your strip. The link is copied too.' : 'Scan to get your strip, or copy the link below.' }),
    el('p', { className: 'share-link', textContent: link }),
    close,
  ].filter(Boolean));
  document.body.append(dialog);
  dialog.showModal();
}
async function paperPrint(src, wide = false) {
  const img = $('#paperPrint');
  img.classList.toggle('design-print', wide);
  img.src = src;
  await img.decode();
  window.print();
}

// ---------- the wall ----------
// Kept in this browser: an anonymous id for hearts, and the keys to strips made here.
const stored = (name, fallback) => {
  try { return JSON.parse(localStorage.getItem(name)) ?? fallback; } catch { return fallback; }
};
const store = (name, value) => { try { localStorage.setItem(name, JSON.stringify(value)); } catch { /* private mode */ } };
const fan = stored('alaala-fan', null) ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('');
store('alaala-fan', fan);
const keys = stored('alaala-keys', {});
function remember(id, key) { keys[id] = key; store('alaala-keys', keys); }

async function setOnWall(strip, onWall) {
  const res = await api(`/strips/${strip.id}`, 'PATCH', { key: keys[strip.id], onWall });
  strip.onWall = res.strip.onWall;
  toast(onWall ? 'Pinned to the wall for everyone to see.' : 'Taken off the wall.');
}
function paintWallButton() {
  $('#wallBtn').textContent = state.print?.saved?.onWall ? 'Take off the wall' : 'Pin to the wall';
}

const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-9-9.3C2 7.4 4.2 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.8 1.1-1.7 2.7-2.8 4.7-2.8 3.1 0 5.3 2.9 4.3 6.2-1.5 4.7-9 9.3-9 9.3z"/></svg>';
function heartButton(strip) {
  const b = el('button', { type: 'button', className: 'heart' });
  const paint = (s) => {
    b.innerHTML = HEART;
    b.append(String(s.hearts));
    b.setAttribute('aria-pressed', s.hearted);
    b.setAttribute('aria-label', `Heart this strip, ${s.hearts} so far`);
  };
  paint(strip);
  b.onclick = () => act(b, async () => paint((await api(`/strips/${strip.id}/heart`, 'POST', { fan })).strip));
  return b;
}
function printCard(strip, i) {
  const pick = el('button', { type: 'button', className: 'pick' },
    el('img', { src: strip.image, alt: strip.caption || 'Photo strip', loading: 'lazy' }));
  pick.onclick = () => openStrip(strip);
  const card = el('div', { className: 'print' }, pick, heartButton(strip));
  card.style.setProperty('--tilt', `${((i * 37) % 9) - 4}deg`);
  card.style.animationDelay = `${Math.min(i, 8) * 60}ms`;
  return card;
}
function openStrip(strip) {
  const dialog = $('#stripDialog');
  $('#dialogImg').src = strip.image;
  $('#dialogImg').alt = strip.caption || 'Photo strip';
  $('#dialogMeta').textContent = [strip.caption, new Date(strip.created).toLocaleDateString()].filter(Boolean).join(', ');
  const button = (text, fn, cls = 'btn ghost') => {
    const b = el('button', { type: 'button', className: cls, textContent: text });
    b.onclick = () => act(b, fn);
    return b;
  };
  $('#dialogActions').replaceChildren(
    button('Download', () => saveAs(strip.image, 'lart-de-poser-strip.png'), 'btn'),
    button('Print on paper', () => paperPrint(strip.image)),
    button('Copy share link', () => shareLink(strip)),
    ...(keys[strip.id] ? [button('Take off the wall', async () => {
      await setOnWall(strip, false);
      if (state.print?.saved?.id === strip.id) state.print.saved.onWall = false;
      dialog.close();
      await loadWall(false);
    })] : []),
    button('Close', () => dialog.close(), 'link'),
  );
  dialog.showModal();
}

let nextPage = null;
async function loadWall(more) {
  const { strips, next } = await api(`/wall?fan=${fan}${more ? `&before=${nextPage}` : ''}`);
  const cards = strips.map(printCard);
  if (more) $('#wallGrid').append(...cards); else $('#wallGrid').replaceChildren(...cards);
  nextPage = next;
  $('#moreBtn').hidden = !next;
  $('#wallNote').textContent = $('#wallGrid').children.length ? 'Strips people chose to pin up for everyone.' : 'The wall is bare. Pin the first strip.';
}

// ---------- a shared link prints for whoever opens it ----------
async function showShared(id) {
  $('#printTitle').textContent = 'A strip for you';
  $('#printNote').textContent = 'Printing.';
  $('#printActions').hidden = true;
  try {
    const { strip } = await api(`/strips/${id}`);
    $('#printNote').replaceChildren(`${strip.caption || 'A keepsake'}. `,
      el('a', { href: '#/booth', textContent: 'Make your own' }));
    await printMachine.print(strip.image);
  } catch (e) { $('#printNote').textContent = e.message; }
}

// ---------- home ----------
const homeMachine = createMachine($('#homeMachine'));
let sample;
async function printSample() {
  await fontsReady();
  sample ??= sampleStrip().toDataURL('image/png');
  await homeMachine.print(sample, 2);
}

// ---------- routing ----------
function route() {
  let [, name = '', arg] = location.hash.split('/');
  if (!['', 'booth', 'studio', 'print', 'design', 'wall', 's'].includes(name)) name = '';
  if ((name === 'studio' && state.shots.filter(Boolean).length !== state.shotCount) || ((name === 'print' || name === 'design') && !state.print)) {
    location.replace('#/booth');
    return;
  }
  const view = name === 's' ? 'print' : name || 'home';
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $('#stripDialog').close();
  state.session++;
  state.busy = false;
  $('#countdown').replaceChildren();
  if (name === 'booth') { renderFrames(); startCamera(); } else stopCamera();
  if (name === 'studio') fontsReady().then(() => { renderFilms(); renderPreview(); });
  if (name === 'print') { $('#printActions').hidden = false; showPrint(); }
  if (name === 's') showShared(arg);
  if (name === 'design') fontsReady().then(() => designer.load(state.print));
  if (name === 'wall') act(null, () => loadWall(false));
  if (name === '') printSample();
}

// ---------- wiring ----------
segment($('#shotSeg'), [2, 3, 4, 6], 4, (n) => {
  state.shotCount = n; state.shots = []; renderFrames();
});
segment($('#timerSeg'), [3, 5, 10], 3, (n) => { state.seconds = n; }, (n) => `${n}s`);
segment($('#copySeg'), [1, 2], 1, (n) => { state.copies = n; });
function framePicker(root, current, onPick) {
  root.replaceChildren(...Object.entries(FRAMES).map(([key, frame]) => {
    const b = el('button', { type: 'button' }, frameSwatch(key), frame.name);
    b.dataset.frame = key;
    b.setAttribute('aria-pressed', key === current);
    b.onclick = () => {
      [...root.children].forEach((c) => c.setAttribute('aria-pressed', c === b));
      onPick(key);
    };
    return b;
  }));
}
framePicker($('#frameSeg'), state.opts.frame, (key) => { state.opts.frame = key; renderPreview(); });
for (const id of ['brightness', 'contrast', 'grain']) {
  $(`#${id}`).oninput = (e) => { state.opts[id] = Number(e.target.value); renderPreview(); };
}
$('#caption').oninput = (e) => { state.opts.caption = e.target.value.trim(); renderPreview(); };
$('#dateChk').onchange = (e) => { state.opts.date = e.target.checked; renderPreview(); };
$('#captureBtn').onclick = () => capture();
$('#flipBtn').onclick = () => {
  if (state.busy) return;
  state.facing = state.facing === 'user' ? 'environment' : 'user';
  startCamera();
};
$('#fileInput').onchange = (e) => { useFiles(e.target.files); e.target.value = ''; };
$('#toStudioBtn').onclick = () => { location.hash = '#/studio'; };
$('#printBtn').onclick = (e) => act(e.currentTarget, startPrint);
$('#downloadBtn').onclick = download;
$('#shareBtn').onclick = (e) => act(e.currentTarget, async () => shareLink(await ensureSaved()));
$('#wallBtn').onclick = (e) => act(e.currentTarget, async () => {
  const strip = await ensureSaved();
  await setOnWall(strip, !strip.onWall);
  paintWallButton();
});
$('#moreBtn').onclick = (e) => act(e.currentTarget, () => loadWall(true));
$('#paperBtn').onclick = (e) => act(e.currentTarget, () => paperPrint(state.print.url));
$('#againBtn').onclick = () => { state.shots = []; state.print = null; designer.reset(); location.hash = '#/booth'; };
$('#reprintBtn').onclick = printSample;
const paintSound = () => {
  $('#soundBtn').textContent = soundOn() ? 'Sound on' : 'Sound off';
  $('#soundBtn').setAttribute('aria-pressed', soundOn());
};
$('#soundBtn').onclick = () => { setSound(!soundOn()); paintSound(); };
paintSound();

// ---------- design studio ----------
framePicker($('#designFrames'), null, (key) => designer.setFrame(key));
$('#tableSeg').replaceChildren(...Object.entries(TABLES).map(([name, color]) => {
  const b = el('button', { type: 'button', title: `${name} table` });
  b.dataset.table = name;
  b.setAttribute('aria-label', `${name} table`);
  b.style.background = color;
  b.onclick = () => designer.setTable(name);
  return b;
}));
const designer = createDesigner($('#designCanvas'), ({ selected, canUndo }) => {
  const { items, table } = designer.state();
  const sticker = selected?.type === 'sticker';
  document.querySelectorAll('.toolbar button').forEach((b) => {
    const act = b.dataset.act;
    b.disabled = act === 'undo' ? !canUndo : ['flip', 'copy', 'remove'].includes(act) ? !sticker : !selected;
  });
  const strips = selected?.type === 'strip' ? [selected] : items.filter((i) => i.type === 'strip');
  const frame = strips.every((s) => s.frame === strips[0]?.frame) ? strips[0]?.frame : null;
  $('#frameLegend').textContent = selected?.type === 'strip' ? 'Frame for the selected strip' : 'Frame for all strips';
  [...$('#designFrames').children].forEach((b) => b.setAttribute('aria-pressed', b.dataset.frame === frame));
  [...$('#tableSeg').children].forEach((b) => b.setAttribute('aria-pressed', b.dataset.table === table));
});
const TOOLS = {
  undo: () => designer.undo(), bigger: () => designer.scale(1.15), smaller: () => designer.scale(1 / 1.15),
  left: () => designer.turn(-0.13), right: () => designer.turn(0.13), flip: () => designer.flip(),
  front: () => designer.front(), back: () => designer.back(), copy: () => designer.copy(), remove: () => designer.remove(),
};
document.querySelectorAll('.toolbar button').forEach((b) => { b.onclick = TOOLS[b.dataset.act]; });
$('#clearBtn').onclick = () => designer.clearStickers();

// Stickers can be tapped to add, or dragged straight onto the table.
function trayButton([id, name]) {
  const b = el('button', { type: 'button', title: name },
    el('img', { src: stickerUrl(id), alt: name, loading: 'lazy', draggable: false }));
  const add = (at) => designer.addSticker(id, at).catch(() => toast('That sticker did not load. Try again.'));
  let drag = null, dragged = false;
  b.onpointerdown = (e) => { if (e.pointerType === 'mouse') e.preventDefault(); b.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, ghost: null }; dragged = false; };
  b.onpointermove = (e) => {
    if (!drag) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      drag.ghost = el('img', { src: stickerUrl(id), alt: '', className: 'ghostSticker' });
      document.body.append(drag.ghost);
    }
    drag.ghost.style.left = `${e.clientX}px`;
    drag.ghost.style.top = `${e.clientY}px`;
  };
  const finish = (e) => {
    if (drag?.ghost) {
      drag.ghost.remove();
      dragged = true;
      if (e.type === 'pointerup' && document.elementFromPoint(e.clientX, e.clientY) === $('#designCanvas')) {
        add({ clientX: e.clientX, clientY: e.clientY });
      }
    }
    drag = null;
  };
  b.onpointerup = finish;
  b.onpointercancel = finish;
  b.onclick = () => { if (!dragged) add(); dragged = false; };
  return b;
}
const groups = [...new Set(STICKERS.map((s) => s[2]))];
const showGroup = (group) => {
  $('#stickerTray').replaceChildren(...STICKERS.filter((s) => s[2] === group).map(trayButton));
  $('#stickerTray').scrollTop = 0;
};
segment($('#stickerTabs'), groups, groups[0], showGroup);
showGroup(groups[0]);

// A finished design is saved, shared and pinned the same way a strip is.
let savedDesign = { url: null, strip: null };
async function saveDesign() {
  const url = designer.export().toDataURL('image/png');
  if (savedDesign.url !== url) {
    const { strip, key } = await api('/strips', 'POST', { image: url, caption: state.print.caption, shots: state.print.shots });
    remember(strip.id, key);
    savedDesign = { url, strip };
  }
  return savedDesign.strip;
}
$('#designBtn').onclick = () => { location.hash = '#/design'; };
$('#designDownload').onclick = () => saveAs(designer.export().toDataURL('image/png'), 'lart-de-poser-design.png');
$('#designShare').onclick = (e) => act(e.currentTarget, async () => shareLink(await saveDesign()));
$('#designWall').onclick = (e) => act(e.currentTarget, async () => setOnWall(await saveDesign(), true));
$('#designPaper').onclick = (e) => act(e.currentTarget, () => paperPrint(designer.export().toDataURL('image/png'), true));

window.addEventListener('hashchange', route);
route();