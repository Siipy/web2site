// A drone clip that goes all the way round something. It turns by itself until you take hold of it.
import { asset, reduced } from './gl.js';

const files = {};
// the whole clip goes into memory first, so jumping about in it never waits for the network
export const load = name =>
  (files[name] ??= fetch(asset(`video/${name}${innerWidth < 760 ? '-tall' : ''}.mp4`))
    .then(r => (r.ok ? r.blob() : Promise.reject()))
    .then(URL.createObjectURL));

const WIDTH = 8.9; // seconds of clip for a drag as wide as the picture, so the ground stays under your finger

export function spin(box, name, label, ready) {
  if (navigator.connection?.saveData) return () => {};
  const v = document.createElement('video'),
    off = new AbortController(),
    on = (e, f, o) => box.addEventListener(e, f, { signal: off.signal, ...o });
  v.muted = v.playsInline = v.loop = true;
  v.setAttribute('playsinline', '');
  let t = 0,
    speed = 0,
    x = null,
    before = 0,
    last = 0,
    raf = 0,
    shown = -1,
    touched = reduced;

  const take = () => {
    if (!touched) t = v.currentTime;
    touched = true;
    v.pause();
    if (!raf) {
      last = performance.now();
      before = t;
      raf = requestAnimationFrame(frame);
    }
  };
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)),
      d = v.duration;
    last = now;
    if (x !== null) speed += ((t - before) / dt - speed) * 0.35;
    else {
      t += speed * dt;
      speed *= Math.exp(-dt * 2.6);
    }
    before = t;
    if (Math.abs(t - shown) > 0.015 && !v.seeking) {
      shown = t;
      v.currentTime = Math.min(((t % d) + d) % d, d - 0.02);
      box.setAttribute('aria-valuenow', Math.round((v.currentTime / d) * 360));
    }
    raf = x !== null || Math.abs(speed) > 0.03 || Math.abs(t - shown) > 0.015 ? requestAnimationFrame(frame) : 0;
  }

  load(name).then(
    src => {
      if (off.signal.aborted) return;
      v.onloadeddata = () => {
        v.onloadeddata = null;
        box.append(v);
        box.classList.add('spin');
        box.tabIndex = 0;
        for (const [k, a] of Object.entries({
          role: 'slider',
          'aria-label': `${label}. Drag it, or use the left and right arrow keys, to fly round.`,
          'aria-valuemin': 0,
          'aria-valuemax': 360,
          'aria-valuenow': 0,
        }))
          box.setAttribute(k, a);
        on('pointerdown', e => {
          if (e.button) return;
          take();
          speed = 0;
          x = e.clientX;
          box.setPointerCapture(e.pointerId);
        });
        on('pointermove', e => {
          if (x === null) return;
          t -= ((e.clientX - x) / box.clientWidth) * WIDTH;
          x = e.clientX;
        });
        for (const e of ['pointerup', 'pointercancel']) on(e, () => (x = null));
        on('keydown', e => {
          const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (!k) return;
          e.preventDefault();
          take();
          speed = k * 1.8;
        });
        const eye = new IntersectionObserver(e => {
          if (!touched) e[0].isIntersecting ? v.play().catch(() => {}) : v.pause();
        });
        eye.observe(box);
        off.signal.addEventListener('abort', () => eye.disconnect());
        // iPhones only draw frames once a video has been started
        if (reduced)
          v.play().then(
            () => v.pause(),
            () => {},
          );
        ready();
      };
      v.src = src;
      v.load();
    },
    () => {},
  );

  return () => {
    off.abort();
    cancelAnimationFrame(raf);
    v.pause();
    v.removeAttribute('src');
    v.remove();
    box.classList.remove('spin');
    for (const a of ['role', 'tabindex', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow']) box.removeAttribute(a);
  };
}
