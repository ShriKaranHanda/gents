// Gold dragons swimming a long way off. Raw WebGL2, no libraries.
//
// How it works, in four steps:
//   1. The page (site.js) gives each dragon a path, and a place for its head on it.
//   2. The body lies on the path behind the head, with a slow ripple running down it.
//      128 samples of that go to the GPU as a small texture, the spine.
//   3. Everything (head, legs, scales, fins, mane, whiskers) is placed along
//      that spine in the vertex shader. The scales are one instanced mesh.
//   4. A single fragment shader makes the gold, lit by a made-up studio with the
//      blue wall reflected in it.
//
// The head and legs were sculpted as distance fields and baked to dragon.bin.

const N = 128;          // spine samples
const LEN = 56;         // body length, in body radii
const COMMON = `#version 300 es
precision highp float; precision highp sampler2D;
uniform sampler2D uSpine; uniform vec2 uView; uniform float uR, uTime; uniform vec2 uCam;
const float LEN=${LEN}.0; const float NS=${N}.0;
struct F{vec3 p,t,u,b;};
F at(float s){ float x=clamp(s,0.,1.)*(NS-1.); int i=int(min(floor(x),NS-2.)); float f=x-float(i);
  F o; o.p=mix(texelFetch(uSpine,ivec2(i,0),0).xyz,texelFetch(uSpine,ivec2(i+1,0),0).xyz,f);
  o.t=normalize(mix(texelFetch(uSpine,ivec2(i,1),0).xyz,texelFetch(uSpine,ivec2(i+1,1),0).xyz,f));
  o.u=mix(texelFetch(uSpine,ivec2(i,2),0).xyz,texelFetch(uSpine,ivec2(i+1,2),0).xyz,f);
  o.u=normalize(o.u-o.t*dot(o.u,o.t)); o.b=cross(o.t,o.u); return o; }
// Dragon space: x forward from the skull, y toward the back, z to its left. In radii.
vec3 place(vec3 q,out F f){ float s=-q.x/LEN; f=at(s); float over=q.x>0.?q.x:min(q.x+LEN,0.);
  return f.p+uR*(over*f.t+q.y*f.u+q.z*f.b); }
float girth(float s){ return mix(.8,1.06,smoothstep(0.,.16,s))*(1.-.9*pow(smoothstep(.34,1.02,s),1.25)); }
vec4 clip(vec3 p){ return vec4((p.xy-uCam)/uView*2.-1.,-p.z/900.,1.); }
`;
const OUT = `out vec3 vN; out vec4 vM; out vec2 vUV; out vec3 vP;
`;
const VERT = {
  mesh: COMMON + OUT + `
layout(location=0) in vec4 aP; layout(location=1) in vec4 aN; layout(location=2) in vec4 aA;
uniform float uMirror, uBold; uniform vec4 uLeg; // uLeg: s, side, swing, size (size 0 = head)
void main(){ vec3 q=aP.xyz/6000.; vec3 n=aN.xyz/127.; F f; vec3 w;
  if(uLeg.w>0.){ float c=cos(uLeg.z),s=sin(uLeg.z); mat2 r=mat2(c,s,-s,c); q.xy=r*q.xy; n.xy=r*n.xy;
    f=at(uLeg.x); float g=girth(uLeg.x); vec3 out_=normalize(-f.u*.62+f.b*uLeg.y*.78); vec3 side=cross(f.t,out_)*uLeg.y;
    w=f.p+uR*(f.b*uLeg.y*.5*g-f.u*.3*g)+uR*uLeg.w*(q.x*f.t+q.y*out_+q.z*side);
    vN=n.x*f.t+n.y*out_+n.z*side;
  } else { q.z*=uMirror; n.z*=uMirror; q*=1.06*uBold; q.x+=.35; w=place(q,f); vN=n.x*f.t+n.y*f.u+n.z*f.b; }
  vM=vec4(aA.y/85.,aA.x/255.,0.,0.); vUV=n.xy; vP=aP.xyz/6000.; gl_Position=clip(w); }`,
  tube: COMMON + OUT + `
layout(location=0) in vec2 aP;
void main(){ float s=aP.x; float r=girth(s)*.94; float a=aP.y*6.28318; F f=at(s); vec3 d=cos(a)*f.u+sin(a)*f.b;
  vN=d; vM=vec4(0.,.4,0.,0.); vUV=vec2(0.); vP=vec3(0.); gl_Position=clip(f.p+uR*r*d); }`,
  scale: COMMON + OUT + `
layout(location=0) in vec2 aP; layout(location=1) in vec4 aI; // s, angle, size, belly
void main(){ float g=girth(aI.x); float u=aP.x,v=aP.y; float belly=aI.w;
  float shape=belly>.5?1.:(v<.4?1.:sqrt(max(1.-pow((v-.4)/.6,2.),0.)));
  float len=aI.z*g*(belly>.5?.86:1.32), wide=belly>.5?.74:aI.z*.62;
  float s=aI.x+(v-.15)*len/LEN; float a=aI.y+u*shape*wide; F f=at(s); vec3 d=cos(a)*f.u+sin(a)*f.b; vec3 e=-sin(a)*f.u+cos(a)*f.b;
  float lift=.015+.15*v*aI.z*(belly>.5?.55:1.)+.05*(1.-u*u)*(belly>.5?.3:1.);
  vN=normalize(d+f.t*.30+e*u*(belly>.5?.1:.42)); vM=vec4(belly>.5?5.:4.,mix(.42,1.,smoothstep(0.,.55,v)),0.,0.);
  vUV=vec2(u,v); vP=vec3(aI.x*400.,aI.y,0.); gl_Position=clip(f.p+uR*(girth(s)*.96+lift*g)*d); }`,
  fin: COMMON + OUT + `
layout(location=0) in vec2 aP; layout(location=1) in vec4 aI; // s, height, phase, side
void main(){ float h=aP.y; float along=(aP.x-.5)*(1.-h)*(1.-.25*h); float g=girth(aI.x);
  float sweep=h*h*.95+h*.25+.06*sin(uTime*2.2-aI.x*40.)*h; float H=aI.y*max(g,.28);
  float s=aI.x+(sweep*H-along*.62*max(g,.3))/LEN; F f=at(s);
  float bend=.10*sin(uTime*1.7-aI.x*34.)*h*h;
  vN=normalize(f.b*(aP.x-.5)*1.4+f.u*.25+vec3(0.,0.,1.)*.75); vM=vec4(6.,.45+.55*h,0.,0.); vUV=aP; vP=vec3(0.);
  gl_Position=clip(f.p+uR*((girth(s)*.9+h*H)*f.u+bend*f.b)); }`,
  hair: COMMON + OUT + `
layout(location=0) in vec2 aP; // across, along
layout(location=1) in vec3 aRoot; layout(location=2) in vec3 aDir; layout(location=3) in vec4 aK; uniform float uBold; // length, width, phase, wave
vec3 curve(float t){ vec3 q=aRoot+aDir*aK.x*t*(1.-.42*t)+vec3(-1.,0.,0.)*aK.x*t*t*.5;
  float w=aK.w*t*t; float ph=aK.z+uTime*1.9-t*4.2; q.y+=w*sin(ph); q.z+=w*.7*cos(ph*.83+aK.z); return aRoot.x>-20.?q*uBold:q; }
void main(){ float t=aP.y; F f,g; vec3 a=place(curve(t),f), b=place(curve(min(t+.03,1.03)),g); vec3 d=normalize(b-a+1e-5);
  vec3 side=normalize(cross(d,vec3(0.,0.,1.))); float leaf=aK.w>1.2&&aK.y<.09?mix(1.,.25,t):sin(3.14159*pow(min(t*.93+.07,1.),.62))*(1.-.35*t);
  vN=normalize(side*aP.x*1.1+vec3(0.,0.,.85)); vM=vec4(7.,mix(.35,1.,smoothstep(0.,.5,t)),0.,0.); vUV=vec2(aP.x,t); vP=vec3(aK.z);
  gl_Position=clip(a+side*aP.x*uR*aK.y*leaf*uBold); }`,
};
const FRAG = `#version 300 es
precision highp float; in vec3 vN; in vec4 vM; in vec2 vUV; in vec3 vP; out vec4 o; uniform vec3 uKey, uGold;
float h1(float n){ return fract(sin(n)*43758.5); }
vec3 env(vec3 r,float ro){
  vec3 c=mix(vec3(.020,.016,.05),vec3(.36,.38,.52),smoothstep(-.45,1.,r.y));
  c+=vec3(.02,.035,.75)*smoothstep(.35,-.7,r.z)*.9;
  c+=vec3(1.,.96,.88)*4.2*pow(max(dot(r,uKey),0.),mix(60.,5.,ro));
  c+=vec3(1.,.9,.75)*1.0*pow(max(dot(r,normalize(vec3(.85,-.05,.5))),0.),mix(30.,5.,ro));
  c+=vec3(.9,.92,1.)*.55*smoothstep(.55,.95,r.y)*(1.-ro);
  return c; }
void main(){
  vec3 n=normalize(vN); if(n.z<0.) n.z=-n.z*.5; n=normalize(n); float m=floor(vM.x+.5), ao=vM.y;
  vec3 f0=vec3(1.,.60,.14); float ro=.30; float gain=1.; vec3 add=vec3(0.);
  if(m==1.){ f0=vec3(.98,.90,.72); ro=.6; gain=.8; }                       // teeth, claws
  else if(m==2.){ vec2 e=(vP.xy-vec2(1.04,.68))/.25; float d=length(e-vec2(.12,.02)); float slit=length((e-vec2(.12,.02))*vec2(2.6,1.)); // eye
    f0=mix(vec3(.05,.10,1.),vec3(.95,.93,.86),smoothstep(.62,.72,d)); f0*=mix(.02,1.,smoothstep(.40,.52,slit)); ro=.12; gain=.9; add=vec3(.02,.05,.5)*step(d,.66)*step(.5,slit); ao=max(ao,.6); }
  else if(m==3.){ f0=vec3(.80,.17,.10); ro=.45; gain=.75; }                // tongue
  else if(m==4.){ float r=length(vec2(vUV.x*.92,max(vUV.y-.38,0.)/.62)); float rim=smoothstep(.66,.86,r)*(1.-smoothstep(.92,1.,r)); // carp scale
    ao*=mix(1.,.45,smoothstep(.88,1.,r)); n=normalize(n+vec3(0.,.45,.2)*rim); gain=.86+.5*rim+.16*(h1(floor(vP.x*3.)+vP.y*7.)-.5); ro=.3+.12*h1(vP.x+vP.y); }
  else if(m==5.){ f0=vec3(1.,.80,.42); ro=.5; ao*=mix(.5,1.,smoothstep(1.,.8,vUV.y)); }      // belly
  else if(m==6.){ f0=mix(vec3(.92,.42,.08),vec3(1.,.74,.30),vUV.y); ro=.42; gain=.9+.18*sin(vUV.x*18.); } // fins
  else if(m==7.){ f0=mix(vec3(.92,.42,.08),vec3(1.,.76,.32),vUV.y); ro=.4; gain=.82+.22*cos(vUV.x*9.+vP.x*3.); } // mane
  vec3 r=reflect(vec3(0.,0.,-1.),n);
  float fres=pow(1.-max(n.z,0.),4.);
  vec3 c=mix(f0,vec3(1.,.93,.75),fres*.6)*env(r,ro)*gain;
  c+=f0*f0*(.03+.40*pow(max(dot(n,uKey)*.62+.38,0.),2.2))*gain;
  c*=mix(vec3(.12,.045,.02),vec3(1.),pow(ao,1.5)); c+=add;
  c*=uGold; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
  o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.); }`;
