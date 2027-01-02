// Dylan's own drone shot, flying round a temple as you scroll.
import { asset, clamp, reduced } from './gl.js';

export async function start(root) {
  const v = root.querySelector('video'),
    still = () => root.classList.add('still');
  if (reduced || navigator.connection?.saveData || !v.canPlayType('video/mp4; codecs="avc1.4d4028"')) return still();
  try {
    // the whole clip goes into memory first, so jumping about in it never waits for the network
    const r = await fetch(asset(`video/orbit${innerWidth / innerHeight < 0.9 ? '-tall' : ''}.mp4`));
    if (!r.ok) throw 0;
    v.src = URL.createObjectURL(await r.blob());
    v.muted = true;
    await new Promise((ok, no) => {
      v.onloadeddata = ok;
      v.onerror = no;
      v.load();
    });
  } catch {
    return still();
  }
  await v.play().then(
    () => v.pause(),
    () => {},
  ); // iPhones only draw frames once a video has been started
  v.classList.add('on');

  const end = v.duration - 0.06;
  let t = 0,
    shown = -1,
    on = false,
    last = 0,
    tilt = 0,
    asked = 0,
    slow = 0,
    n = 0;
  if (matchMedia('(hover:hover)').matches) addEventListener('pointermove', e => (tilt = (e.clientX / innerWidth - 0.5) * 0.7), { passive: true });
  v.addEventListener('seeked', () => {
    slow += (performance.now() - asked - slow) / Math.min(++n, 12);
    if (n > 14 && slow > 150) {
      on = false;
      v.loop = true;
      v.playbackRate = 0.6;
      v.play().catch(() => {});
      eye.disconnect();
    }
  }); // too slow to scrub: just play it
  function frame(now) {
    if (!on) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const r = root.getBoundingClientRect(),
      h = innerHeight,
      k = clamp((h * 0.45 - r.top) / (r.height - h * 0.5));
    t += (clamp(k * end + tilt, 0, end) - t) * (1 - Math.exp(-dt * 9));
    if (Math.abs(t - shown) > 0.02 && !v.seeking) {
      asked = now;
      v.currentTime = shown = t;
    }
  }
  const eye = new IntersectionObserver(e => {
    const was = on;
    on = e[0].isIntersecting;
    if (on && !was) {
      last = performance.now();
      requestAnimationFrame(frame);
    }
  });
  eye.observe(root);
}
