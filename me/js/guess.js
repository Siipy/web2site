// "Where was I?" Reads the photo list in the page and turns it into a game.
import { asset, image, clamp, lerp } from './gl.js';
import { load, spin } from './spin.js';

const RAD = Math.PI / 180,
  my = lat => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2));
const km = (a, b) => {
  const x = Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
const num = n => Math.round(n).toLocaleString('en-GB'),
  el = (tag, cls, html = '') => {
    const e = document.createElement(tag);
    e.className = cls;
    e.innerHTML = html;
    return e;
  };

class World {
  // pan, zoom, labels and pins on a painted Mercator map
  constructor(canvas, onpin) {
    Object.assign(this, { c: canvas, g: canvas.getContext('2d'), onpin, x: 0.53, y: 0.22, s: 0, pins: [], locked: false });
    new ResizeObserver(() => this.size()).observe(canvas);
    const P = new Map(),
      pos = e => {
        const r = canvas.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
      };
    let moved = 0,
      gap = 0,
      lastScroll = 0;
    addEventListener('scroll', () => (lastScroll = performance.now()), { passive: true });
    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      P.set(e.pointerId, pos(e));
      if (P.size === 1) moved = 0;
      gap = 0;
    });
    canvas.addEventListener('pointermove', e => {
      const a = P.get(e.pointerId);
      if (!a) return;
      const b = pos(e);
      if (P.size === 1) {
        moved += Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (moved > 5) {
          this.x -= (b[0] - a[0]) / this.s;
          this.y -= (b[1] - a[1]) / this.s;
          this.draw();
        }
      }
      P.set(e.pointerId, b);
      if (P.size === 2) {
        const [p, q] = [...P.values()],
          d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        moved = 99;
        if (gap) this.zoom(d / gap, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
        gap = d;
      }
    });
    const up = e => {
      const a = P.get(e.pointerId);
      P.delete(e.pointerId);
      gap = 0;
      if (a && e.type === 'pointerup' && moved <= 5 && !this.locked) this.pin(this.at(...a));
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener(
      'wheel',
      e => {
        if (performance.now() - lastScroll < 350) return;
        e.preventDefault();
        this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0024)), ...pos(e));
      },
      { passive: false },
    );
    canvas.addEventListener('keydown', e => {
      const k = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[e.key];
      if (k) {
        this.x += k[0] / this.s;
        this.y += k[1] / this.s;
        this.draw();
      } else if (e.key === '+' || e.key === '=') this.zoom(1.5);
      else if (e.key === '-') this.zoom(1 / 1.5);
      else if (e.key === 'Enter' && !this.locked) this.pin(this.at(this.w / 2, this.h / 2));
      else return;
      e.preventDefault();
    });
  }
  async load() {
    const [im, d] = await Promise.all([image('img/world'), fetch(asset('data/world.json')).then(r => r.json())]);
    this.im = im;
    this.d = d;
    this.top = my(d.top);
    this.H = (this.top - my(d.bottom)) / (2 * Math.PI);
    const p = q => [(q[1] + 180) / 360, (this.top - my(q[2])) / (2 * Math.PI)];
    this.names = [...d.countries.map(q => [q[0], ...p(q), q[3], 1]), ...d.cities.map(q => [q[0], ...p(q), q[3], 0])];
    this.lines = d.borders.map(b => {
      let x = 0,
        y = 0;
      const o = [];
      for (let i = 0; i < b.length; i += 2) {
        x += b[i];
        y += b[i + 1];
        o.push((x / 100 + 180) / 360, (this.top - my(y / 100)) / (2 * Math.PI));
      }
      return o;
    });
    this.size();
  }
  size() {
    const r = this.c.getBoundingClientRect(),
      d = Math.min(devicePixelRatio || 1, 2);
    if (!r.width) return;
    this.w = r.width;
    this.h = r.height;
    this.c.width = r.width * d;
    this.c.height = r.height * d;
    this.dpr = d;
    if (this.H) {
      this.s = Math.max(this.s, this.min());
      if (this.fitTo) this.fit(...this.fitTo);
      this.draw();
    }
  }
  min() {
    return Math.max(this.w, this.h / this.H);
  }
  zoom(k, px = this.w / 2, py = this.h / 2) {
    const [u, v] = this.uv(px, py);
    this.s = clamp(this.s * k, this.min(), 26000);
    this.x = u - (px - this.w / 2) / this.s;
    this.y = v - (py - this.h / 2) / this.s;
    this.fitTo = null;
    this.draw();
  }
  uv(px, py) {
    return [this.x + (px - this.w / 2) / this.s, this.y + (py - this.h / 2) / this.s];
  }
  at(px, py) {
    const [u, v] = this.uv(px, py);
    return [Math.atan(Math.sinh(this.top - v * 2 * Math.PI)) / RAD, u * 360 - 180];
  }
  xy([lat, lon]) {
    return [((lon + 180) / 360 - this.x) * this.s + this.w / 2, ((this.top - my(lat)) / (2 * Math.PI) - this.y) * this.s + this.h / 2];
  }
  pin(p) {
    this.pins = [{ at: p }];
    this.draw();
    this.onpin(p);
  }
  fit(a, b) {
    this.fitTo = [a, b];
    const f = p => [(p[1] + 180) / 360, (this.top - my(p[0])) / (2 * Math.PI)],
      [p, q] = [f(a), f(b)];
    this.x = (p[0] + q[0]) / 2;
    this.y = (p[1] + q[1]) / 2;
    this.s = clamp(
      Math.min((this.w * 0.62) / Math.max(1e-6, Math.abs(p[0] - q[0])), (this.h * 0.55) / Math.max(1e-6, Math.abs(p[1] - q[1]))),
      this.min(),
      15000,
    );
  }
  draw() {
    if (!this.im || this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      this.paint();
    });
  }
  paint() {
    const { g, w, h, s } = this;
    this.x = clamp(this.x, w / 2 / s, 1 - w / 2 / s);
    this.y = clamp(this.y, h / 2 / s, this.H - h / 2 / s);
    const ox = w / 2 - this.x * s,
      oy = h / 2 - this.y * s,
      z = s / 1000;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.im, ox, oy, s, s * this.H);
    g.beginPath();
    for (const l of this.lines) {
      let a = false;
      for (let i = 0; i < l.length; i += 2) {
        const x = ox + l[i] * s,
          y = oy + l[i + 1] * s;
        a ? g.lineTo(x, y) : g.moveTo(x, y);
        a = true;
      }
    }
    g.lineWidth = clamp(0.5 + z * 0.1, 0.6, 1.8);
    g.strokeStyle = 'rgba(251,243,241,.62)';
    g.stroke();
    const used = [];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const [n, u, v, r, land] of this.names) {
      if (land ? z < [0, 0, 0.5, 1.1, 1.9, 3, 4.4][r] || z > 14 : z < [3.2, 3.8, 5, 6.5, 9][r]) continue;
      const x = ox + u * s,
        y = oy + v * s;
      if (x < 0 || y < 0 || x > w || y > h) continue;
      const f = land ? clamp(17 - r * 1.1 + z * 0.35, 11, 21) : 12.5 - r * 0.3;
      g.font = `${land ? 700 : 400} ${f}px ${land ? 'Head' : 'Text'},sans-serif`;
      const tw = g.measureText(n).width / 2 + 5,
        th = f * 0.62,
        yy = land ? y : y - 10,
        b = [x - tw, yy - th, x + tw, yy + th];
      if (used.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue;
      used.push(b);
      g.strokeStyle = 'rgba(8,38,70,.62)';
      g.lineWidth = 3.4;
      g.strokeText(n, x, yy);
      g.fillStyle = '#fbf3f1';
      g.fillText(n, x, yy);
      if (!land) {
        g.beginPath();
        g.arc(x, y, 2.4, 0, 7);
        g.fill();
      }
    }
    if (this.pins.length > 1) {
      const [a, b] = this.pins.map(p => this.xy(p.at)),
        t = this.reveal ?? 1;
      g.beginPath();
      g.moveTo(...a);
      g.lineTo(lerp(a[0], b[0], t), lerp(a[1], b[1], t));
      g.setLineDash([2, 8]);
      g.lineCap = 'round';
      g.lineWidth = 3.5;
      g.strokeStyle = '#fbf3f1';
      g.stroke();
      g.setLineDash([]);
    }
    this.pins.forEach((p, i) => {
      const [x, y] = this.xy(p.at);
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x - 4, y - 12, x - 13, y - 16, x - 13, y - 26);
      g.arc(x, y - 26, 13, Math.PI, 0);
      g.bezierCurveTo(x + 13, y - 16, x + 4, y - 12, x, y);
      g.fillStyle = i ? '#2e9e6b' : '#e4442e';
      g.strokeStyle = '#fbf3f1';
      g.lineWidth = 2.5;
      g.fill();
      g.stroke();
      g.beginPath();
      g.arc(x, y - 26, 4.6, 0, 7);
      g.fillStyle = '#fbf3f1';
      g.fill();
    });
  }
}

