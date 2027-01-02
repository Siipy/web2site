// The FPV quad. Used twice: small over the sea, and big in the Building section.
import { program, clamp, asset } from './gl.js';
import { MeshPass, MESH_VS, loadMesh, rot, apply } from './mesh.js';

const FS = `
in vec3 vS,vN,vC,vP; in float vA,vG; out vec4 o; uniform float uAlpha; uniform mat3 uTurn;
vec3 lin(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
vec3 srgb(vec3 c){ c=max(c,0.); return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); }
vec3 sky(vec3 r,float rough){                        // soft daylight: bright overhead, warm from the ground, one window
  float h=r.z; vec3 c=mix(vec3(.62,.50,.34),vec3(.80,.92,1.),smoothstep(-.35-rough,.25+rough,h)); c=mix(c,vec3(.50,.76,1.),smoothstep(.2,1.,h)*.7);
  float k=dot(r,normalize(vec3(-.45,-.62,.72))); c+=vec3(1.,.95,.85)*smoothstep(1.-.10-rough*.9,1.-.02,k)*(3.4-2.9*rough); return c; }
void main(){
  vec3 n=normalize(vN), v=vec3(0.,-1.,0.); if(dot(n,v)<-.25&&uAlpha<1.) n=-n; vec3 a=lin(vC); float g=vG, metal=smoothstep(.65,.95,g), ao=vA;
  if(abs(g-.62)<.012){ vec2 q=(vP.xy+vP.z*.7)*13.; vec2 i=floor(q); float w=mod(i.x+i.y,4.)<2.?1.:0.; vec2 f=fract(q)-.5; float t=w>.5?f.y:f.x; vec3 tx=uTurn*(w>.5?vec3(0.,1.,0.):vec3(1.,0.,0.)); n=normalize(n+tx*t*.55); a*=mix(.75,1.5,w); g=.72; metal=.15; }   // carbon weave
  float ndv=clamp(dot(n,v),0.,1.), fr=.04+.96*pow(1.-ndv,5.); vec3 r=reflect(-v,n); float rough=1.-g;
  vec3 d=a*sky(n,.9)*.78*mix(.16,1.,ao), s=sky(r,rough*.8)*mix(vec3(fr),a*1.25,metal)*mix(.25,1.,g)*mix(.3,1.,ao);
  vec3 c=d*(1.-metal*.8)+s; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); o=vec4(srgb(c)*uAlpha,uAlpha);
}`;
const DISC_VS = `uniform mat3 uTurn; uniform vec3 uAt; uniform vec4 uView; uniform float uR; out vec2 q;
void main(){ q=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5)*2.-1.; vec3 w=uTurn*vec3(q*uR,0.)+uAt; gl_Position=vec4(w.x*uView.x+uView.z,w.z*uView.y+uView.w,w.y*.08,1.); }`;
const DISC_FS = `in vec2 q; out vec4 o; uniform float uA,uSpin; void main(){ float r=length(q); if(r>1.) discard; float a=atan(q.y,q.x), b=0.; for(int i=0;i<3;i++){ float d=mod(a-uSpin-float(i)*2.0944+r*.35,6.2832); b+=smoothstep(1.5,.0,d)*.5+smoothstep(.30,.0,min(d,6.2832-d))*.35; }
  float k=(.16+.36*b)*smoothstep(1.,.97,r)*smoothstep(.09,.16,r)+.20*smoothstep(.03,.0,abs(r-.975)); k*=uA; o=vec4(vec3(.06,.44,.55)*k,k); }`;

