// Draws the scene behind the first part of the page: the map, the dive, the way up.
import { asset, clamp, lerp, smooth, reduced } from './gl.js';
import { Dive, Sky } from './dive.js';
import { Diver } from './diver.js';
import { Fish } from './fish.js';
import { loadMesh } from './mesh.js';
import { ReliefMap, project, BANGKOK, ASCOT, GULF, sunAltitude } from './map.js';

const $ = (s, r = document) => r.querySelector(s);
const TINY =
  'data:image/webp;base64,UklGRgQDAABXRUJQVlA4IPgCAABQDgCdASowADAAPrVIn0snI6KhqrqsAOAWiWwAnTKEfjSBKx1eA4sJ7bM89P6Pd5w3mCzaED7wHv7vEDPla3djsB0jm6qgqqMjRux2Nx129Z/hI1iQJUlAs1LdYA1PfcA4k/Pgs2X6nPLehYI+ya0huo+crfR2FrcE9MAA/vy/KHyN4sCAMVciH6m10WwNmWNlu7nUSwqzrtjqhfVc/Tz5NE32btO/khypoF72WZL3Gnx+sNrakN4IUR612552iuRmfvD7ILv0RYe9kaMhvO7Ev1L/3Kz7y8JhV0RnjIA6iiF4qjXq5Z5JDRvtFqPWhNVhALbboCdmtIaU2YguO4uh3+xxdtSQrLBRpu4BFOcX8OUfdSCM/g+92Cq31ZwAxN6KTQ7upfuAxoVfYSLwFfzhUxoI7JPmo51AEItdmAVHaLwnH8mhPTIw+Tut0OFBRh6ZO2yDnYHc1wcCGXhviXkJwhklbGQqRd38W918FpGwl6dq63KkcPnu3BWjpWK6N5gPmWmq8ujATf2ZYM/VFMi0sZATBS8P4tT5RDIKhhwgjfEb1TNg7CTZO5QjekA8QTfb9rlexs7ejMyQ1doOJdr2brEbVK0xVlbEOBLBvS7iu1vXPnS2J6XSGPI4PuSdZnpDgy/ZDTeXOjlr84+v8/5u+uSEj4SZm0kDTqkM4B59k9lyIaRhW/tRmEuODaIVP30qES/SsiDkXAuk3L3aY6P45LW35J7LqMoAlXXqyMxhWSCdBYsfPpttDdwm7WMiuiYVQFazfrF8QZ1fgC2nsjLOdL253SD+FEMzZrJ5h+IZPMLqMq2rwQcR1lFEz6vV8iiWX27uZwERtdLtaQsOm2g5ufvZA7t7a+1We5LjOc1kZmlMNL2C6sdjJGNfHrfx/8sl12F+zsNTscyKP2PzIwFVzlTVx1oQU4WCM7xpB6qSNfyr0VU1d5oFWumErhBYyrVHblSvpn/vN8lgxTRS855yo58Muz85kFAhksKZRwW4Q6ZKC/B7ORgA';
const canvas = $('#scene'),
  hero = $('.hero'),
  dive = $('.dive'),
  lift = $('.lift');
const gl =
  self.DecompressionStream &&
  canvas.getContext('webgl2', { antialias: devicePixelRatio < 2, alpha: false, depth: true, powerPreference: 'high-performance' });
if (!gl) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: asset('plain.css') })); // still pictures instead

const DEPTH = 32.9; // metres of water on the page
let W = 0,
  H = 0,
  dpr = 1,
  M = 140,
  quality = 1,
  tops = {},
  words = [];
function measure() {
  W = innerWidth;
  H = canvas.clientHeight || innerHeight;
  dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5.2e6 / (W * H))) * quality;
  const w = Math.round(W * dpr),
    h = Math.round(H * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  M = dive.offsetHeight / DEPTH;
  const y = e => e.getBoundingClientRect().top + scrollY;
  tops = { hero: y(hero), dive: y(dive), lift: y(lift), liftEnd: y(lift) + lift.offsetHeight };
  words = [...dive.querySelectorAll('.at')].map(e => [
    e.offsetLeft,
    tops.dive + e.offsetTop,
    e.offsetLeft + e.offsetWidth,
    tops.dive + e.offsetTop + e.offsetHeight,
  ]);
}
// A slow device gets fewer pixels rather than fewer frames.
const pace = { ms: 16, n: 0 };
function keepUp(ms) {
  if (ms > 250 || state.full) return;
  pace.ms = lerp(pace.ms, ms, 0.06);
  if (++pace.n > 40 && pace.ms > 25 && quality > 0.42) {
    quality *= 0.8;
    pace.n = 0;
    pace.ms = 16;
    measure();
  }
}

