// The opening map. One relief painting in a projection centred halfway between
// Bangkok and Ascot, so the great circle between them is a straight line.
// Two closer paintings sit inside it for the zoom into the Gulf of Thailand.
import { program, FULLSCREEN, texture, upload, image, clamp, lerp, smooth, reduced } from './gl.js';

const R = 6371.0088,
  RAD = Math.PI / 180;
const LAT0 = 44.21596512771202 * RAD,
  LON0 = 64.76376010872775 * RAD;

export function project(lat, lon) {
  // degrees -> km on the map
  lat *= RAD;
  lon = lon * RAD - LON0;
  const k = Math.sqrt(2 / (1 + Math.sin(LAT0) * Math.sin(lat) + Math.cos(LAT0) * Math.cos(lat) * Math.cos(lon)));
  return [R * k * Math.cos(lat) * Math.sin(lon), R * k * (Math.cos(LAT0) * Math.sin(lat) - Math.sin(LAT0) * Math.cos(lat) * Math.cos(lon))];
}
export const BANGKOK = project(13.7563, 100.5018),
  ASCOT = project(51.4083, -0.675),
  GULF = [3972.944, -2838.191];
const HERO = 14000,
  NEAR = 3300,
  CLOSE = 825; // widths of the three paintings, km

// Direction to the sun, in the frame (east, north, up) at the centre of the map.
export function sun(date) {
  const n = date / 864e5 + 2440587.5 - 2451545,
    g = (357.528 + 0.9856003 * n) * RAD;
  const l = (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD,
    e = 23.439 * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(l)),
    ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const h = ra - (18.697374558 + 24.06570982441908 * n) * 15 * RAD - LON0; // longitude of the sun from the map centre
  const x = Math.cos(dec) * Math.sin(h),
    y0 = Math.cos(dec) * Math.cos(h),
    z = Math.sin(dec);
  return [x, z * Math.cos(LAT0) - y0 * Math.sin(LAT0), y0 * Math.cos(LAT0) + z * Math.sin(LAT0)];
}
export function sunAltitude(s, [x, y]) {
  // sine of the sun's height at a point on the map
  const rho = Math.hypot(x, y) / R || 1e-9,
    c = 2 * Math.asin(Math.min(1, rho / 2)),
    k = Math.sin(c) / (rho * R);
  return s[0] * x * k + s[1] * y * k + s[2] * Math.cos(c);
}

