// Small WebGL2 helpers shared by the map, the dive and the 3D models.
export function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp int;\n' + src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const a = gl.getActiveUniform(p, i),
      name = a.name.replace('[0]', '');
    u[name] = gl.getUniformLocation(p, a.name);
  }
  return { p, u };
}

export const FULLSCREEN = `
void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }`;

export function texture(gl, { mip = false, wrap = gl.CLAMP_TO_EDGE, mono = false } = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    mono ? gl.R8 : gl.RGBA8,
    1,
    1,
    0,
    mono ? gl.RED : gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array(mono ? [0] : [0, 0, 0, 0]),
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  return { t, mip, mono, ready: false, on: 0 };
}

export function upload(gl, tex, img) {
  gl.bindTexture(gl.TEXTURE_2D, tex.t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, tex.mono ? gl.R8 : gl.RGBA8, tex.mono ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, img);
  if (tex.mip) {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }
  tex.ready = true;
}

// Files sit next to this script, wherever the page is served from.
export const asset = p => new URL('../' + p, import.meta.url).href;

// AVIF first, WebP for browsers that can't decode it.
export async function image(path) {
  for (const ext of ['avif', 'webp']) {
    try {
      const r = await fetch(asset(`${path}.${ext}`));
      if (!r.ok) continue;
      const blob = await r.blob();
      return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => createImageBitmap(blob));
    } catch {
      /* try the next format */
    }
  }
  throw new Error('could not load ' + path);
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