// ---- opening map: labels, route and the little plane --------------------------
const el = {
  bkk: $('.place.bkk'),
  asc: $('.place.asc'),
  dist: $('.place.dist'),
  gulf: $('.place.gulf'),
  intro: $('.intro'),
  svg: $('.route'),
  now: $('.now'),
  h1: $('.intro h1'),
};
const path = { bg: $('.route-bg'), line: $('.route-line'), done: $('.route-done'), a: $('.dot.a'), b: $('.dot.b'), plane: $('.plane') };
const at = (e, x, y, o = 1) => {
  e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  e.style.opacity = o;
};
const time = z => new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit' }).format(new Date());
function tickClock() {
  $('.t-bkk').textContent = time('Asia/Bangkok');
  $('.t-asc').textContent = time('Europe/London');
  el.now.hidden = false;
}
tickClock();
setInterval(tickClock, 5000);

// ---- menu ---------------------------------------------------------------------
const menu = $('.menu'),
  menuBtn = $('.menu button');
const openMenu = on => {
  menu.classList.toggle('open', on);
  menuBtn.setAttribute('aria-expanded', on);
};
menuBtn.onclick = () => openMenu(!menu.classList.contains('open'));
addEventListener('keydown', e => {
  if (e.key === 'Escape' && menu.classList.contains('open')) {
    openMenu(false);
    menuBtn.focus();
  }
});
addEventListener('pointerdown', e => {
  if (!menu.contains(e.target)) openMenu(false);
});
menu.addEventListener('click', e => {
  if (e.target.closest('ul a')) openMenu(false);
});
// Past the first screen it's one button, which gets out of the way going down and comes back going up.
let was = scrollY;
const away = () => {
  const y = scrollY,
    far = y > innerHeight * 0.5;
  menu.classList.toggle('away', far);
  if (Math.abs(y - was) > 6) {
    menu.classList.toggle('tuck', far && y > was && !menu.contains(document.activeElement));
    if (y !== was && menu.classList.contains('open')) openMenu(false);
    was = y;
  }
};
away();
addEventListener('scroll', away, { passive: true });
// The way down to the dive is worth seeing, so go there slowly. Everything else jumps.
$('.menu a[href="#diving"]').addEventListener('click', e => {
  if (reduced || !gl || scrollY > tops.dive) return;
  e.preventDefault();
  const a = scrollY,
    b = tops.dive - H * 0.12,
    t0 = performance.now(),
    T = (3800 * (b - a)) / b;
  let stop = false;
  const off = () => (stop = true),
    ev = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  ev.forEach(n => addEventListener(n, off, { once: true, passive: true }));
  const go = now => {
    if (stop) return;
    const k = clamp((now - t0) / T);
    scrollTo(0, lerp(a, b, k * k * (3 - 2 * k)));
    if (k < 1) requestAnimationFrame(go);
    else {
      history.replaceState(null, '', '#diving');
      ev.forEach(n => removeEventListener(n, off));
    }
  };
  requestAnimationFrame(go);
});

