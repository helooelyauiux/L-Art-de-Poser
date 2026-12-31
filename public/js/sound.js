// Booth sounds synthesised with WebAudio, so there are no audio files to load.
let ctx;
let on = localStorage_get('alaala-sound') !== 'off';

function localStorage_get(k) { try { return localStorage.getItem(k); } catch { return null; } }
export const soundOn = () => on;
export function setSound(v) {
  on = v;
  try { localStorage.setItem('alaala-sound', v ? 'on' : 'off'); } catch { /* private mode */ }
}
function audio() {
  if (!on || navigator.userActivation?.hasBeenActive === false) return null; // browsers block sound before a tap
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx.state === 'closed' ? null : ctx;
}
function tone(type, freq, dur, vol, delay = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur);
}
export const beep = (last) => tone('sine', last ? 1320 : 880, 0.14, 0.12);
export const shutter = () => { tone('square', 140, 0.06, 0.2); tone('square', 90, 0.08, 0.2, 0.09); };
export const thud = () => tone('sine', 85, 0.22, 0.3);
export function motor(seconds) {
  for (let t = 0; t < seconds; t += 0.085) tone('sawtooth', 62 + Math.random() * 14, 0.06, 0.045, t);
}
