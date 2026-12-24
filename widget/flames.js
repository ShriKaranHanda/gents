// A gas burner with one flame per working agent, drawn in a single WebGL2 pass.
// Taller flames are agents getting through more tokens.
const MAX = 24
const BASE = 20 // the burner's height above the bottom edge, in CSS pixels
const frag = `#version 300 es
precision highp float;
uniform vec2 size; uniform float t, base; uniform int count; uniform bool paper;
uniform vec4 f[${MAX}]; // centre x, height, half width, seed
out vec4 o;

float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),u=fract(p); u=u*u*(3.-2.*u);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y); }
float fbm(vec2 p){ return noise(p)*.55+noise(p*2.1+7.)*.3+noise(p*4.3+3.)*.15; }

// Half the width of a flame at height y (0 port, 1 tip).
float body(float y){ return pow(clamp(y,0.,1.)+.02,.42)*pow(max(1.-y,0.),.72)*1.45; }

void main(){
  vec2 p=gl_FragCoord.xy;
  vec3 c=vec3(0); float a=0.;
  for(int i=0;i<count;i++){
    vec4 k=f[i]; if(abs(p.x-k.x)>k.z*5.+20.) continue;
    float y=(p.y-base)/k.y, s=k.w*17.;
    float up=max(y,0.);
    // The draught grows with height: steady at the port, loose at the tip.
    float sway=(fbm(vec2(s,up*1.5-t*1.6))-.5)*up*up*2.0+sin(t*1.1+s)*.09*up;
    float lick=1.+(noise(vec2(s+9.,t*2.6))-.5)*.22;
    float h=up/lick, x=(p.x-k.x)/k.z-sway;
    x+=(fbm(vec2(x*1.4+s,h*3.4-t*2.8))-.5)*.75*h; // curls along the edges
    float w=body(h);
    float edge=w-abs(x), foot=smoothstep(-.02,.015,y);
    float soft=.16+.42*h;
    float in_=smoothstep(0.,soft,edge)*foot;
    // Outer mantle: hollow, brightest along its skin, thinning to nothing at the tip.
    float skin=exp(-pow(edge-soft*.6,2.)/(.03+.09*h));
    float mantle=in_*(.38+.62*skin)*(1.-smoothstep(.45,1.02,h)*.9);
    // Inner cone: the hot, sharp, pale part.
    float ch=h/(.50+.05*sin(t*3.+s)), cw=pow(max(1.-ch,0.),.8)*pow(ch+.03,.22)*.62, ce=cw-abs(x+sway*.5);
    float cone=smoothstep(0.,.20,ce)*foot;
    float rim=exp(-pow(ce-.05,2.)/.008)*smoothstep(1.02,.7,ch)*foot;
    float streak=.72+.56*fbm(vec2(x*3.+s,up*3.6-t*3.6));

    vec3 deep=vec3(.075,.13,.98), sky=vec3(.20,.47,1.), ice=vec3(.80,.95,1.), violet=vec3(.46,.27,1.);
    vec3 col=mix(sky,deep,smoothstep(.05,.62,h)); col=mix(col,violet,smoothstep(.5,1.,h)*.7);
    c+=col*mantle*streak*1.35+sky*cone*.55+ice*(rim*.50+cone*exp(-ch*2.6)*.60);
    // Light it throws on the air and on the burner.
    float d=length(vec2((p.x-k.x)/(k.z*2.3),(p.y-base-k.y*.34)/(k.y*.62)));
    c+=vec3(.05,.10,.60)*exp(-d*d*1.5)*.50;
    c+=vec3(.16,.34,1.)*exp(-pow((p.x-k.x)/(k.z*1.5),2.)-pow((p.y-base)/(base*.25),2.))*.85;
    a=max(a,max(mantle,max(cone,rim)*.95));
  }
  float fade=smoothstep(0.,base*.8,p.y)*smoothstep(1.,.88,p.y/size.y); // no hard edge where the canvas ends
  c=(1.-exp(-c*1.55))*fade; a*=fade;
  if(paper){ float m=clamp(max(a,max(c.r,max(c.g,c.b))*.35),0.,1.); o=vec4(mix(vec3(.05,.10,.86),c,.55)*m,m); }
  else { float m=max(c.r,max(c.g,c.b)); o=vec4(c+(hash(p+t)-.5)/255.,m); }
}`

export class Flames {
  constructor(canvas) {
    this.canvas = canvas
    this.lit = []
    const gl = this.gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'low-power' })
    if (!gl) return
    const program = this.program = gl.createProgram()
    for (const [type, src] of [[gl.VERTEX_SHADER, `#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID%2,gl_VertexID/2)*4.-1.;gl_Position=vec4(p,0,1);}`], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type)
      gl.shaderSource(s, src)
      gl.compileShader(s)
      gl.attachShader(program, s)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('pilotlight:', gl.getProgramInfoLog(program)); this.gl = null; return }
    gl.useProgram(program)
    this.at = Object.fromEntries(['size', 't', 'base', 'count', 'paper', 'f'].map(n => [n, gl.getUniformLocation(program, n)]))
  }

  /** `targets`: [{ key, x, h, w }] in CSS pixels. Flames catch, move and go out smoothly. */
  set(targets) {
    const next = targets.slice(0, MAX)
    for (const f of this.lit) f.gone = true
    for (const t of next) {
      const f = this.lit.find(f => f.key === t.key)
      if (f) Object.assign(f, { gone: false, to: t })
      else this.lit.push({ key: t.key, seed: Math.random() * 9 + 1, x: t.x, h: 0, w: t.w, to: t, gone: false })
    }
  }

  draw(seconds, dt, paper) {
    const { gl, canvas } = this
    if (!gl) return
    const r = Math.min(devicePixelRatio || 1, 2)
    const w = Math.round(canvas.clientWidth * r), h = Math.round(canvas.clientHeight * r)
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
    const k = dt === Infinity ? 1 : 1 - Math.exp(-dt * 3.2)
    for (const f of this.lit) {
      f.x += (f.to.x - f.x) * k
      f.w += (f.to.w - f.w) * k
      f.h += ((f.gone ? 0 : f.to.h) - f.h) * k
    }
    this.lit = this.lit.filter(f => !f.gone || f.h > 1)
    const shown = this.lit.slice(0, MAX)
    gl.viewport(0, 0, w, h)
    gl.uniform2f(this.at.size, w, h)
    gl.uniform1f(this.at.t, seconds % 1000)
    gl.uniform1f(this.at.base, BASE * r)
    gl.uniform1i(this.at.paper, paper ? 1 : 0)
    gl.uniform1i(this.at.count, shown.length)
    if (shown.length) gl.uniform4fv(this.at.f, shown.flatMap(f => [f.x * r, Math.max(f.h, .5) * r, f.w * r, f.seed]))
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}