const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

export function start(root) {
  const all = [...root.querySelectorAll('.photos li')].map(li => ({
    at: li.dataset.at.split(',').map(Number),
    li,
    img: li.querySelector('img'),
    text: li.querySelector('p').innerHTML,
    clip: li.dataset.clip,
    hard: 'hard' in li.dataset,
  }));
  // two games: the first one, then the photos marked data-hard
  const sets = [all.filter(p => !p.hard), all.filter(p => p.hard)];
  let items = sets[0],
    letgo = () => {};
  const list = root.querySelector('.photos');
  list.hidden = true;
  const game = el(
    'div',
    'game',
    `<div class="shot"></div><p class="round" aria-live="polite"></p><div class="panel"><canvas class="world" tabindex="0" role="application" aria-label="World map. Click to place your pin, or use the arrow keys, plus, minus and Enter."></canvas><div class="zoom"><button type="button" aria-label="Zoom in">+</button><button type="button" aria-label="Zoom out">−</button></div><div class="verdict" aria-live="polite"></div><button type="button" class="go" disabled></button></div>`,
  );
  const swap = el('button', 'swap', 'Just show me the photos');
  swap.type = 'button';
  root.append(game, swap);
  // the same photos without the game: every picture back in the list, with its caption
  swap.onclick = () => {
    const off = list.hidden;
    letgo();
    if (off) all.forEach(p => p.li.prepend(p.img.closest('picture') || p.img));
    list.hidden = !off;
    game.hidden = off;
    swap.textContent = off ? 'Play the game instead' : 'Just show me the photos';
    if (!off) {
      begin(sets[0]);
    }
    root.scrollIntoView({ block: 'start' });
  };
  const $ = s => game.querySelector(s),
    shot = $('.shot'),
    go = $('.go'),
    verdict = $('.verdict'),
    round = $('.round');
  let i = 0,
    total = 0,
    guess = null,
    state = 'guess';
  const map = new World($('.world'), p => {
    guess = p;
    go.disabled = false;
    go.textContent = 'Guess';
  });
  map.load();
  const [zi, zo] = game.querySelectorAll('.zoom button');
  zi.onclick = () => map.zoom(1.7);
  zo.onclick = () => map.zoom(1 / 1.7);
  const begin = set => {
    items = set;
    i = total = 0;
    show();
  };
  const show = () => {
    state = 'guess';
    guess = null;
    const p = items[i],
      count = `Photo ${i + 1} of ${items.length}`;
    letgo();
    p.img.loading = 'eager';
    shot.replaceChildren(p.img.closest('picture') || p.img);
    letgo = p.clip ? spin(shot, p.clip, p.img.alt, () => (round.textContent = `${count}. Drag it to fly round.`)) : () => {};
    game.classList.remove('done', 'end');
    verdict.innerHTML = '';
    round.textContent = count;
    go.textContent = 'Put a pin on the map';
    go.disabled = true;
    map.pins = [];
    map.locked = false;
    map.fitTo = null;
    map.s = 0;
    map.x = 0.53;
    map.y = 0.22;
    map.size();
    const n = items[i + 1];
    if (n) n.img.loading = 'eager';
    if (n?.clip && !navigator.connection?.saveData) load(n.clip).catch(() => {});
  };
  go.onclick = () => {
    if (state === 'guess' && guess) {
      const p = items[i],
        d = km(guess, p.at),
        pts = Math.round(5000 * Math.exp(-Math.max(0, d - 0.3) / 1492.7));
      total += pts;
      state = 'shown';
      map.locked = true;
      map.pins.push({ at: p.at });
      game.classList.add('done');
      map.fitTo = [guess, p.at];
      map.reveal = 0;
      const t0 = performance.now(),
        run = t => {
          map.reveal = clamp((t - t0) / 700);
          map.draw();
          if (map.reveal < 1) requestAnimationFrame(run);
        };
      requestAnimationFrame(run);
      map.size();
      verdict.innerHTML = `<p><b>${num(pts)} points.</b> ${d < 1 ? 'Under 1 km' : num(d) + ' km'} away.</p><p>${p.text}</p>`;
      go.textContent = i + 1 < items.length ? 'Next photo' : 'See your score';
    } else if (state === 'shown' && i + 1 < items.length) {
      i++;
      show();
    } else if (state === 'shown') {
      state = 'end';
      const m = items.length * 5000,
        r = total / m;
      game.classList.add('end');
      round.textContent = '';
      verdict.innerHTML = `<p class="total"><b>${num(total)}</b> out of ${num(m)}.</p><p>${r > 0.97 ? 'Suspicious.' : r > 0.8 ? 'Good. You have done this before.' : r > 0.5 ? 'Not bad.' : 'Room for improvement.'}</p>`;
      const first = items === sets[0];
      go.textContent = !sets[1].length
        ? 'Play again'
        : first
          ? `Try ${WORD[sets[1].length]} harder ones`
          : `Play the first ${WORD[sets[0].length]} again`;
    } else begin(items === sets[0] && sets[1].length ? sets[1] : sets[0]);
  };
  show();
  window.__guess = { map, go };
}