let parts;
export class Quad {
  static async create(gl) {
    const q = new Quad();
    [q.body, q.prop] = await Promise.all([loadMesh(gl, asset('img/quad.mesh')), loadMesh(gl, asset('img/prop.mesh'))]);
    q.gl = gl;
    q.pass = new MeshPass(gl, FS);
    q.disc = program(gl, DISC_VS, DISC_FS);
    q.vao = gl.createVertexArray();
    q.bones = new Float32Array(Array(12).fill([1, 0, 0, 0]).flat());
    q.spin = 0;
    q.rpm = 1;
    return q;
  }
  // turn: 3x3 row-major, at: metres on screen plane, s: size, view: see mesh.js
  draw({ turn, at, s, view, dt }) {
    const { gl, pass, disc } = this,
      m = turn.map(v => v * s),
      u = pass.prog.u;
    this.spin += dt * (1.5 + this.rpm * 9);
    gl.useProgram(pass.prog.p);
    gl.disable(gl.BLEND);
    gl.uniform1f(u.uAlpha, 1);
    pass.draw(this.body, { bones: this.bones, turn: m, at, view });
    this.body.motors.forEach((p, i) => {
      const w = apply(m, p),
        a = this.spin * (i % 3 ? -1 : 1),
        c = Math.cos(a),
        sn = Math.sin(a),
        z = [c, -sn, 0, sn, c, 0, 0, 0, 1],
        t = [0, 1, 2].flatMap(r => [0, 1, 2].map(k => m[r * 3] * z[k] + m[r * 3 + 1] * z[3 + k] + m[r * 3 + 2] * z[6 + k])),
        pos = at.map((v, k) => v + w[k]);
      gl.useProgram(pass.prog.p);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(u.uAlpha, this.rpm > 0.3 ? 0.34 : 1);
      pass.draw(this.prop, { bones: this.bones, turn: t, at: pos, view });
      if (this.rpm > 0.3) {
        gl.useProgram(disc.p);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.uniformMatrix3fv(disc.u.uTurn, false, [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]);
        const up = apply(m, [0, 0, 0.04]);
        gl.uniform3f(disc.u.uAt, ...pos.map((v, k) => v + up[k]));
        gl.uniform4f(disc.u.uView, ...view);
        gl.uniform1f(disc.u.uR, 0.66);
        gl.uniform1f(disc.u.uSpin, a * 0.6);
        gl.uniform1f(disc.u.uA, 1);
        gl.bindVertexArray(this.vao);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindVertexArray(null);
        gl.depthMask(true);
        gl.disable(gl.DEPTH_TEST);
      }
    });
  }
}
// The one in the Building section, on its own canvas. Tilts with the cursor, a drag, or the phone itself.
export async function hangar(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return;
  const q = await Quad.create(gl),
    box = canvas.parentElement,
    still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let on = false,
    tx = 0.25,
    ty = 0.2,
    x = 0,
    y = 0,
    last = 0,
    seen = -1e9,
    yaw = 0;
  new IntersectionObserver(
    e => {
      const was = on;
      on = e[0].isIntersecting;
      if (on && !was) {
        last = performance.now();
        requestAnimationFrame(frame);
      }
    },
    { rootMargin: '10%' },
  ).observe(box);
  const aim = (px, py) => {
    const r = box.getBoundingClientRect();
    tx = clamp((px - r.left - r.width / 2) / (r.width * 0.5), -1, 1);
    ty = clamp((py - r.top - r.height / 2) / (r.height * 0.5), -1, 1);
    seen = performance.now();
  };
  addEventListener('pointermove', e => on && (e.pointerType !== 'touch' || box.contains(e.target)) && aim(e.clientX, e.clientY), { passive: true });
  box.addEventListener('touchmove', e => aim(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
  let b0;
  addEventListener('deviceorientation', e => {
    if (!on || e.beta == null || (performance.now() - seen < 1500 && b0 === undefined)) return;
    b0 ??= e.beta;
    tx = clamp(e.gamma / 32, -1, 1);
    ty = clamp((e.beta - b0) / 28, -1, 1);
  });
  function frame(now) {
    if (!on) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000),
      t = now / 1000;
    last = now;
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      d = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    const k = 1 - Math.exp(-dt * 6),
      idle = now - seen > 6000 && b0 === undefined;
    x += ((idle ? 0.35 * Math.sin(t * 0.5) : tx) - x) * k;
    y += ((idle ? 0.3 * Math.sin(t * 0.37 + 1) : ty) - y) * k;
    q.rpm = still ? 0 : 1;
    yaw += (-2.25 + x * 0.25 - yaw) * (yaw ? k : 1);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const cam = 0.52,
      tilt = (a, b, c) => {
        const [p, r] = [a, b],
          cp = Math.cos(p),
          sp = Math.sin(p),
          cr = Math.cos(r),
          sr = Math.sin(r),
          X = [1, 0, 0, 0, cp, -sp, 0, sp, cp],
          Y = [cr, 0, sr, 0, 1, 0, -sr, 0, cr],
          mm = (A, B) => [0, 1, 2].flatMap(i => [0, 1, 2].map(j => A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]));
        return mm(mm(X, Y), c);
      };
    const turn = tilt(cam + y * 0.62, x * 0.75, rot(yaw, 0, 0)),
      s = Math.min(w / 3.5, h / 2.9) / 100,
      m = 100;
    q.draw({ turn, at: [0, 0, 0.05 * Math.sin(t * 1.7) * (still ? 0 : 1)], s, view: [(2 * m) / w, (2 * m) / h, 0, 0], dt });
  }
}
