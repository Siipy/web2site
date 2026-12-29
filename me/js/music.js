// Four identical notes on a staff. The lines are the sound: they carry its waveform.
import { clamp, reduced } from './gl.js';

export function start(root) {
  const cv = root.querySelector('canvas'), g = cv.getContext('2d'), btns = [...root.querySelectorAll('button')], buf = new Float32Array(2048), base = new URL('../sound/', import.meta.url).href;
  let ac, an, raf = 0, src, quiet = 0, W, H, S, d; const cache = {}, pluck = [0, 0, 0, 0, 0], px = [0, 0, 0, 0, 0];
  const size = () => { d = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight; S = H / 14; cv.width = W * d; cv.height = H * d; draw(0); };
  function draw(t) {
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.strokeStyle = '#fbf3f1'; g.lineWidth = clamp(S * .085, 1.4, 2.6); let loud = 0; if (an) an.getFloatTimeDomainData(buf); 
    for (let k = 0; k < 5; k++) {
      const y = S * (4 + k); g.beginPath(); pluck[k] *= .94;
      for (let x = 0; x <= W; x += 2) { const u = x / W, w = Math.sin(Math.PI * u) ** .6; let v = 0; if (an) { const p = u * 1180 + k * 160, i = p | 0; v = buf[i] + (buf[i + 1] - buf[i]) * (p - i); loud = Math.max(loud, Math.abs(v)); } const q = pluck[k] * Math.sin(t * .06 + k) * (u < px[k] ? u / Math.max(.02, px[k]) : (1 - u) / Math.max(.02, 1 - px[k])); const yy = y + (v * S * 5.2 * w + q * S * .55); x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
      g.stroke();
    }
    quiet = loud > .002 || pluck.some(p => p > .02) ? 0 : quiet + 1;
  }
  const loop = t => { draw(t); raf = quiet < 40 ? requestAnimationFrame(loop) : 0; }, wake = () => { quiet = 0; raf ||= requestAnimationFrame(loop); };
  async function play(b) {
    ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); if (!an) { an = ac.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0; const o = ac.createGain(); o.gain.value = .8; an.connect(o).connect(ac.destination); }
    const n = b.dataset.sound; cache[n] ||= fetch(base + n + '.mp3').then(r => r.arrayBuffer()).then(a => ac.decodeAudioData(a)); const s = await cache[n]; if (src) try { src.stop(); } catch { /* already finished */ }
    btns.forEach(q => q.classList.toggle('on', q === b)); b.classList.add('heard'); src = ac.createBufferSource(); src.buffer = s; src.connect(an); src.onended = () => b.classList.remove('on'); src.start(); wake();
  }
  btns.forEach(b => (b.onclick = () => play(b)));
  let last; if (!reduced) root.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(), y = (e.clientY - r.top) / S - 4; if (last !== undefined) for (let k = 0; k < 5; k++) if ((last - k) * (y - k) < 0) { pluck[k] = 1; px[k] = clamp((e.clientX - r.left) / W, .03, .97); wake(); } last = y; }, { passive: true });
  new ResizeObserver(size).observe(cv); size(); window.__staff = { play, buf, get an() { return an; } };
}