function drawLabels(map, p, now) {
  const o = 1 - (W / H < 0.9 ? smooth(0.01, 0.1, p) : smooth(0.1, 0.34, p)),
    show = o > 0.001;
  el.svg.style.opacity = o;
  el.svg.style.visibility = show ? '' : 'hidden';
  const a = map.toScreen(BANGKOK),
    b = map.toScreen(ASCOT),
    wide = W > 760;
  const g = map.toScreen(GULF);
  at(el.gulf, g[0] - el.gulf.offsetWidth / 2, g[1] - 20, smooth(0.62, 0.8, p) * (1 - smooth(0.97, 1, p)));
  if (show) {
    const d = `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`,
      ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const T = 16000,
      u = reduced ? 0.55 : clamp(((now - map.born - 1400) % (T + 2500)) / T),
      q = u * u * (3 - 2 * u),
      x = lerp(a[0], b[0], q),
      y = lerp(a[1], b[1], q);
    path.bg.setAttribute('d', d);
    path.line.setAttribute('d', d);
    path.done.setAttribute('d', `M${a[0]} ${a[1]}L${x} ${y}`);
    for (const [c, e] of [
      [a, path.a],
      [b, path.b],
    ]) {
      e.setAttribute('cx', c[0]);
      e.setAttribute('cy', c[1]);
    }
    path.plane.setAttribute('transform', `translate(${x} ${y}) rotate(${(ang * 180) / Math.PI}) scale(${wide ? 1.5 : 1.2})`);
    const m = map.toScreen([(BANGKOK[0] + ASCOT[0]) / 2, (BANGKOK[1] + ASCOT[1]) / 2]);
    if (wide) {
      at(el.bkk, Math.min(a[0] + 18, W - el.bkk.offsetWidth - 16), a[1] + 10, o);
      at(el.asc, b[0] - 8, b[1] - el.asc.offsetHeight - 18, o);
      at(el.dist, m[0] + 14, m[1] - 40, o);
    } else {
      at(el.bkk, Math.min(a[0] - el.bkk.offsetWidth * 0.5, W - el.bkk.offsetWidth - 14), a[1] + 14, o);
      at(el.asc, b[0] + 16, b[1] - 14, o);
      at(el.dist, m[0] + 16, m[1] - 22, o);
    }
  } else [el.bkk, el.asc, el.dist].forEach(e => (e.style.opacity = 0));
  // dark ink by day, light by night, judged where the text actually sits
  const r = el.intro.getBoundingClientRect(),
    s = map.s,
    top = el.h1.getBoundingClientRect().top;
  const tall = W / H < 0.9,
    night = s ? sunAltitude(s, tall ? map.toMap(W * 0.5, top - H * 0.05) : map.toMap(r.left + r.width * 0.4, (top + r.bottom) / 2)) < -0.03 : false;
  el.intro.classList.toggle('night', night);
  map.wash = tall
    ? { x: 0, y: 0, w: W, h: (H - top) * 1.16, a: 1 - smooth(0.2, 0.34, p), night, band: true }
    : { x: 0, y: H - r.bottom, w: (r.left + r.width) * 1.24, h: (r.bottom - top) * 1.32, a: show ? 1 : 0, night };
}

