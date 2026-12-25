// Depth-parallax film renderer: two photoreal stills (with depth maps) on one full-screen triangle.
// Each still is pushed into with depth-aware dolly + sideways parallax; scenes hand over with a depth,
// light or fade cut. Film grain, vignette and per-scene effects (stars, rain, dust, holo shimmer).

const VS = `
attribute vec2 p;
varying vec2 vUv;
void main(){ vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D cA, dA, cB, dB;
uniform vec2 scA, scB;      // cover scale of each image (<=1 per axis)
uniform vec4 camA, camB;    // x: depth push t, y: zoom, zw: sideways parallax
uniform vec4 cenA, cenB;    // xy: image point at screen centre, z: focus depth
uniform vec4 fxA, fxB;      // stars, rain, dust, holo
uniform vec4 rbA, rbB;      // rain box (image uv x0 y0 x1 y1)
uniform vec2 texA, texB;    // image size in px
uniform float mixv, cut, over, time, bright, aspect;
uniform vec2 lightP;

float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y);
}

vec2 warp(sampler2D d, vec2 su, vec2 sc, vec4 cam, vec4 cen, out float z){
  vec2 q = (su - 0.5) * sc / (1.0 + over);
  vec2 s = cen.xy + q / cam.y;
  z = texture2D(d, s).r;
  for (int i = 0; i < 3; i++){
    s = cen.xy + q * (1.0 - cam.x * z) / cam.y + cam.zw * (z - cen.z);
    s = clamp(s, vec2(0.001), vec2(0.999));
    z = texture2D(d, s).r;
  }
  return s;
}

vec3 shade(sampler2D c, vec2 s, vec2 su, float z, vec4 fx, vec2 tex, vec4 rb){
  vec2 r = (s - 0.5) * 0.0016;
  vec3 col = vec3(texture2D(c, s + r).r, texture2D(c, s).g, texture2D(c, s - r).b);
  float L = dot(col, vec3(0.3, 0.59, 0.11));
  if (fx.x > 0.5) {                         // stars twinkle in the sky
    vec2 cell = floor(s * tex);
    float h = h1(cell), h2 = h1(cell + 7.3);
    float tw = 0.62 + 0.38 * sin(time * (1.3 + 3.0 * h) + 6.2831 * h2);
    float sky = step(z, 0.025);
    col *= mix(1.0, tw * 1.35, sky * smoothstep(0.3, 0.75, L));
  }
  if (fx.y > 0.5) {                         // rain beyond the glass
    vec2 u = vec2(su.x * aspect, su.y);
    float rr = 0.0;
    for (int k = 0; k < 2; k++) {
      float fk = float(k);
      vec2 g = u * vec2(70.0 + 40.0 * fk, 2.6) + vec2(fk * 3.7, -time * (2.4 + fk));
      vec2 cl = floor(g);
      float h = h1(cl + fk * 11.0);
      float line = smoothstep(0.08, 0.0, abs(fract(g.x) - 0.5));
      float y = fract(g.y + h * 7.0);
      rr += line * smoothstep(0.0, 0.25, y) * smoothstep(0.9, 0.45, y) * step(0.7, h) * (0.6 + 0.4 * fk);
    }
    vec2 bx = smoothstep(rb.xy, rb.xy + 0.01, s) * (1.0 - smoothstep(rb.zw - 0.01, rb.zw, s));
    col += rr * 0.2 * bx.x * bx.y * vec3(0.8, 0.86, 0.95);
  }
  if (fx.z > 0.5) {                         // dust motes in the light
    vec2 u = vec2(su.x * aspect, su.y) * 11.0 + vec2(time * 0.03, -time * 0.045);
    float m = 0.0;
    for (int k = 0; k < 2; k++) {
      vec2 g = u * (1.0 + float(k) * 0.7) + float(k) * 5.1;
      vec2 cl = floor(g);
      vec2 p = vec2(h1(cl), h1(cl + 3.1)) * 0.8 + 0.1;
      p += 0.08 * vec2(sin(time * 0.7 + h1(cl) * 6.0), cos(time * 0.5 + h1(cl + 1.0) * 6.0));
      m += smoothstep(0.045, 0.0, length(fract(g) - p)) * step(0.8, h1(cl + 9.0));
    }
    col += m * 0.32 * smoothstep(0.25, 0.85, L) * vec3(1.0, 0.92, 0.78);
  }
  if (fx.w > 0.5) {                         // hologram shimmer on cyan light
    float cy = smoothstep(0.1, 0.35, col.b - col.r) * smoothstep(0.35, 0.7, L);
    col += cy * (0.06 * sin(su.y * 900.0 - time * 12.0) + 0.05 * sin(time * 3.1)) * vec3(0.6, 0.9, 1.0);
  }
  return col;
}

void main(){
  vec2 su = vec2(vUv.x, 1.0 - vUv.y);
  float zA, zB;
  vec2 sA = warp(dA, su, scA, camA, cenA, zA);
  vec3 colA = shade(cA, sA, su, zA, fxA, texA, rbA);
  vec3 col = colA;
  if (mixv > 0.0005) {
    vec2 sB = warp(dB, su, scB, camB, cenB, zB);
    vec3 colB = shade(cB, sB, su, zB, fxB, texB, rbB);
    float w; float glow = 0.0;
    if (cut < 0.5) {                         // depth cut: the far world changes first, the near things last, a warm seam travels forward
      float key = 0.5 * zA + 0.5 * vnoise(su * vec2(aspect, 1.0) * 2.5);
      float e = mixv * 1.32 - 0.16;
      w = 1.0 - smoothstep(e - 0.16, e + 0.16, key);
      w = max(w, smoothstep(0.55, 0.95, mixv));
      float dd = (key - e) / 0.045;
      glow = exp(-dd * dd) * 4.0 * mixv * (1.0 - mixv);
      col = mix(colA, colB, w) + glow * vec3(0.32, 0.22, 0.12);
    } else if (cut < 1.5) {                  // light cut: the lamp comes on, light spreads from it
      float key = length((su - lightP) * vec2(aspect, 1.0)) / 1.3;
      float e = mixv * 1.25 - 0.1;
      w = 1.0 - smoothstep(e - 0.12, e + 0.12, key);
      float fl = mixv < 0.22 ? 0.6 + 0.4 * sin(time * 38.0) : 1.0;
      col = mix(colA, colB, clamp(w * fl, 0.0, 1.0));
    } else {                                  // fade through dark
      w = smoothstep(0.0, 1.0, mixv);
      col = mix(colA, colB, w) * (1.0 - 0.75 * sin(3.14159 * mixv));
    }
  }
  vec2 v = (su - 0.5) * vec2(1.05, 1.0);
  col *= mix(1.0, smoothstep(1.15, 0.3, length(v)), 0.32);
  col *= bright;
  col += (h1(su * 913.0 + fract(time * 7.3) * 91.0) - 0.5) * 0.035;
  gl_FragColor = vec4(col, 1.0);
}`;

