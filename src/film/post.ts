import * as THREE from 'three';

// HDR scene -> mip-chain bloom (13-tap down, tent up) -> one composite pass that grades,
// bends light around the rift and the black hole, and adds the film's grain.

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DOWN = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uPrefilter;
uniform float uThreshold;
varying vec2 vUv;
vec3 s(vec2 o) { return texture2D(tSrc, vUv + o * uTexel).rgb; }
void main() {
  vec3 a = s(vec2(-2.0, 2.0)), b = s(vec2(0.0, 2.0)), c = s(vec2(2.0, 2.0));
  vec3 d = s(vec2(-2.0, 0.0)), e = s(vec2(0.0, 0.0)), f = s(vec2(2.0, 0.0));
  vec3 g = s(vec2(-2.0, -2.0)), h = s(vec2(0.0, -2.0)), i = s(vec2(2.0, -2.0));
  vec3 j = s(vec2(-1.0, 1.0)), k = s(vec2(1.0, 1.0)), l = s(vec2(-1.0, -1.0)), m = s(vec2(1.0, -1.0));
  vec3 col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  if (uPrefilter > 0.5) {
    float br = max(max(col.r, col.g), col.b);
    float knee = uThreshold * 0.6;
    float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
    soft = soft * soft / (4.0 * knee + 1e-4);
    float w = max(soft, br - uThreshold) / max(br, 1e-4);
    col *= w;
    col = min(col, vec3(40.0));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const UP = /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tBase;
uniform vec2 uTexel;
uniform float uRadius;
varying vec2 vUv;
void main() {
  vec2 o = uTexel * uRadius;
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += (texture2D(tSrc, vUv + vec2(-o.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(o.x, 0.0)).rgb
      + texture2D(tSrc, vUv + vec2(0.0, -o.y)).rgb + texture2D(tSrc, vUv + vec2(0.0, o.y)).rgb) * 2.0;
  c += texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb + texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb
     + texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb + texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb;
  gl_FragColor = vec4(texture2D(tBase, vUv).rgb + c / 16.0, 1.0);
}`;

const COMPOSITE = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uExposure;
uniform float uTime;
uniform float uAspect;
uniform float uGrain;
uniform float uVignette;
uniform float uCA;
uniform float uFlash;
uniform vec3 uFlashColor;
// rift lens: centre (xy, uv space), half-length along its axis, strength; axis angle
uniform vec4 uRift;
uniform float uRiftAxis;
// black hole lens: centre (xy), Einstein radius (z, in y-units), strength (w)
uniform vec4 uHole;
uniform float uFade;
varying vec2 vUv;

vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

vec2 lens(vec2 uv) {
  vec2 o = uv;
  // the rift: space is pulled toward the crack, most near its middle
  if (uRift.w > 0.001) {
    vec2 ax = vec2(cos(uRiftAxis), sin(uRiftAxis));
    vec2 nx = vec2(-ax.y, ax.x);
    vec2 p = (uv - uRift.xy) * vec2(uAspect, 1.0);
    float along = dot(p, ax), across = dot(p, nx);
    float L = uRift.z;
    float env = 1.0 - smoothstep(L * 0.55, L * 1.25, abs(along));
    float pull = uRift.w * env * across / (across * across * 22.0 + 0.012);
    o -= (nx * pull * 0.012) / vec2(uAspect, 1.0);
  }
  // the black hole: an Einstein ring bends the sky around the shadow
  if (uHole.w > 0.001) {
    vec2 p = (uv - uHole.xy) * vec2(uAspect, 1.0);
    float r = length(p) + 1e-4;
    float re = uHole.z;
    float bend = uHole.w * re * re / r;
    bend = min(bend, r * 0.92);
    // keep the bend local, so the words below the hole stay straight
    bend *= 1.0 - smoothstep(re * 1.35, re * 2.2, r);
    o -= (p / r) * bend / vec2(uAspect, 1.0);
  }
  return o;
}

void main() {
  vec2 uv = lens(vUv);
  vec2 cc = uv - 0.5;
  float ca = uCA * dot(cc, cc);
  vec3 col;
  col.r = texture2D(tScene, uv - cc * ca).r;
  col.g = texture2D(tScene, uv).g;
  col.b = texture2D(tScene, uv + cc * ca).b;
  vec3 bloom = texture2D(tBloom, uv).rgb;
  col += bloom * uBloom;
  col += uFlashColor * uFlash;
  col *= uExposure;
  col = aces(col);
  // gentle filmic grade: lift the shadows toward indigo, keep the highlights warm
  col = mix(col, col * vec3(1.02, 0.98, 1.06) + vec3(0.006, 0.004, 0.016), 0.6);
  float v = smoothstep(1.25, 0.25, length(cc * vec2(uAspect * 0.62, 1.0)));
  col *= mix(1.0, v, uVignette);
  col = pow(col, vec3(1.0 / 2.2));
  float g = hash(vUv * 1024.0 + fract(uTime * 3.17) * 97.0) - 0.5;
  col += g * uGrain;
  col += (hash(vUv * 512.0 + 3.1) - 0.5) / 255.0;
  col *= uFade;
  gl_FragColor = vec4(col, 1.0);
}`;

function quad(mat: THREE.ShaderMaterial) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  m.frustumCulled = false;
  return m;
}

export class Post {
  renderer: THREE.WebGLRenderer;
  sceneRT: THREE.WebGLRenderTarget;
  mips: THREE.WebGLRenderTarget[] = [];
  ups: THREE.WebGLRenderTarget[] = [];
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  fsScene = new THREE.Scene();
  fsQuad: THREE.Mesh;
  downMat: THREE.ShaderMaterial;
  upMat: THREE.ShaderMaterial;
  comp: THREE.ShaderMaterial;
  levels: number;
  constructor(renderer: THREE.WebGLRenderer, opts: { samples: number; levels: number }) {
    this.renderer = renderer;
    this.levels = opts.levels;
    const gl = renderer.getContext();
    const half = renderer.capabilities.isWebGL2 && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
    const type = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
    void gl;
    this.sceneRT = new THREE.WebGLRenderTarget(4, 4, { type, samples: opts.samples, depthBuffer: true });
    for (let i = 0; i < this.levels; i++) {
      this.mips.push(new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false }));
      this.ups.push(new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false }));
    }
    this.downMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: DOWN, uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uPrefilter: { value: 0 }, uThreshold: { value: 1.0 } }, depthTest: false, depthWrite: false });
    this.upMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: UP, uniforms: { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 1.0 } }, depthTest: false, depthWrite: false });
    this.comp = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: COMPOSITE, depthTest: false, depthWrite: false,
      uniforms: {
        tScene: { value: this.sceneRT.texture }, tBloom: { value: null }, uBloom: { value: 0.65 }, uExposure: { value: 1.0 },
        uTime: { value: 0 }, uAspect: { value: 1 }, uGrain: { value: 0.045 }, uVignette: { value: 0.55 }, uCA: { value: 0.012 },
        uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color(0.62, 0.7, 1.0) },
        uRift: { value: new THREE.Vector4(0.5, 0.5, 0.4, 0) }, uRiftAxis: { value: 0 },
        uHole: { value: new THREE.Vector4(0.5, 0.5, 0.1, 0) }, uFade: { value: 1 },
      },
    });
    this.fsQuad = quad(this.downMat);
    this.fsScene.add(this.fsQuad);
  }
  setSize(w: number, h: number) {
    this.sceneRT.setSize(w, h);
    let mw = Math.max(1, w >> 1), mh = Math.max(1, h >> 1);
    for (let i = 0; i < this.levels; i++) {
      this.mips[i].setSize(mw, mh);
      this.ups[i].setSize(mw, mh);
      mw = Math.max(1, mw >> 1); mh = Math.max(1, mh >> 1);
    }
    this.comp.uniforms.uAspect.value = w / h;
  }
  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.fsQuad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.cam);
  }
  render(scene: THREE.Scene, camera: THREE.Camera) {
    const r = this.renderer;
    r.setRenderTarget(this.sceneRT);
    r.render(scene, camera);
    // bloom: downsample chain
    let src: THREE.Texture = this.sceneRT.texture;
    let sw = this.sceneRT.width, sh = this.sceneRT.height;
    for (let i = 0; i < this.levels; i++) {
      const u = this.downMat.uniforms;
      u.tSrc.value = src; u.uTexel.value.set(1 / sw, 1 / sh); u.uPrefilter.value = i === 0 ? 1 : 0;
      this.pass(this.downMat, this.mips[i]);
      src = this.mips[i].texture; sw = this.mips[i].width; sh = this.mips[i].height;
    }
    // upsample back, adding each level
    let up: THREE.Texture = this.mips[this.levels - 1].texture;
    for (let i = this.levels - 2; i >= 0; i--) {
      const u = this.upMat.uniforms;
      const from = i + 1;
      u.tSrc.value = up; u.tBase.value = this.mips[i].texture;
      u.uTexel.value.set(1 / this.mips[from].width, 1 / this.mips[from].height);
      this.pass(this.upMat, this.ups[i]);
      up = this.ups[i].texture;
    }
    this.comp.uniforms.tBloom.value = up;
    this.pass(this.comp, null);
  }
}