// ---- frame loop ---------------------------------------------------------------
let map, sea, air, drone;
if (gl) {
  map = new ReliefMap(gl, TINY);
  sea = new Dive(gl);
  air = new Sky(gl);
  const big = Math.max(innerWidth, innerHeight) * Math.min(devicePixelRatio, 2) > 1300 && innerWidth > 700;
  map
    .load(big)
    .then(() => sea.load(big))
    .catch(() => {});
  sea.fish = new Fish(gl);
  loadMesh(gl, asset('img/diver.mesh')).then(
    m => {
      sea.diver = new Diver(gl, m);
    },
    () => {},
  );
}
const state = {
  get W() {
    return W;
  },
  get H() {
    return H;
  },
  get M() {
    return M;
  },
  get tops() {
    return tops;
  },
  map,
  sea,
  gl,
};
if (location.hostname === '127.0.0.1') window.__me = state; // for tests
if (gl) {
  // phones drop the drawing when a page sits in the background: draw again, or start over if it's gone
  addEventListener('visibilitychange', () => (map.key = ''));
  addEventListener('pageshow', () => (map.key = ''));
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => location.reload());
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!gl || state.hold) return;
  const y = scrollY,
    dt = Math.min(0.05, (now - last) / 1000),
    ms = now - last;
  last = now;
  if (y > tops.liftEnd) return;
  keepUp(ms);
  const surface = tops.dive - y,
    t = reduced ? 9 : now / 1000,
    floor = DEPTH - H / M;
  const q = clamp((y - tops.lift) / (tops.liftEnd - H - tops.lift)),
    up = smooth(0.02, 0.56, q);
  const c = sea.cam;
  c.d = y < tops.lift ? Math.min(-surface / M, floor) : lerp(floor, -H / M - 1.2, up);
  const alt = 122 * smooth(0.5, 0.86, q) ** 1.6;
  const p = clamp((y - H * 0.12) / (tops.dive - H * 1.12));
  if (surface > 0 && c.d <= -H / M - 1 && map.settled(W, H, dpr, p)) return drawLabels(map, p, now); // the map is at rest: only the plane moves
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0.039, 0.224, 0.4, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  if (surface > 0) {
    map.frame(W, H, p);
    map.draw(now, dpr);
    drawLabels(map, p, now);
  } else {
    hide();
    if (c.d < 1 && q > 0) air.draw(W, H, dpr, t, alt);
  }
  if (c.d > -H / M - 1) {
    const deep = c.d + (H * 0.46) / M;
    c.x = drift(deep);
    sea.keep = clear(y);
    pose(t, dt, deep, q);
    sea.draw(W, H, M, dpr, t);
    sea.fish.draw(sea, W, H, M, dpr, t, dt);
    sea.diver?.draw(sea, W, H, M, dpr, t);
  }
  if (q > 0.1 && !drone) {
    drone = {};
    import('./quad.js')
      .then(m => m.Quad.create(gl))
      .then(d => {
        drone = d;
      });
  }
  if (drone?.body && q > 0.42) {
    // the quad takes over once we're out of the water
    const k = smooth(0.42, 0.78, q),
      wide = W > 760,
      px = Math.min(W * (wide ? 0.15 : 0.21), H * 0.24),
      mx = clamp((mouse.x - W * 0.6) / W, -0.6, 0.6),
      my = clamp((mouse.y - H * 0.4) / H, -0.5, 0.5);
    const lean = [0.42 + my * 0.5 - (1 - k) * 0.3, mx * 0.7 + 0.05 * Math.sin(t * 1.3)],
      turn = lean3(lean, -2.3 + mx * 0.5);
    drone.draw({
      turn,
      at: [(W * (wide ? 0.2 : 0.04)) / 100, 0, (H * lerp(-0.85, wide ? 0.1 : 0.16, k) + 7 * Math.sin(t * 1.6)) / 100],
      s: px / 100,
      view: [200 / W, 200 / H, 0, 0],
      dt,
    });
  }
  notes(c.d + (H * 0.46) / M, q, alt, now);
}
// where the words are on screen right now, for the fish and the diver
const keep = new Float32Array(20),
  clear = y => {
    words.forEach((r, i) => i < 5 && keep.set([r[0] * dpr, (r[1] - y) * dpr, r[2] * dpr, (r[3] - y) * dpr], i * 4));
    return keep;
  };
// pitch and roll as seen by the camera, on top of a heading
const lean3 = ([p, r], yaw) => {
  const cp = Math.cos(p),
    sp = Math.sin(p),
    cr = Math.cos(r),
    sr = Math.sin(r),
    cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    m = [
      [cr, 0, sr],
      [sp * sr, cp, -sp * cr],
      [-cp * sr, sp, cp * cr],
    ];
  return m.flatMap(([a, b, c]) => [a * cy + b * sy, -a * sy + b * cy, c]);
};
const hide = () => {
  if (el.svg.style.visibility !== 'hidden') {
    el.svg.style.visibility = 'hidden';
    [el.bkk, el.asc, el.dist, el.gulf].forEach(e => (e.style.opacity = 0));
  }
};

// The dive computer, and what it says on the way up.
const comp = { box: $('.computer'), n: $('.computer b'), s: $('.computer span'), stop: 180 },
  liftText = { stop: $('.stop'), sky: $('.sky') };
function notes(deep, q, alt, now) {
  const d = clamp(deep, 0, 30),
    under = deep > 0 && deep < 99;
  comp.box.style.opacity = deep > 0.2 ? 1 : 0;
  if (under) {
    const red = 100 * Math.exp(-0.34 * d),
      stopping = q > 0 && d > 3.4 && d < 6.6;
    if (stopping) comp.stop = Math.max(0, comp.stop - (now - (comp.t || now)) / 1000);
    comp.n.textContent = d.toFixed(1);
    comp.s.textContent = stopping
      ? `Stop ${Math.floor(comp.stop / 60)}:${String(Math.floor(comp.stop % 60)).padStart(2, '0')}`
      : q > 0 && d <= 3.4
        ? comp.stop > 0
          ? 'Stop skipped'
          : 'Stop done'
        : `Red light left: ${red >= 10 ? red.toFixed(0) : red >= 1 ? red.toFixed(1) : red >= 0.1 ? red.toFixed(1) : 'none'}${red >= 0.1 ? '%' : ''}`;
  }
  comp.t = now;
  liftText.stop.style.opacity = smooth(0.24, 0.3, q) * (1 - smooth(-0.02, 0.1, (-sea.cam.d * M) / H));
  liftText.sky.style.opacity = smooth(0.7, 0.78, q);
  liftText.sky.querySelector('b').textContent = Math.round(Math.min(alt, 120)) + '\u00a0m';
}

