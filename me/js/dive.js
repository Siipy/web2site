// The water. The reef is pre-rendered as colour, shape and distance, and lit here:
// daylight fades by the real absorption of each colour, the torch puts it back.
import { program, FULLSCREEN, texture, upload, image, clamp, lerp, smooth, reduced } from './gl.js';

export const REEF = { x: -12, d: 13.2, w: 24, h: 19.8 }; // metres covered by the reef picture

export const WATER = `
const vec3 KD=vec3(.205,.050,.030);                               // loss per metre: red, green, blue
vec3 lin(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
vec3 srgb(vec3 c){ c=max(c,0.); return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); }
vec3 veil(float d){                                               // colour of open water at a depth, as seen on screen
  vec3 q=mix(vec3(.40,.80,.77),vec3(.13,.60,.68),smoothstep(0.,4.,d)); q=mix(q,vec3(.055,.41,.58),smoothstep(3.,11.,d)); q=mix(q,vec3(.035,.255,.44),smoothstep(9.,20.,d));
  q=mix(q,vec3(.028,.165,.325),smoothstep(18.,29.,d)); return mix(q,vec3(.020,.11,.235),smoothstep(28.,38.,d)); }
vec3 daylight(float d){ return exp(-KD*max(d,0.))*(1.18+.013*max(d,0.)); }
vec3 ambient(vec3 alb,float d){ float g=dot(alb,vec3(.10,.62,.28)); return mix(alb,vec3(g),.42*smoothstep(4.,22.,d))*daylight(d); }   // less light, less colour vision
vec3 tone(vec3 c){ c*=1.05; return srgb((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14)); }
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
// torch: how much light from the hand reaches a point, and how much colour survives the trip
uniform vec4 uTorch; uniform vec3 uHand; uniform float uOn;       // target x,depth,distance,radius ; hand x,depth,distance
vec3 torch(vec3 S,vec3 n,float ao){
  vec3 O=vec3(uHand.x,-uHand.y,uHand.z), P=vec3(uTorch.x,-uTorch.y,uTorch.z), dir=normalize(P-O), l=O-S; float r=length(l); l/=r;
  float c=dot(-l,dir), cone=smoothstep(uTorch.w,uTorch.w+.030,c)+.35*smoothstep(uTorch.w+.018,1.,c)+.055*smoothstep(uTorch.w-.12,1.,c);
  float nl=max(0.,(dot(n,l)+.18)/1.18);
  return uOn*cone*nl*mix(.30,1.,ao)*exp(-KD*(r+max(S.z,0.))*.36)*vec3(1.,.90,.74)*7.2/(1.+.055*r*r);
}
`;

// Fades things out where the page's words are.
export const KEEP = `
uniform vec4 uKeep[5];
float clearOf(float soft){ float k=1.; vec2 s=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); for(int i=0;i<5;i++) k*=smoothstep(0.,1.,length(max(max(uKeep[i].xy-s,s-uKeep[i].zw),0.))/(uM*soft)+.08); return k; }
`;