export interface View { t: number; zoom: number; cx: number; cy: number; mx: number; my: number; zf: number }
export interface Layer { color: WebGLTexture; depth: WebGLTexture; w: number; h: number; view: View; fx: number[]; scale: [number, number]; rb: number[] }

export class Film {
  gl: WebGLRenderingContext;
  mips = false;
  prog: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null> = {};
  constructor(public canvas: HTMLCanvasElement) {
    const opts = { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' as const };
    const gl2 = canvas.getContext('webgl2', opts) as WebGL2RenderingContext | null;
    const gl = (gl2 || canvas.getContext('webgl', opts)) as WebGLRenderingContext | null;
    if (!gl) throw new Error('no webgl');
    this.gl = gl; this.mips = !!gl2;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
    this.prog = p; gl.useProgram(p);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['cA', 'dA', 'cB', 'dB', 'scA', 'scB', 'camA', 'camB', 'cenA', 'cenB', 'fxA', 'fxB', 'rbA', 'rbB', 'texA', 'texB', 'mixv', 'cut', 'over', 'time', 'bright', 'aspect', 'lightP'])
      this.u[n] = gl.getUniformLocation(p, n);
    gl.uniform1i(this.u.cA, 0); gl.uniform1i(this.u.dA, 1); gl.uniform1i(this.u.cB, 2); gl.uniform1i(this.u.dB, 3);
  }
  texture(img: TexImageSource, lum = false): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const f = lum ? gl.LUMINANCE : gl.RGB;
    gl.texImage2D(gl.TEXTURE_2D, 0, f, f, gl.UNSIGNED_BYTE, img);
    const mip = this.mips && !lum;
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  update(t: WebGLTexture, src: TexImageSource) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
    if (this.mips) gl.generateMipmap(gl.TEXTURE_2D);
  }
  free(t: WebGLTexture) { this.gl.deleteTexture(t); }
  resize(w: number, h: number) {
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.gl.viewport(0, 0, w, h);
  }
  draw(A: Layer, B: Layer | null, mix: number, cut: number, light: [number, number], o: { over: number; time: number; bright: number; aspect: number }) {
    const gl = this.gl, u = this.u;
    const bind = (unit: number, t: WebGLTexture) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
    const L = B || A;
    bind(0, A.color); bind(1, A.depth); bind(2, L.color); bind(3, L.depth);
    const set = (s: 'A' | 'B', l: Layer) => {
      gl.uniform2f(u['sc' + s], l.scale[0], l.scale[1]);
      gl.uniform4f(u['cam' + s], l.view.t, l.view.zoom, l.view.mx, l.view.my);
      gl.uniform4f(u['cen' + s], l.view.cx, l.view.cy, l.view.zf, 0);
      gl.uniform4f(u['fx' + s], l.fx[0], l.fx[1], l.fx[2], l.fx[3]);
      gl.uniform2f(u['tex' + s], l.w, l.h);
      gl.uniform4f(u['rb' + s], l.rb[0], l.rb[1], l.rb[2], l.rb[3]);
    };
    set('A', A); set('B', L);
    gl.uniform1f(u.mixv, B ? mix : 0);
    gl.uniform1f(u.cut, cut);
    gl.uniform2f(u.lightP, light[0], light[1]);
    gl.uniform1f(u.over, o.over); gl.uniform1f(u.time, o.time); gl.uniform1f(u.bright, o.bright); gl.uniform1f(u.aspect, o.aspect);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