// ---- the dive -----------------------------------------------------------------
// where the camera drifts sideways on the way down: [depth, x]
const DRIFT = [
    [0, -1.5],
    [23, -1.5],
    [26, -0.9],
    [30, -1.9],
  ],
  DRIFT_NARROW = [
    [0, -1.5],
    [16.5, -1.5],
    [20.5, 0.25],
    [24, 0.25],
    [27, -0.4],
    [30, -1.3],
  ];
const drift = d => {
  const T = W > 760 ? DRIFT : DRIFT_NARROW;
  let i = T.findIndex(q => q[0] > d);
  if (i < 0) i = T.length - 1;
  if (!i) return T[0][1];
  const [a, b] = [T[i - 1], T[i]];
  return lerp(a[1], b[1], smooth(a[0], b[0], d));
};
const mouse = { x: 0, y: 0, seen: -1e9 };
addEventListener(
  'pointermove',
  e => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.seen = performance.now();
  },
  { passive: true },
);
addEventListener(
  'touchmove',
  e => {
    const q = e.touches[0];
    mouse.x = q.clientX;
    mouse.y = q.clientY;
    mouse.seen = performance.now();
  },
  { passive: true },
);
const diver = { x: 0, d: 0 };
function pose(t, dt, deep, q) {
  const c = sea.cam,
    sx = W > 760 ? Math.max(W * 0.6, Math.max(...words.map(r => r[2])) + 24 + M * 1.25) : W * 0.56; // beside the words, not over them
  diver.d = clamp(deep, q > 0 ? 0.45 : 0.9, 29.4);
  diver.x = c.x + (sx - W / 2) / M;
  const idle = performance.now() - mouse.seen > 5000,
    tx = idle ? diver.x + 2.2 + 1.1 * Math.sin(t * 0.35) : c.x + (mouse.x - W / 2) / M,
    td = idle ? diver.d + 1.4 + 0.8 * Math.sin(t * 0.27 + 1) : c.d + mouse.y / M;
  if (Math.hypot(tx - sea.aim.x, td - sea.aim.d) > 6) {
    sea.aim.x = tx;
    sea.aim.d = td;
  } // after a jump
  const k = 1 - Math.exp(-dt * 7),
    b = sea.behind(sea.aim.x, sea.aim.d);
  sea.aim.x += (tx - sea.aim.x) * k;
  sea.aim.d += (td - sea.aim.d) * k;
  sea.aim.y += ((b ?? 5) - sea.aim.y) * (1 - Math.exp(-dt * 5));
  const D = sea.diver;
  if (D) {
    D.scale = W > 760 ? 1 : 0.82;
    D.update(dt, t, diver.x, diver.d + 0.05 * Math.sin(t * 0.8), sea.aim);
    sea.hand = D.hand;
  }
  sea.power = D ? smooth(11, 14, deep) : 0;
}
measure();
addEventListener('resize', measure);
document.fonts?.ready.then(measure);
new ResizeObserver(measure).observe(document.body);
requestAnimationFrame(frame);

// ---- further down the page, loaded when it gets close ---------------------------
const near = (sel, fn, px = 900) => {
  const e = $(sel);
  if (!e) return;
  new IntersectionObserver(
    (r, o) => {
      if (r[0].isIntersecting) {
        o.disconnect();
        fn(e);
      }
    },
    { rootMargin: `${px}px 0px` },
  ).observe(e);
};
near('#orbit', e => import('./orbit.js').then(m => m.start(e)), 2600);
near('#guess', e => import('./guess.js').then(m => m.start(e)));
near('#staff', e => import('./music.js').then(m => m.start(e)));
near('#quad', e => import('./quad.js').then(m => m.hangar(e)));