const FS = `
uniform vec2 uRes,uC; uniform float uUp; uniform float uK,uRot,uOn[4],uFade; uniform vec3 uSun,uNightText; uniform vec2 uGulf; uniform vec4 uWash;
uniform sampler2D uHero,uNear,uClose,uLights,uTiny; out vec4 o;
vec3 smp(sampler2D s,vec2 p,vec2 c,float w,out float inside){
  vec2 q=(p-c)/w; vec2 e=smoothstep(.5,.43,abs(q)); inside=e.x*e.y; return texture(s,vec2(q.x+.5,.5-q.y)).rgb; }
void main(){
  vec2 f=(gl_FragCoord.xy-uRes*.5-vec2(0.,uUp))*uK; float cs=cos(uRot),sn=sin(uRot);
  vec2 p=uC+vec2(cs*f.x+sn*f.y,-sn*f.x+cs*f.y); float i;
  vec3 c=smp(uTiny,p,vec2(0.),${HERO}.,i); vec3 h=smp(uHero,p,vec2(0.),${HERO}.,i); vec2 e=abs(p)/${HERO}.; float edge=smoothstep(.5,.496,max(e.x,e.y))*smoothstep(-.5,-.40,p.y/${HERO}.); c=mix(c,h,uOn[0]);
  vec3 n=smp(uNear,p,uGulf,${NEAR}.,i); c=mix(c,n,i*uOn[1]); n=smp(uClose,p,uGulf,${CLOSE}.,i); c=mix(c,n,i*uOn[2]);
  float rho=length(p)/${R}, cc=2.*asin(min(1.,rho*.5)); vec3 v=vec3(p/max(length(p),1e-3)*sin(cc),cos(cc));
  float alt=dot(v,uSun);
  // full daylight, a warm band at dusk, then a blue night with the cities on
  float night=smoothstep(.06,-.17,alt), dusk=exp(-pow((alt+.015)/.085,2.));
  vec3 lum=vec3(dot(c,vec3(.3,.55,.15)));
  vec3 nt=mix(lum,c,.62); nt=pow(nt,vec3(1.12))*vec3(.33,.42,.72)+vec3(.012,.018,.045);
  c=mix(c*(1.+.05*smoothstep(.1,.8,alt)),nt,night*uFade); c*=mix(vec3(1.),vec3(1.12,.86,.74),dusk*.55*uFade);
  vec2 q=p/${HERO}.; float L=texture(uLights,vec2(q.x+.5,.5-q.y)).r*uOn[3]*smoothstep(.0,-.16,alt)*uFade;
  c+=L*vec3(1.,.74,.38)*1.05; c=mix(c,vec3(1.,.93,.72),smoothstep(.55,1.,L)*.75);
  // calm ground under the introduction: the desert spreads a little, or the night does
  vec2 w=max(vec2(0.),(gl_FragCoord.xy-uWash.xy)/uWash.zw); float a=(1.-smoothstep(.45,1.08,mix(length(w*w),w.y*w.y,uNightText.z)))*uNightText.y;
  vec3 calm=mix(vec3(.957,.706,.365),vec3(.043,.085,.20),uNightText.x); c=mix(c,mix(calm,c,.16*(1.-uNightText.z*a)),a*mix(.93,1.,uNightText.z)); c=mix(c,calm,(1.-edge)*uNightText.z*uNightText.y);
  o=vec4(c,1.);
}`;

