// The print chute: strip feeds out of the slot in motor steps, drops, settles and develops.
import { motor, thud } from './sound.js';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createMachine(mount) {
  mount.innerHTML = `
    <div class="machine silver">
      <div class="cavity"><div class="slot"></div><div class="feed"></div></div>
      <div class="plate"><span>L’Art de Poser</span><i class="bulb" aria-hidden="true"></i></div>
    </div>`;
  const machine = mount.firstElementChild;
  const feed = mount.querySelector('.feed');
  let run = 0;

  async function print(src, copies = 1) {
    const me = ++run;
    feed.classList.remove('free');
    feed.replaceChildren();
    machine.classList.remove('busy', 'done');
    for (let i = 0; i < copies; i++) {
      const img = new Image();
      img.src = src;
      img.alt = 'Your printed photo strip. Drag it to move it.';
      img.className = 'paper-strip';
      img.draggable = false;
      await img.decode();
      if (me !== run) return;
      feed.classList.remove('free');
      feed.append(img);
      const tilt = copies === 1 ? 14 : i ? 17 : -13;
      const x = copies === 1 ? 0 : i ? 34 : -34;
      const rest = `translate(calc(-50% + ${x}px), 6px) rotate(${tilt}deg) scale(.94)`;
      if (reduced()) {
        img.style.transform = rest;
      } else {
        machine.classList.add('busy');
        const seconds = 3;
        motor(seconds);
        const steps = 14;
        const frames = [{ transform: 'translate(-50%, -102%)', offset: 0 }];
        for (let s = 1; s <= steps; s++) {
          const y = -102 + (102 * s) / steps;
          frames.push({ transform: `translate(-50%, ${y}%)`, offset: (s - 0.35) / steps });
          frames.push({ transform: `translate(-50%, ${y}%)`, offset: s / steps });
        }
        img.classList.add('developing');
        await img.animate(frames, { duration: seconds * 1000, fill: 'forwards' }).finished;
        if (me !== run) return;
        machine.classList.remove('busy');
        thud();
        const drop = img.animate(
          [{ transform: 'translate(-50%, 0%)' }, { transform: rest }],
          { duration: 700, easing: 'cubic-bezier(.34,1.45,.5,1)', fill: 'forwards' });
        await drop.finished;
        img.style.transform = rest;
        img.getAnimations().forEach((a) => a instanceof CSSAnimation || a.cancel());
      }
      if (me !== run) return;
      feed.classList.add('free');
      draggable(img);
    }
    machine.classList.add('done');
  }
  return { print };
}

// Pick the print up and move it around.
export function draggable(el) {
  let start;
  el.addEventListener('pointerdown', (e) => {
    const [x = 0, y = 0] = (el.style.translate || '').split(' ').map(parseFloat);
    start = { px: e.clientX, py: e.clientY, x: x || 0, y: y || 0 };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!start) return;
    el.style.translate = `${start.x + e.clientX - start.px}px ${start.y + e.clientY - start.py}px`;
  });
  const end = () => { start = null; };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
