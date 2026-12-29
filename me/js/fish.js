// Fish. Six painted species in schools that wander about, and keep clear of the diver.
import { program, texture, upload, image, clamp } from './gl.js';
import { WATER, REEF } from './dive.js';

const N = 10, VS = `
layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; uniform vec2 uRes,uCam; uniform float uM,uT;   // x, depth, distance, size ; facing, species, phase, tilt
out vec2 vU; out vec3 vP; out float vS;
void main(){ float u=float(gl_VertexID/2)/${N}., v=float(gl_VertexID&1); float w=aB.z+uT*(5.+3.*fract(aB.z*7.))/(.5+aA.w*1.4), k=(1.-u)*(1.-u), s=sin(w-(1.-u)*2.4);
  float x=(u-.5)*(1.-.05*k*s*s)*1.5, y=(v-.5); vec2 p=vec2(x*aB.x+k*s*.05*(1.-abs(aB.x)),y); float t=aB.w*sign(aB.x); p=vec2(p.x-p.y*t,p.y+p.x*t)*aA.w/1.5*vec2(1.,1.);
  vP=vec3(aA.x+p.x,aA.y+p.y,aA.z); vec2 q=(vP.xy-uCam)*uM; gl_Position=vec4(q.x*2./uRes.x,1.-q.y*2./uRes.y,0.,1.); vU=vec2((u+mod(aB.y,3.))/3.,(v+floor(aB.y/3.))/2.); vS=1.+.22*k*s; }`;
const FS = `
in vec2 vU; in vec3 vP; in float vS; out vec4 o; uniform vec2 uRes,uCam; uniform float uM,uT; uniform sampler2D uFish,uDepth; uniform vec4 uWin,uKeep[5];
${WATER}
void main(){ vec4 c=texture(uFish,vU); if(c.a<.02) discard; vec2 uv=(vP.xy-uWin.xy)/uWin.zw; if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){ float k=texture(uDepth,uv).r; if(k>.2&&(1.-clamp((k-.251)/.749,0.,1.))*27.-9.<vP.z-.2) discard; }
  vec3 a=lin(c.rgb)*vS; float d=vP.y; vec3 l=ambient(a,d)*.95+a*torch(vec3(vP.x,-d,vP.z),vec3(0.,.25,-.97),1.)*.8; float f=1.-exp(-max(vP.z+1.5,0.)*.060); vec2 s=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); for(int i=0;i<5;i++) c.a*=smoothstep(0.,1.,length(max(max(uKeep[i].xy-s,s-uKeep[i].zw),0.))/(uM*.45)+.08); o=vec4(mix(tone(l),veil(d),f),c.a*smoothstep(.1,.5,d)); }`;

const SCHOOLS = [ // species, how many, x, depth, distance, sweep x, sweep depth, speed, spread x, spread depth, size
  [0, 30, 0, 7.2, 4, 9, 1.1, .11, 1.5, .55, .25], [3, 9, 1, 11, 9.5, 11, 1.0, -.075, 1.8, .8, .78], [0, 44, 1, 15.6, 2.6, 8, 1.3, .095, 1.9, .75, .24], [2, 13, .2, 19.6, 3.4, 1.9, .7, .21, 1.3, .9, .17], [1, 5, 2.9, 20.6, 1.6, 1.5, .8, .13, .55, .45, .27],
  [0, 26, 2, 25.4, 1.2, 6.5, .9, -.10, 1.4, .55, .23], [5, 3, 3, 26.4, 1.5, 3.2, .7, .10, 1.2, .5, .46], [4, 3, .25, 29.3, 1.6, .22, .10, .8, .16, .08, .12], [4, 3, 4.75, 22.0, 3.2, .2, .10, .7, .16, .08, .12], [1, 3, -3.2, 27.4, .8, 1.4, .5, -.12, .5, .4, .25], [2, 8, -5.4, 28.4, 2.0, 1.6, .5, .17, 1.0, .5, .16]];

export class Fish {
  constructor(gl) {
    this.gl = gl; this.prog = program(gl, VS, FS); this.tex = texture(gl, { mip: true }); image('img/fish').then(b => { upload(gl, this.tex, b); this.ready = true; }, () => {});
    let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, n = () => (r() + r() + r() - 1.5) * 1.4; this.f = [];
    SCHOOLS.forEach((q, i) => { for (let k = 0; k < q[1]; k++) this.f.push({ q, i, ox: n() * q[8], od: n() * q[9], oz: n() * .7, ph: r() * 6.28, sz: q[10] * (.82 + r() * .36), sp: .8 + r() * .5, lag: r() * .5, face: 1, px: 0 }); });
    this.f.sort((a, b) => b.q[4] + b.oz - a.q[4] - a.oz); this.a = new Float32Array(this.f.length * 8); this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.a.byteLength, gl.DYNAMIC_DRAW);
    for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
  }
  draw(sea, W, H, M, dpr, t, dt, keep) {
    if (!this.ready) return; const { gl, prog: { p, u }, a } = this, D = sea.diver; let n = 0; const y0 = sea.cam.d - 1, y1 = sea.cam.d + H / M + 1;
    for (const f of this.f) {
      const q = f.q, w = t * q[7] * 2 - f.lag * .25 + f.i * 1.9; let x = q[2] + Math.sin(w) * q[5] + f.ox + .10 * Math.sin(t * f.sp + f.ph), d = q[3] + Math.sin(w * 1.7 + f.i) * q[6] + f.od + .07 * Math.sin(t * f.sp * 1.3 + f.ph * 2);
      if (D) { const dx = x - D.x, dy = d - D.d, r = Math.hypot(dx * .7, dy), k = Math.max(0, 1.35 - r) * .9; f.kx = (f.kx || 0) + (dx / (r + .1) * k - (f.kx || 0)) * Math.min(1, dt * 3); f.ky = (f.ky || 0) + (dy / (r + .1) * k - (f.ky || 0)) * Math.min(1, dt * 3); x += f.kx; d += f.ky; }
      const vx = Math.cos(w) * q[7] * 2 * q[5] + .10 * f.sp * Math.cos(t * f.sp + f.ph) * .6, want = clamp(vx * 6, -1, 1), vd = Math.cos(w * 1.7 + f.i) * q[7] * 3.4 * q[6]; f.face += (want - f.face) * Math.min(1, dt * 2.5); if (d < y0 || d > y1) continue;
      a.set([x, Math.max(d, .5), q[4] + f.oz, f.sz, Math.abs(f.face) < .12 ? .12 * (f.face < 0 ? -1 : 1) : f.face, q[0], f.ph, clamp(vd * .5, -.35, .35)], n++ * 8);
    }
    if (!n) return; gl.useProgram(p); sea.uniforms(u, W, H, M, dpr, t); gl.uniform4f(u.uWin, REEF.x, REEF.d, REEF.w, REEF.h); gl.uniform4fv(u.uKeep, keep); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex.t); gl.uniform1i(u.uFish, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sea.tex.depth.t); gl.uniform1i(u.uDepth, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, a, 0, n * 8); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (N + 1) * 2, n); gl.bindVertexArray(null);
  }
}