export class ReliefMap {
  constructor(gl, tiny) {
    this.gl = gl;
    this.prog = program(gl, FULLSCREEN, FS);
    this.tex = {
      hero: texture(gl, { mip: true }),
      near: texture(gl, { mip: true }),
      close: texture(gl, { mip: true }),
      lights: texture(gl, { mip: true, mono: true }),
      tiny: texture(gl),
    };
    const t = new Image();
    t.onload = () => upload(gl, this.tex.tiny, t);
    t.src = tiny;
    this.view = { cx: 0, cy: 0, k: 10, rot: 0 };
    this.born = performance.now();
  }
  load(big) {
    const go = (k, name) =>
      image('img/' + name).then(b => {
        upload(this.gl, this.tex[k], b);
        b.close?.();
      });
    return go('hero', big ? 'hero' : 'hero-s')
      .catch(() => {})
      .then(() => {
        this.ready = true;
        return Promise.allSettled([go('lights', 'lights'), go('near', 'gulf-1'), go('close', 'gulf-2')]);
      });
  }
  // p: 0 the whole route, 1 the Gulf of Thailand filling the screen
  frame(W, H, p) {
    // on tall screens the route sits in the upper part and the words go below it
    const tall = 1 - clamp((W / H - 0.8) / 0.25),
      Hs = H,
      up = H * 0.17 * tall * (1 - smooth(0.02, 0.3, p));
    H -= up * 2;
    const wide = clamp((W / H - 0.62) / 0.7),
      r0 = lerp(-27, 15, wide) * RAD,
      r1 = -24 * RAD;
    const cover = (w, r) => {
      const c = Math.abs(Math.cos(r)),
        s = Math.abs(Math.sin(r));
      return Math.min(w / (W * c + H * s), w / (W * s + H * c));
    };
    const k0 = cover(HERO, r0) * lerp(0.995, 0.93, tall),
      k1 = cover(CLOSE, r1) * 0.93,
      e = p * p * (3 - 2 * p) * 0.35 + p * 0.65;
    const k = k0 * Math.pow(k1 / k0, e),
      m = (k - k1) / (k0 - k1),
      rot = lerp(r1, r0, Math.pow(m, 0.35));
    Object.assign(this.view, { cx: GULF[0] * (1 - m), cy: GULF[1] * (1 - m), k, rot, W, H: Hs, up });
  }
  toScreen([x, y]) {
    const v = this.view,
      dx = x - v.cx,
      dy = y - v.cy,
      c = Math.cos(v.rot),
      s = Math.sin(v.rot);
    return [v.W / 2 + (dx * c - dy * s) / v.k, v.H / 2 - v.up - (dx * s + dy * c) / v.k];
  }
  toMap(sx, sy) {
    const v = this.view,
      fx = (sx - v.W / 2) * v.k,
      fy = (v.H / 2 - v.up - sy) * v.k,
      c = Math.cos(v.rot),
      s = Math.sin(v.rot);
    return [v.cx + c * fx + s * fy, v.cy - s * fx + c * fy];
  }
  // The light starts at midday and runs forward to the real time.
  clock(now) {
    if (this.fixed) return this.fixed;
    const t = Date.now();
    if (reduced) return t;
    const noon = Math.floor((t - 7.7 * 36e5) / 864e5) * 864e5 + 7.7 * 36e5,
      a = clamp((now - (this.start || (this.ready && (this.start = now + 900)) || now + 1e6)) / 3600);
    return a >= 1 ? t : noon + (t - noon) * (a * a * a * (a * (a * 6 - 15) + 10));
  }
  // True when nothing has moved since the last drawing, so there's no need to draw it again.
  settled(W, H, dpr, p) {
    const t = this.tex;
    const light = this.fixed ?? Math.floor(Date.now() / 15000);
    const key = [
      W,
      H,
      dpr,
      p,
      light,
      (this.nt ?? 0).toFixed(3),
      ...Object.values(this.wash || {}),
      ...Object.values(t).flatMap(q => [q.ready, q.on]),
    ].join();
    const same = key === this.key && (reduced || !!this.fixed || (this.start && performance.now() > this.start + 3700));
    this.key = key;
    return same;
  }
  draw(now, dpr) {
    const {
      gl,
      prog: { p, u },
      view: v,
      tex,
    } = this;
    this.s = sun(this.clock(now));
    gl.useProgram(p);
    gl.disable(gl.BLEND);
    [
      ['uHero', tex.hero],
      ['uNear', tex.near],
      ['uClose', tex.close],
      ['uLights', tex.lights],
      ['uTiny', tex.tiny],
    ].forEach(([n, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t.t);
      gl.uniform1i(u[n], i);
    });
    const on = [tex.hero, tex.near, tex.close, tex.lights].map(t => (t.on = clamp(t.on + (t.ready ? (reduced ? 1 : 0.06) : 0))));
    gl.uniform1fv(u.uOn, on);
    gl.uniform2f(u.uRes, v.W * dpr, v.H * dpr);
    gl.uniform2f(u.uC, v.cx, v.cy);
    gl.uniform2f(u.uGulf, ...GULF);
    gl.uniform1f(u.uK, v.k / dpr);
    gl.uniform1f(u.uRot, v.rot);
    gl.uniform3f(u.uSun, ...this.s);
    gl.uniform1f(u.uFade, this.fade ?? 1);
    const w = this.wash || { x: 0, y: 0, w: 1, h: 1, a: 0 };
    this.nt = lerp(this.nt ?? (w.night ? 1 : 0), w.night ? 1 : 0, 0.09);
    gl.uniform4f(u.uWash, w.x * dpr, w.y * dpr, w.w * dpr, w.h * dpr);
    gl.uniform3f(u.uNightText, this.nt, w.a, w.band ? 1 : 0);
    gl.uniform1f(u.uUp, v.up * dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