const FS = `
uniform vec2 uRes,uCam; uniform float uM,uT,uHi; uniform sampler2D uColour,uShape,uDepth,uSoft; uniform vec4 uWin; uniform float uReady,uAir;
out vec4 o;
${WATER}
float swell(float x,float s){ return .15*sin(x*1.05+uT*.8+s)+.085*sin(x*2.3-uT*1.15+s*2.)+.035*sin(x*5.1+uT*1.9+s*3.); }
float code(vec2 uv){ return texture(uDepth,uv).r; }
vec3 rays(float X,float d){ float u=X+d*.34; float r=vn(vec2(u*.55-uT*.045,uT*.05))*vn(vec2(u*1.7+uT*.08,3.+uT*.09)); r=smoothstep(.16,.62,r); return vec3(.75,1.,.95)*r*exp(-d*.145)*.36; }
float snow(vec2 p,float cell,float r,float s){ p+=vec2(sin(uT*.10+s)*.25,uT*.028*(1.+s*.3)); vec2 i=floor(p/cell),f=fract(p/cell)-.5; float h=hash(i+s*7.1); if(h<.52) return 0.; vec2 c=(vec2(hash(i+3.3+s),hash(i+9.7+s))-.5)*.72; return smoothstep(r,r*.25,length(f-c)*cell)*(h-.35); }
void main(){
  float X=uCam.x+(gl_FragCoord.x-uRes.x*.5)/uM, d=uCam.y+(uRes.y-gl_FragCoord.y)/uM;
  float px=1./uM, e0=swell(X,0.), top=d-e0;
  if(top<0.){                                                      // two paler swells behind the front one
    float a1=d-(swell(X*1.1+2.,1.7)*.9-.22), a2=d-(swell(X*.8+5.,4.1)*.8-.40);
    float m1=smoothstep(-px,px,a1), m2=smoothstep(-px,px,a2); vec3 c1=vec3(.36,.74,.74), c2=vec3(.62,.88,.86);
    float a=max(m1*.94,m2*.62); if(a<.004) discard; o=vec4(mix(c2,c1,m1),a); return; }
  vec3 V=veil(d), col=V; float glow=exp(-pow((X-uCam.x)*uM/uRes.x*1.5+.25,2.)*2.4); col*=mix(.84,1.12,glow);
  col+=rays(X,top)*vec3(.30,.42,.40)*1.6;
  // reef far away in the haze: the same reef, mirrored and small
  vec2 q; float m;
  q=vec2((9.5-(X-uCam.x*.55))/17.,(d-uCam.y*.42-10.6)/(17.*uWin.w/uWin.z)); if(uReady>0.&&q.x>0.&&q.x<1.&&q.y>.0&&q.y<1.){ m=smoothstep(.05,.40,texture(uSoft,q).r)*smoothstep(0.,.16,q.y)*smoothstep(0.,.1,q.x)*smoothstep(1.,.9,q.x); col=mix(col,V*vec3(.66,.78,.85),m*uReady*.5); }
  // the reef itself
  vec2 uv=vec2((X-uWin.x)/uWin.z,(d-uWin.y)/uWin.w);
  if(uReady>0.&&uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){
    float k=code(uv); m=smoothstep(.03,.24,k)*uReady;
    if(m>0.){
      float y=(1.-clamp((k-.251)/.749,0.,1.))*27.-9.; vec3 alb=lin(texture(uColour,uv).rgb), B=texture(uShape,uv).rgb;
      vec2 nxy=B.xy*2.-1.; vec3 n=vec3(nxy,-sqrt(max(.02,1.-dot(nxy,nxy)))); float L=B.z*B.z*1.05;
      float ca=vn(vec2(X*1.9+uT*.22,y*2.2-uT*.18))*vn(vec2(X*2.6-uT*.27,y*2.4+4.+uT*.2));
      vec3 lit=ambient(alb,d)*(1.-.34*smoothstep(.45,.8,alb.g))*(pow(L,1.15)*1.22+.03)*(1.+1.5*smoothstep(.18,.5,ca)*exp(-max(d-9.,0.)*.12)*max(n.y,0.))+alb*(1.-.55*smoothstep(.42,.8,alb.g))*torch(vec3(X,-d,y),n,L);
      float far=max(y-6.,0.), fog=1.-exp(-max(y+1.5,0.)*.047-far*far*.013); col=mix(col,mix(tone(lit),V,fog),m);
    }
  }
  // the beam in the water
  vec2 O=vec2(uHand.x,uHand.y), D=uTorch.xy-O; float len=max(length(D),.001); D/=len; vec2 w=vec2(X,d)-O; float al=dot(w,D), pr=abs(dot(w,vec2(-D.y,D.x))), rad=.045+max(al,0.)*.205;
  float beam=uOn*smoothstep(0.,.12,al)*exp(-pow(pr/rad,2.)*1.5)*exp(-al*.17)*(1.-smoothstep(len*.75,len*1.12,al))/(1.+al*.35);
  float s=snow(vec2(X,d),.55,.016,0.)+snow(vec2(X-uCam.x*.35,d-uCam.y*.3),.36,.010,1.)*.8+snow(vec2(X+uCam.x*.3,d+uCam.y*.25),.95,.028,2.)*.55;
  col+=beam*vec3(.46,.58,.55)*(.55+.4*vn(vec2(X*3.+uT*.2,d*3.-uT*.1)))+s*(V*.8+.05)*smoothstep(0.,1.2,top)+s*beam*vec3(1.6,1.5,1.3);
  // light catching the surface from below
  col=mix(col,vec3(.84,.97,.94),exp(-top*2.6)*.5*(.6+.4*vn(vec2(X*2.4+uT*.4,top*7.-uT*.5)))); col+=smoothstep(.055,.0,top)*.25;
  col+=(hash(gl_FragCoord.xy+fract(uT))-.5)*.008;
  o=vec4(col,smoothstep(-px,px,top));
}`;