// Copies a dragon to the canvas from a drawing uScale times finer, averaging the pixels.
const COPY = [`#version 300 es
uniform vec4 uBox; void main(){ vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1); gl_Position=vec4(uBox.xy+p*uBox.zw,0.,1.); }`, `#version 300 es
precision highp float; uniform sampler2D uImage; uniform vec2 uFrom, uTexel; uniform float uScale; out vec4 o;
void main(){ vec2 c=(gl_FragCoord.xy-uFrom)*uScale; float d=uScale*.25;
  o=.25*(texture(uImage,(c+vec2(d,d))*uTexel)+texture(uImage,(c+vec2(-d,d))*uTexel)+texture(uImage,(c+vec2(d,-d))*uTexel)+texture(uImage,(c-d)*uTexel)); }`];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export async function createDragons(canvas, layout) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power" });
  if (!gl) return null;
  const response = await fetch(new URL("dragon.bin", import.meta.url));
  if (!response.ok) return null;
  const data = await response.arrayBuffer();

  // ---- programs -----------------------------------------------------------
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      p.log = (p.log || "") + (gl.getShaderInfoLog(s) || "");
    }
    gl.linkProgram(p);
    return p;
  };
  const programs = Object.fromEntries(Object.entries(VERT).map(([k, v]) => [k, program(v, FRAG)]));
  programs.copy = program(...COPY);
  const uniforms = {};
  for (const [k, p] of Object.entries(programs)) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error("dragon:", k, p.log, gl.getProgramInfoLog(p)); return null; }
    uniforms[k] = new Proxy({}, { get: (c, n) => (n in c ? c[n] : (c[n] = gl.getUniformLocation(p, n))) });
  }

  // ---- geometry -----------------------------------------------------------
  const buffer = (array, target = gl.ARRAY_BUFFER) => {
    const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, array, gl.STATIC_DRAW); return b;
  };
  const vao = (attributes, index) => {
    const v = gl.createVertexArray(); gl.bindVertexArray(v);
    for (const [loc, array, size, { type = gl.FLOAT, stride = 0, offset = 0, div = 0 } = {}] of attributes) {
      gl.bindBuffer(gl.ARRAY_BUFFER, array); gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, type, false, stride, offset); gl.vertexAttribDivisor(loc, div);
    }
    if (index) buffer(index, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null); return v;
  };
  const grid = (w, h, map = (u, v) => [u, v]) => {
    const p = [], idx = [];
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) p.push(...map(i / w, j / h));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = j * (w + 1) + i, b = a + w + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    return { p: buffer(new Float32Array(p)), idx: new Uint16Array(idx) };
  };
  let offset = 0;
  const sculpted = () => {
    const [nv, ni] = new Uint32Array(data, offset, 2); offset += 8;
    const pos = buffer(new Int16Array(data, offset, nv * 4)); offset += nv * 8;
    const nor = buffer(new Int8Array(data, offset, nv * 4)); offset += nv * 4;
    const ao = buffer(new Uint8Array(data, offset, nv * 4)); offset += nv * 4;
    const idx = new Uint16Array(data, offset, ni); offset += ni * 2; offset += (4 - offset % 4) % 4;
    return { vao: vao([[0, pos, 4, { type: gl.SHORT }], [1, nor, 4, { type: gl.BYTE }], [2, ao, 4, { type: gl.UNSIGNED_BYTE }]], idx), n: ni };
  };
  const head = sculpted(), leg = sculpted();

  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const girth = (s) => {
    const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    return lerp(.8, 1.06, ss(0, .16, s)) * (1 - .9 * Math.pow(ss(.34, 1.02, s), 1.25));
  };
  const instanced = (mesh, attributes) => {
    const flat = new Float32Array(attributes.rows.flat()), stride = attributes.rows[0].length * 4, b = buffer(flat);
    let o = 0;
    return { n: mesh.idx.length, count: attributes.rows.length,
      vao: vao([[0, mesh.p, 2], ...attributes.sizes.map((size, i) => { const a = [i + 1, b, size, { stride, offset: o, div: 1 }]; o += size * 4; return a; })], mesh.idx) };
  };
  const scaleRows = [];
  const around = 15;
  for (let s = .012, row = 0; s < .985; row++) {
    const g = girth(s), size = .5;
    for (let i = 0; i < around; i++) {
      const a = ((i + (row % 2) * .5) / around) * Math.PI * 2, belly = Math.abs(Math.PI - a);
      if (belly < .62) continue;
      scaleRows.push([s, a, size * lerp(.94, 1.04, rnd()), 0]);
    }
    scaleRows.push([s, Math.PI, size, 1]);
    s += .36 * Math.max(g, .16) / LEN;
  }
  const finRows = [];
  for (let s = .035, i = 0; s < .97; i++) { finRows.push([s, (i % 2 ? .72 : 1.02) * lerp(.9, 1.1, rnd()), rnd() * 6, 0]); s += .56 * Math.max(girth(s), .3) / LEN; }
  const hair = [];
  const lock = (root, dir, length, width, wave) => {
    const l = Math.hypot(...dir); hair.push([...root, ...dir.map((d) => d / l), length, width, rnd() * 6.3, wave]);
  };
  for (let i = 0; i < 46; i++) { // mane, a fan around the back of the skull
    const a = lerp(-2.35, 2.35, (i + .5) / 46) + (rnd() - .5) * .1, layer = i % 3;
    const y = Math.cos(a), z = Math.sin(a), r = .82;
    lock([-.35 - layer * .55, y * r + .12, z * r], [-.75 - rnd() * .3, y * 1.0 + .12, z * 1.0], lerp(2.2, 3.6, rnd()) * (y > -.2 ? 1.1 : .85), lerp(.17, .27, rnd()), .42);
  }
  for (let i = 0; i < 7; i++) { const z = (i - 3) * .12; lock([2.35 - Math.abs(z) * .8, -1.32, z], [-.25, -1, z * 1.3], lerp(1.5, 2.3, rnd()), .15, .34); } // beard
  for (const z of [1, -1]) { // whiskers and brow plumes
    lock([3.15, .55, z * .62], [.55, .45, z * 1.15], 8.2, .075, 1.35);
    lock([2.7, -.1, z * .66], [.1, -.55, z * 1.1], 5.4, .062, 1.25);
  }
  for (let i = 0; i < 17; i++) { // tail flame
    const a = (i / 17) * Math.PI * 2, back = i % 3;
    lock([-LEN + .7 + back * .9, Math.cos(a) * .08, Math.sin(a) * .08], [-1, Math.cos(a) * lerp(.35, .95, rnd()), Math.sin(a) * .6], lerp(2.2, 4.4, rnd()), lerp(.2, .32, rnd()), .5);
  }
  const parts = {
    tube: (() => { const m = grid(160, 14); return { n: m.idx.length, vao: vao([[0, m.p, 2]], m.idx) }; })(),
    scale: instanced(grid(4, 5, (u, v) => [u * 2 - 1, v]), { rows: scaleRows, sizes: [4] }),
    fin: instanced(grid(2, 5), { rows: finRows, sizes: [4] }),
    hair: instanced(grid(2, 16, (u, v) => [u * 2 - 1, v]), { rows: hair, sizes: [3, 3, 4] }),
  };

  // ---- spine texture and canvas size --------------------------------------
  const spine = new Float32Array(N * 3 * 4);
  const spineTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, spineTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, 3, 0, gl.RGBA, gl.FLOAT, null);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  let finest = 4; // how much finer than the screen to draw, lowered if the device can't keep up
  const size = { w: 0, h: 0, dpr: 1 };
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, finest > 1 ? 3 : 1.5);
    if (w === size.w && h === size.h && dpr === size.dpr) return;
    Object.assign(size, { w, h, dpr });
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }

  // ---- a finer drawing to copy from ----------------------------------------
  // Every dragon in turn is drawn here larger than life, with 4 samples a pixel.
  const [drawing, flattened] = [gl.createFramebuffer(), gl.createFramebuffer()], [color, depth] = [gl.createRenderbuffer(), gl.createRenderbuffer()];
  const image = gl.createTexture(), nothing = gl.createVertexArray(), sheet = { w: 0, h: 0 };
  const largest = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  function makeRoom(w, h) { // grows in steps, so a turning dragon seldom needs a new sheet
    if (w <= sheet.w && h <= sheet.h) return;
    sheet.w = Math.min(largest, Math.max(sheet.w, Math.ceil(w / 256) * 256)); sheet.h = Math.min(largest, Math.max(sheet.h, Math.ceil(h / 256) * 256));
    gl.bindRenderbuffer(gl.RENDERBUFFER, color); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA8, sheet.w, sheet.h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH_COMPONENT24, sheet.w, sheet.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, drawing);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindTexture(gl.TEXTURE_2D, image); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sheet.w, sheet.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, flattened); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);
  }

  // ---- one dragon's body --------------------------------------------------
  // It is { path, head, tiny, r, time, gold, bold }. path(u) is a point { x, y, z } on the
  // canvas, further along for a bigger u; head is the u its skull is at and tiny a small
  // step of u. r is the body's radius, time a clock in seconds, gold a tint, and bold
  // how much to enlarge the head and legs, so a small dragon still reads as one.
  const slope = ({ path, tiny }, u) => { const a = path(u - tiny), b = path(u + tiny); return [(b.x - a.x) / (2 * tiny), (b.y - a.y) / (2 * tiny)]; };
  const along = (D, u, pixels) => u + pixels / Math.hypot(...slope(D, u)); // for short distances
  const pts = Array.from({ length: N }, () => [0, 0, 0]);
  function buildSpine(D) {
    const gap = LEN * D.r / (N - 1);
    for (let i = 0, u = D.head; i < N; i++) {
      const p = D.path(u), [x, y] = slope(D, u), l = Math.hypot(x, y);
      const wave = D.r * 1.1 * Math.sin(D.time * .7 - i * gap / (D.r * 7));
      pts[i][0] = p.x - wave * y / l; pts[i][1] = -(p.y + wave * x / l); pts[i][2] = p.z;
      for (let k = 0; k < 3; k++) u = along(D, u, -gap / 3);
    }
    for (let pass = 0; pass < 2; pass++) for (let k = 1; k < N - 1; k++) for (let c = 0; c < 3; c++) pts[k][c] = pts[k][c] * .5 + (pts[k - 1][c] + pts[k + 1][c]) * .25;
    for (let k = 0; k < N; k++) {
      const p = pts[Math.max(k - 1, 0)], q = pts[Math.min(k + 1, N - 1)];
      let t = [p[0] - q[0], p[1] - q[1], p[2] - q[2]]; const l = Math.hypot(...t) || 1; t = t.map((v) => v / l);
      // Dorsal side faces the sky, leaning toward the reader on the way down.
      const down = clamp(-t[1] * 1.3, 0, 1), up = [-.85 * down * down * (3 - 2 * down), .74, .46];
      const dot = up[0] * t[0] + up[1] * t[1] + up[2] * t[2], u = up.map((v, c) => v - dot * t[c]), ul = Math.hypot(...u) || 1;
      spine.set(pts[k], k * 4); spine.set(t, (N + k) * 4); spine.set(u.map((v) => v / ul), (2 * N + k) * 4);
    }
    gl.bindTexture(gl.TEXTURE_2D, spineTexture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, 3, gl.RGBA, gl.FLOAT, spine);
  }

  // ---- drawing ------------------------------------------------------------
  const keyLight = [-.42, .74, .52];
  function use(name, D) {
    const p = programs[name], u = uniforms[name]; gl.useProgram(p);
    gl.uniform2f(u.uView, size.w, size.h); gl.uniform2f(u.uCam, 0, -size.h); gl.uniform1f(u.uR, D.r); gl.uniform1f(u.uTime, D.time * .5);
    gl.uniform3fv(u.uKey, keyLight); gl.uniform3fv(u.uGold, D.gold); gl.uniform1f(u.uBold, D.bold); gl.uniform1i(u.uSpine, 0); return u;
  }
  function drawDragon(D) {
    const u = use("mesh", D);
    gl.bindVertexArray(head.vao); gl.uniform4f(u.uLeg, 0, 0, 0, 0);
    for (const side of [1, -1]) { gl.uniform1f(u.uMirror, side); gl.drawElements(gl.TRIANGLES, head.n, gl.UNSIGNED_SHORT, 0); }
    gl.bindVertexArray(leg.vao);
    for (const [s, side, base, ph, scale] of [[.19, 1, -.5, 0, .8], [.19, -1, -.5, 2.4, .8], [.52, 1, .25, 1.4, .74], [.52, -1, .25, 3.9, .74]]) {
      gl.uniform4f(u.uLeg, s, side, base + .3 * Math.sin(D.time * .75 + ph), scale * D.bold); gl.drawElements(gl.TRIANGLES, leg.n, gl.UNSIGNED_SHORT, 0);
    }
    use("tube", D); gl.bindVertexArray(parts.tube.vao); gl.drawElements(gl.TRIANGLES, parts.tube.n, gl.UNSIGNED_SHORT, 0);
    for (const name of ["scale", "fin", "hair"]) {
      use(name, D); gl.bindVertexArray(parts[name].vao); gl.drawElementsInstanced(gl.TRIANGLES, parts[name].n, gl.UNSIGNED_SHORT, 0, parts[name].count);
    }
  }
  // The part of the canvas a dragon covers, in canvas pixels from the bottom left.
  function boxAround(D) {
    const reach = D.r * 6.5 * D.bold, xs = pts.map((p) => p[0]), ys = pts.map((p) => size.h + p[1]);
    const from = (v, end) => clamp(Math.floor((Math.min(...v) - reach) * size.dpr), 0, end), to = (v, end) => clamp(Math.ceil((Math.max(...v) + reach) * size.dpr), 0, end);
    const x = from(xs, canvas.width), y = from(ys, canvas.height);
    return { x, y, w: to(xs, canvas.width) - x, h: to(ys, canvas.height) - y };
  }
  // layout() gives the dragons, furthest first.
  function render() {
    const dragons = layout(), W = (resize(), canvas.width), H = canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    for (const D of dragons) {
      buildSpine(D);
      const { x, y, w, h } = boxAround(D); if (!w || !h) continue;
      // The smaller the dragon, the finer it is drawn. Whole powers of two average cleanly.
      let fine = finest;
      while (fine > 1 && (D.r * size.dpr * fine > 68 || Math.max(w, h, W, H) * fine > largest)) fine /= 2;
      makeRoom(w * fine, h * fine);
      gl.bindTexture(gl.TEXTURE_2D, spineTexture);
      gl.bindFramebuffer(gl.FRAMEBUFFER, drawing); gl.viewport(-x * fine, -y * fine, W * fine, H * fine);
      gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      drawDragon(D);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, drawing); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, flattened);
      gl.blitFramebuffer(0, 0, sheet.w, sheet.h, 0, 0, sheet.w, sheet.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
      const u = uniforms.copy; gl.useProgram(programs.copy); gl.bindVertexArray(nothing); gl.bindTexture(gl.TEXTURE_2D, image);
      gl.uniform4f(u.uBox, x / W * 2 - 1, y / H * 2 - 1, w / W * 2, h / H * 2); gl.uniform2f(u.uFrom, x, y);
      gl.uniform2f(u.uTexel, 1 / sheet.w, 1 / sheet.h); gl.uniform1f(u.uScale, fine); gl.uniform1i(u.uImage, 0);
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disable(gl.BLEND);
    }
  }

  // Told how long every frame took, and whether it held a drawing. After a run of drawings
  // that made the browser miss its own beat, it draws less finely, so a weak GPU keeps up.
  // The beat is measured, because a browser saving power runs at half speed with ease.
  let slow = 0, beat = 100;
  const pace = (ms, drew) => {
    beat = Math.min(ms, beat * 1.01);
    if (!drew) return;
    slow = ms > Math.max(24, beat * 1.5) && ms < 250 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 40 && finest > 1) { finest /= 2; slow = 0; }
  };
  return { render, pace };
}
