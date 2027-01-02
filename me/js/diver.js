// The diver and the bubbles.
import { program, clamp, lerp } from './gl.js';
import { MeshPass, rot, apply } from './mesh.js';
import { WATER, KEEP } from './dive.js';

const FS = `
in vec3 vS,vN,vC; in float vA,vG; out vec4 o; uniform vec2 uRes,uCam; uniform float uM,uT,uGhost;
${WATER}${KEEP}
void main(){
  vec3 n=normalize(vN); if(n.y>.35) n=-n; float d=max(-vS.z,0.), up=n.z; vec3 alb=lin(vC);
  float ca=vn(vec2(vS.x*2.6+uT*.35,vS.y*3.+vS.z*1.5-uT*.3))*vn(vec2(vS.x*3.4-uT*.4,vS.y*3.+4.+uT*.3)); 
  vec3 E=ambient(alb,d)*(vA*(.42+.80*max(up,0.)+.20*n.x*-.4)+.05)*(1.+2.2*smoothstep(.16,.45,ca)*max(up,0.)*exp(-d*.16));
  vec3 S=vec3(vS.x,-d,vS.y), N=vec3(n.x,n.z,n.y); vec3 T=torch(S,N,vA);
  vec3 c=E+alb*T; vec3 h=normalize(vec3(-.25,-1.,1.1)); c+=daylight(d)*pow(max(dot(n,h),0.),mix(10.,70.,vG))*vG*.55*vA; c+=T*pow(max(-n.y,0.),30.)*vG*.12;
  float fr=pow(1.-clamp(-n.y,0.,1.),3.)*(.35+.65*max(up,0.)); vec3 q=tone(c); q=mix(q,veil(max(d-7.,0.)),fr*.42*vA); o=vec4(mix(q,veil(d),.09),mix(1.,.22+.78*clearOf(.18),uGhost));
}`;

const BUBBLE_VS = `
layout(location=0) in vec4 aB; uniform vec2 uRes,uCam; uniform float uM; out vec2 q; out float vD,vK;   // x, depth, radius, seed
void main(){ vec2 c=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*.5; c=vec2(gl_VertexID==1||gl_VertexID==2||gl_VertexID==4,gl_VertexID==2||gl_VertexID==4||gl_VertexID==5); q=c*2.-1.;
  vec2 r=aB.z*vec2(1.12+.10*sin(aB.w*40.),.92); vec2 p=vec2(aB.x-uCam.x,aB.y-uCam.y)*uM+q*r*uM*1.15; gl_Position=vec4(p.x*2./uRes.x,1.-p.y*2./uRes.y,0.,1.); q.y=-q.y; vD=aB.y; vK=aB.w; }`;
const BUBBLE_FS = `
in vec2 q; in float vD,vK; out vec4 o; uniform vec2 uRes,uCam; uniform float uM,uT;
${WATER}
void main(){ float r=length(q)*1.15; if(r>1.) discard; vec3 v=veil(max(vD-5.,0.)); float rim=smoothstep(.55,.98,r), hi=smoothstep(.34,.0,length(q-vec2(-.34,.42))), lo=smoothstep(.75,.95,r)*smoothstep(-.1,-.9,q.y);
  float a=.10+.55*rim*(.45+.55*smoothstep(-.6,.8,q.y))+hi*.9; vec3 c=mix(v*1.25+.06,vec3(1.),hi*.85+rim*.25)+lo*.12; vec2 w=vec2(uCam.x+(gl_FragCoord.x-uRes.x*.5)/uM,uCam.y+(uRes.y-gl_FragCoord.y)/uM); vec3 T=torch(vec3(w.x,-w.y,0.),vec3(0.,0.,-1.),1.); c+=T*.25*(rim+hi);
  o=vec4(c,clamp(a,0.,1.)*smoothstep(1.,.93,r)); }`;

const I = [1, 0, 0, 0],
  about = (a, [x, z]) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [c, s, x - c * x + s * z, z - s * x - c * z];
  };
const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[1] * b[0] + a[0] * b[1], a[0] * b[2] - a[1] * b[3] + a[2], a[1] * b[2] + a[0] * b[3] + a[3]];
const move = (b, [x, z]) => [b[0] * x - b[1] * z + b[2], b[1] * x + b[0] * z + b[3]];