export class Dive {
  constructor(gl) {
    this.gl = gl;
    this.prog = program(gl, FULLSCREEN, FS);
    this.tex = { colour: texture(gl), shape: texture(gl), depth: texture(gl, { mono: true }), soft: texture(gl, { mono: true }) };
    this.on = 0;
    this.cam = { x: 0, d: 0 };
    this.hand = [0, 0, -0.6];
    this.aim = { x: 0, d: 0, y: 3 };
    this.power = 0;
  }
  async load(big) {
    const [c, s, d] = await Promise.all(['colour', 'shape', 'depth'].map(n => image(`img/reef${big ? '' : '-s'}-${n}`)));
    const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }),
      cv = sheet(480, 396),
      x = cv.getContext('2d', { willReadFrequently: true });
    x.drawImage(d, 0, 0, cv.width, cv.height);
    this.map = { w: cv.width, h: cv.height, px: x.getImageData(0, 0, cv.width, cv.height).data };
    const m = sheet(260, 214),
      mx = m.getContext('2d');
    mx.filter = 'blur(1.2px)';
    mx.drawImage(d, 0, 0, 260, 214);
    upload(this.gl, this.tex.soft, m);
    for (const [n, b] of [
      ['colour', c],
      ['shape', s],
      ['depth', d],
    ]) {
      upload(this.gl, this.tex[n], b);
      b.close();
      await new Promise(r => setTimeout(r, 30));
    }
    this.ready = true;
  }
  // distance behind the diver of whatever is at x, depth (null in open water)
  behind(x, d) {
    if (!this.map) return null;
    const { w, h, px } = this.map,
      i = Math.floor(((x - REEF.x) / REEF.w) * w),
      j = Math.floor(((d - REEF.d) / REEF.h) * h);
    if (i < 0 || j < 0 || i >= w || j >= h) return null;
    const c = px[(j * w + i) * 4] / 255;
    return c < 0.22 ? null : (1 - clamp((c - 0.251) / 0.749)) * 27 - 9;
  }
  uniforms(u, W, H, M, dpr, t) {
    // shared by everything drawn under water
    const gl = this.gl;
    gl.uniform2f(u.uRes, W * dpr, H * dpr);
    gl.uniform2f(u.uCam, this.cam.x, this.cam.d);
    gl.uniform1f(u.uM, M * dpr);
    gl.uniform1f(u.uT, t);
    gl.uniform4f(u.uTorch, this.aim.x, this.aim.d, this.aim.y, 0.955);
    gl.uniform3f(u.uHand, ...this.hand);
    gl.uniform1f(u.uOn, this.power);
  }
  draw(W, H, M, dpr, t) {
    const {
      gl,
      prog: { p, u },
      tex,
    } = this;
    gl.useProgram(p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    [
      ['uColour', tex.colour],
      ['uShape', tex.shape],
      ['uDepth', tex.depth],
      ['uSoft', tex.soft],
    ].forEach(([n, x], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, x.t);
      gl.uniform1i(u[n], i);
    });
    this.on = clamp(this.on + (this.ready ? 0.05 : 0));
    this.uniforms(u, W, H, M, dpr, t);
    gl.uniform4f(u.uWin, REEF.x, REEF.d, REEF.w, REEF.h);
    gl.uniform1f(u.uReady, this.on);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

// Above the water: haze at sea level, blue higher up, a few clouds going past.
const SKY = `
uniform vec2 uRes; uniform float uT,uAlt; out vec4 o; ${WATER.slice(WATER.indexOf('float hash'), WATER.indexOf('// torch'))}
float fbm(vec2 p){ float a=.5,r=0.; for(int i=0;i<5;i++){ r+=a*vn(p); p=p*2.03+7.1; a*=.5; } return r; }
void main(){ vec2 p=gl_FragCoord.xy/uRes; float w=uRes.x/uRes.y, h=uAlt+(p.y-.5)*26.; vec3 c=mix(vec3(.90,.965,.94),vec3(.66,.86,.90),smoothstep(-8.,22.,h)); c=mix(c,vec3(.42,.73,.86),smoothstep(14.,95.,h)); c=mix(c,vec3(.749,.890,.918),smoothstep(100.,121.5,uAlt));
  vec2 q=vec2(p.x*w*2.1+uT*.012,p.y*2.6+uAlt*.10); float n=fbm(q*vec2(1.,1.5)+fbm(q*2.)*.5), k=smoothstep(.56,.80,n)*smoothstep(4.,30.,uAlt)*(1.-smoothstep(96.,122.,uAlt)); float s=fbm(q*vec2(1.,1.5)+vec2(.10,-.16)+fbm(q*2.)*.5); c=mix(c,mix(vec3(.80,.90,.94),vec3(1.),clamp((n-s)*3.5+.65,0.,1.)),k*.9);
  c+=(hash(gl_FragCoord.xy)-.5)*.006; o=vec4(c,1.); }`;
export class Sky {
  constructor(gl) {
    this.gl = gl;
    this.prog = program(gl, FULLSCREEN, SKY);
  }
  draw(W, H, dpr, t, alt) {
    const {
      gl,
      prog: { p, u },
    } = this;
    gl.useProgram(p);
    gl.disable(gl.BLEND);
    gl.uniform2f(u.uRes, W * dpr, H * dpr);
    gl.uniform1f(u.uT, t);
    gl.uniform1f(u.uAlt, alt);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
