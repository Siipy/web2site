// Loads the little .mesh files (gzipped: json header, then vertex streams) and draws them.
import { program } from './gl.js';

export async function loadMesh(gl, url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url);
  const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new Uint32Array(b, 0, 1)[0],
    h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)));
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  let o = 4 + n;
  // stream: size, count per vertex, type, normalised, integer
  [
    [2, 3, gl.UNSIGNED_SHORT, true],
    [1, 2, gl.UNSIGNED_BYTE, false, true],
    [1, 3, gl.BYTE, true],
    [1, 1, gl.UNSIGNED_BYTE, true],
    [1, 3, gl.UNSIGNED_BYTE, true],
    [1, 1, gl.UNSIGNED_BYTE, true],
    [1, 1, gl.UNSIGNED_BYTE, true],
  ].forEach(([sz, c, type, norm, int], i) => {
    const len = sz * c * h.v,
      buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(b, o, len), gl.STATIC_DRAW);
    o += len;
    gl.enableVertexAttribArray(i);
    int ? gl.vertexAttribIPointer(i, c, type, 0, 0) : gl.vertexAttribPointer(i, c, type, norm, 0, 0);
  });
  const e = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(b, o, h.i * 2), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, ...h };
}

// Bones turn in the x-z plane only: vec4(cos, sin, move x, move z).
export const MESH_VS = `
layout(location=0) in vec3 aP; layout(location=1) in uvec2 aB; layout(location=2) in vec3 aN; layout(location=3) in float aW; layout(location=4) in vec3 aC; layout(location=5) in float aA; layout(location=6) in float aG;
uniform vec3 uLo,uSize; uniform vec4 uBone[12]; uniform mat3 uTurn; uniform vec3 uAt; uniform vec4 uView;   // view: scale x,y ; offset x,y (clip space)
out vec3 vS,vN,vC,vP; out float vA,vG;
vec3 bone(vec4 b,vec3 p,float m){ return vec3(b.x*p.x-b.y*p.z+b.z*m,p.y,b.y*p.x+b.x*p.z+b.w*m); }
void main(){ vec3 p=uLo+aP*uSize; vec4 b0=uBone[aB.x], b1=uBone[aB.y];
  vec3 q=mix(bone(b1,p,1.),bone(b0,p,1.),aW), n=mix(bone(b1,aN,0.),bone(b0,aN,0.),aW);
  vec3 w=uTurn*q+uAt; vN=uTurn*n; vS=w; vC=aC; vA=aA; vG=aG; vP=p;                                   // x right, y away, z up
  gl_Position=vec4(w.x*uView.x+uView.z,w.z*uView.y+uView.w,w.y*.08,1.); }`;

export const rot = (yaw, pitch, roll) => {
  // turn about z, then y (pitch in the picture plane), then x
  const [a, b, c] = [yaw, pitch, roll],
    ca = Math.cos(a),
    sa = Math.sin(a),
    cb = Math.cos(b),
    sb = Math.sin(b),
    cc = Math.cos(c),
    sc = Math.sin(c);
  const m = (p, q) => {
    const r = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(p[i * 3] * q[j] + p[i * 3 + 1] * q[3 + j] + p[i * 3 + 2] * q[6 + j]);
    return r;
  };
  const Z = [ca, -sa, 0, sa, ca, 0, 0, 0, 1],
    Y = [cb, 0, -sb, 0, 1, 0, sb, 0, cb],
    X = [1, 0, 0, 0, cc, -sc, 0, sc, cc];
  return m(Y, m(Z, X));
};
export const columnMajor = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export const apply = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];

export class MeshPass {
  constructor(gl, fs) {
    this.gl = gl;
    this.prog = program(gl, MESH_VS, fs);
  }
  draw(mesh, { bones, turn, at, view }) {
    const {
      gl,
      prog: { u },
    } = this;
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.uniform3f(u.uLo, ...mesh.lo);
    gl.uniform3f(u.uSize, ...mesh.size);
    gl.uniform4fv(u.uBone, bones);
    gl.uniformMatrix3fv(u.uTurn, false, columnMajor(turn));
    gl.uniform3f(u.uAt, ...at);
    gl.uniform4f(u.uView, ...view);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.i, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
  }
}