export class Diver {
  constructor(gl, mesh) {
    this.gl = gl;
    this.mesh = mesh;
    this.pass = new MeshPass(gl, FS);
    this.x = 0;
    this.d = 0;
    this.yaw = -0.38;
    this.pitch = 0;
    this.kick = 0;
    this.effort = 0.4;
    this.arm = 0;
    this.head = 0;
    this.vd = 0;
    this.scale = 1;
    this.bub = {
      p: program(gl, BUBBLE_VS, BUBBLE_FS),
      n: 110,
      i: 0,
      data: new Float32Array(440),
      v: [],
      buf: gl.createBuffer(),
      vao: gl.createVertexArray(),
      breath: 0,
    };
    gl.bindVertexArray(this.bub.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bub.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.bub.data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);
    for (let i = 0; i < this.bub.n; i++) {
      this.bub.data[i * 4 + 1] = -99;
      this.bub.v.push([0, 0]);
    }
  }
  update(dt, t, x, d, aim) {
    const v = dt > 0 ? clamp((d - this.d) / dt, -9, 9) : 0;
    this.vd += (v - this.vd) * (1 - Math.exp(-dt * 4));
    this.x = x;
    this.d = d;
    const j = this.mesh.joints,
      s = this.scale,
      dx = aim.x - x,
      dz = d - aim.d,
      left = this.yaw < -Math.PI / 2;
    if (Math.abs(dx) > 1.75 * s || Math.abs(dz) > 1.1 * s) this.want = dx < 0 ? -Math.PI + 0.38 : -0.38;
    this.yaw += ((this.want ?? -0.38) - this.yaw) * (1 - Math.exp(-dt * 2.6));
    const face = Math.cos(this.yaw) < 0 ? -1 : 1,
      pitch = clamp(-this.vd * 0.16, -0.75, 0.8) + 0.05 + 0.035 * Math.sin(t * 0.9);
    this.pitch += (pitch - this.pitch) * (1 - Math.exp(-dt * 3.2));
    const th = Math.atan2(dz, dx * face) - this.pitch,
      k = 1 - Math.exp(-dt * 9);
    this.arm += (clamp(th + 0.19, -1.25, 1.05) - this.arm) * k;
    this.head += (clamp(th * 0.55, -0.5, 0.55) - this.head) * k;
    this.effort += (clamp(0.45 + Math.abs(this.vd) * 0.3, 0.45, 1.25) - this.effort) * (1 - Math.exp(-dt * 3));
    this.kick += dt * (2.1 + this.effort * 2.6);
    const p = this.kick,
      e = 0.55 + this.effort * 0.55,
      leg = q => {
        const a = about(0.2 * e * Math.sin(q) + 0.02, j.hip),
          b = mul(a, about(-(0.2 + 0.19 * e * Math.sin(q - 1.15)), j.knee)),
          c = mul(b, about(0.05 + 0.3 * e * Math.sin(q - 1.95), j.ankle));
        return [a, b, c, mul(c, about(0.34 * e * Math.sin(q - 2.6), j.tip))];
      };
    this.bones = new Float32Array([I, about(this.head, j.head), about(this.arm, j.arm), ...leg(p), ...leg(p + Math.PI), I].flat());
    this.turn = rot(this.yaw, 0, 0.46 * Math.cos(this.yaw));
    const cp = Math.cos(this.pitch * face),
      sp = Math.sin(this.pitch * face),
      m = this.turn; // pitch in the picture plane, whichever way the diver faces
    this.turn = [0, 1, 2]
      .map(i => cp * m[i] - sp * m[6 + i])
      .concat(
        m.slice(3, 6),
        [0, 1, 2].map(i => sp * m[i] + cp * m[6 + i]),
      )
      .map(q => q * s);
    const hb = move(about(this.arm, j.arm), j.hand),
      h = apply(this.turn, [hb[0], -0.2, hb[1]]),
      mb = move(about(this.head, j.head), j.mouth);
    this.hand = [x + h[0], d - h[2], h[1]];
    this.mouth = apply(this.turn, [mb[0], 0, mb[1]]);
    // breathing out: a burst every few seconds; bubbles swell as the pressure drops
    const B = this.bub;
    B.breath += dt;
    const cyc = B.breath % 4.6;
    if (cyc < 1.15 && Math.random() < dt * 15 && d > 0.4) {
      const i = (B.i = (B.i + 1) % B.n),
        r = 0.012 + 0.034 * Math.random() ** 2.2;
      B.data.set(
        [x + this.mouth[0] + (Math.random() - 0.5) * 0.1, d - this.mouth[2] - 0.02, (r / Math.cbrt(1 + d / 10)) * 1.6, Math.random()],
        i * 4,
      );
      B.v[i] = [(r / Math.cbrt(1)) * 1.6, (Math.random() - 0.5) * 0.3];
    }
    for (let i = 0; i < B.n; i++) {
      const o = i * 4;
      if (B.data[o + 1] < -50) continue;
      const dep = B.data[o + 1],
        sd = B.data[o + 3];
      B.data[o + 1] = dep - dt * (0.42 + 5 * B.v[i][0]);
      B.data[o] += dt * (Math.sin(t * (2 + sd * 3) + sd * 30) * 0.16 + B.v[i][1] * 0.3);
      B.data[o + 2] = B.v[i][0] / Math.cbrt(1 + Math.max(dep, 0) / 10);
      if (dep < 0.12) B.data[o + 1] = -99;
    }
  }
  draw(sea, W, H, M, dpr, t) {
    const { gl, pass, bub: B } = this,
      sx = (2 * M) / W,
      sy = (2 * M) / H;
    gl.useProgram(pass.prog.p);
    sea.uniforms(pass.prog.u, W, H, M, dpr, t);
    // on a phone the words run right across, so the diver fades behind them: depth first, then colour, or the far side shows through
    const pose = { bones: this.bones, turn: this.turn, at: [this.x, 0, -this.d], view: [sx, sy, -sea.cam.x * sx, 1 + sea.cam.d * sy] },
      ghost = W <= 760,
      u = pass.prog.u;
    gl.uniform1f(u.uGhost, ghost ? 1 : 0);
    gl.uniform4fv(u.uKeep, sea.keep);
    if (ghost) {
      gl.colorMask(false, false, false, false);
      pass.draw(this.mesh, pose);
      gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthFunc(gl.LEQUAL);
    } else gl.disable(gl.BLEND);
    pass.draw(this.mesh, pose);
    gl.depthFunc(gl.LESS);
    gl.useProgram(B.p.p);
    sea.uniforms(B.p.u, W, H, M, dpr, t);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(B.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, B.data);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, B.n);
    gl.bindVertexArray(null);
  }
}
