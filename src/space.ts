import * as THREE from 'three';
import { Q, WorldObj, planetarySystem, SystemObj, blackHole, sky, reseed, NOISE } from './worlds';
import { upgradePlanets } from './planet';
import { build as buildIslands } from './worlds2/islands';
import { build as buildWhale } from './worlds2/whale';
import { build as buildRunes, RunesObj } from './worlds2/runes';
import { build as buildGates, GatesObj } from './worlds2/gates';
import { fissure, FissureObj } from './fissure';
import { GalaxyDisk } from './photos';
import { CSS3DRenderer, CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';

interface Station {
  pos: THREE.Vector3;
  cam: THREE.Vector3;
  frame: [number, number, number, number];
  nebA: string;
  nebB: string;
}

const S = (p: [number, number, number], c: [number, number, number], frame: [number, number, number, number], nebA: string, nebB: string): Station => ({
  pos: new THREE.Vector3(...p), cam: new THREE.Vector3(...c), frame, nebA, nebB,
});

const STATIONS: Station[] = [
  S([0, 0, 0], [0, 0, 60], [0, 0, 0, 0], '#14082c', '#04202a'),
  S([60, -12, -150], [0, 16, 62], [-0.2, 0, 0, 0.22], '#1a0e3a', '#062a34'),
  S([-50, 18, -300], [0, 10, 74], [-0.2, 0, 0, 0.22], '#12082a', '#0a1e3a'),
  S([44, 6, -450], [0, 6, 86], [-0.27, 0, 0, 0.24], '#0e0a24', '#20103a'),
  S([-40, -10, -600], [0, 30, 56], [-0.22, -0.02, 0, 0.24], '#0a1a30', '#1a1020'),
  S([0, 0, -760], [0, 6, 76], [0, 0.26, 0, 0.26], '#1a0804', '#06060f'),
];
export const CHAPTERS = STATIONS.length;
const BH_R = 6;
const PLANET_R = [1.3, 1.1, 2.6, 1.0, 1.2];

const fsVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const nebulaGenFrag = /* glsl */ `
  varying vec2 vUv;
  ${NOISE}
  void main() {
    float lon = vUv.x * 6.2831853;
    float lat = (vUv.y - 0.5) * 3.1415926;
    vec3 dir = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
    vec3 p = dir * 1.7 + 3.7;
    vec3 w = vec3(fbm(p + 1.7), fbm(p + 9.2), fbm(p + 4.4));
    float a = smoothstep(0.0, 0.65, fbm(p * 1.2 + w * 1.5));
    float b = smoothstep(0.05, 0.7, fbm(p * 2.0 - w * 1.2 + 3.0));
    float bl = dot(dir, normalize(vec3(0.35, 1.0, 0.15)));
    float band = exp(-bl * bl * 16.0) * (0.55 + fbm(dir * 6.0) * 0.9);
    float rift = smoothstep(0.05, 0.4, fbm(dir * 4.0 + 20.0)) * exp(-bl * bl * 60.0);
    float dust = clamp(smoothstep(0.1, 0.5, fbm(p * 3.2 + 7.0)) + rift * 0.8, 0.0, 1.0);
    gl_FragColor = vec4(a, b, dust, band);
  }
`;

const nebulaVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const nebulaFrag = /* glsl */ `
  uniform sampler2D tNebula;
  uniform vec3 uA;
  uniform vec3 uB;
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    vec4 n = texture2D(tNebula, vUv);
    vec3 col = uA * n.r + uB * n.g * 0.8;
    col += vec3(0.62, 0.58, 0.55) * n.a * 0.22;
    col *= 1.0 - n.b * 0.7;
    gl_FragColor = vec4(col * uIntensity, 1.0);
  }
`;

const brightFrag = /* glsl */ `
  uniform sampler2D tScene;
  uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tScene, vUv + uTexel * vec2(-1.0, -1.0)).rgb
           + texture2D(tScene, vUv + uTexel * vec2( 1.0, -1.0)).rgb
           + texture2D(tScene, vUv + uTexel * vec2(-1.0,  1.0)).rgb
           + texture2D(tScene, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
    c *= 0.25;
    float l = max(max(c.r, c.g), c.b);
    gl_FragColor = vec4(c * smoothstep(0.35, 1.2, l), 1.0);
  }
`;

const blurFrag = /* glsl */ `
  uniform sampler2D tSrc;
  uniform vec2 uDir;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
    c += texture2D(tSrc, vUv + uDir * 1.385).rgb * 0.316;
    c += texture2D(tSrc, vUv - uDir * 1.385).rgb * 0.316;
    c += texture2D(tSrc, vUv + uDir * 3.231).rgb * 0.070;
    c += texture2D(tSrc, vUv - uDir * 3.231).rgb * 0.070;
    gl_FragColor = vec4(c, 1.0);
  }
`;

const compositeFrag = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uTime;
  uniform float uAspect;
  uniform float uWarp;
  uniform float uFlash;
  uniform vec4 uRip[4];
  uniform vec3 uBH;
  uniform float uLens;
  uniform float uTear;
  uniform float uTearAng;
  uniform float uTearSeed;
  uniform vec2 uTearC;
  uniform float uTearLen;
  uniform float uTunnel;
  uniform float uBloom;
  uniform float uRays;
  uniform vec2 uRayC;
  uniform float uReveal;
  varying vec2 vUv;

  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
  }

  void main() {
    vec2 uv = vUv;
    vec2 asp = vec2(uAspect, 1.0);
    vec2 suv = uv;
    float shadow = 0.0;

        if (uLens > 0.001) {
      vec2 v = (uv - uBH.xy) * asp;
      float d = length(v) + 1e-5;
      float E = uBH.z * 2.4;
      float defl = E * E / d * smoothstep(E * 14.0, E * 3.0, d) * uLens;
      vec2 src = uBH.xy + (v / d) * (d - defl) / asp;
      suv = src;
      shadow = smoothstep(uBH.z * 1.05, uBH.z * 0.95, d) * uLens;
    }

        float seam = 0.0;
    float rift = 0.0;
    float open = 0.0;
    float outside = 1.0;
    float rimD = 1.0;
    float along = 0.0;
    float sd = 0.0;
    float flick = 1.0;
    vec2 tp = vec2(0.0);
    vec2 n = vec2(cos(uTearAng), sin(uTearAng));
    vec2 tdir = vec2(-n.y, n.x);
    if (uTear > 0.01) {
      tp = (uv - uTearC) * asp;
      along = dot(tp, tdir);
      float taper = 1.0 - smoothstep(uTearLen * 0.45, uTearLen, abs(along));
      open = uTear * taper;
      float jag = (vn(vec2(along * 5.0 + uTearSeed, uTearSeed)) - 0.5) * 0.1
                + (vn(vec2(along * 17.0 - uTearSeed, uTearSeed * 0.7)) - 0.5) * 0.04
                + (vn(vec2(along * 53.0, uTearSeed + uTime * 0.7)) - 0.5) * 0.012;
      sd = dot(tp, n) - jag * min(uTear * 1.4, 1.0);
      float w = 0.075 * open * (0.35 + 0.65 * vn(vec2(along * 2.2 + uTearSeed * 3.0, 2.0)));
      float a = abs(sd);
      outside = max(a - w, 0.0);
      rimD = abs(a - w);
      suv -= (n / asp) * sign(sd) * w * 1.2 * exp(-outside * 6.0);
      rift = smoothstep(w, w * 0.6, a) * step(0.0004, w);
      flick = 0.65 + 0.35 * vn(vec2(along * 38.0, uTime * 9.0));
      seam = exp(-outside * 60.0) * open;
    }

        float light = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 r = uRip[i];
      float t = uTime - r.z;
      if (r.w <= 0.0 || t < 0.0 || t > 2.0) continue;
      vec2 dv = (uv - r.xy) * asp;
      float d = length(dv);
      float x = (d - t * (0.7 + r.w * 0.3)) / (0.04 + t * 0.05);
      float ring = exp(-x * x);
      float life = pow(1.0 - t / 2.0, 2.0);
      suv += (dv / max(d, 1e-4)) * sin(x * 2.6) * ring * life * r.w * 0.02 / asp;
      light += ring * life * r.w * 0.08;
    }

    vec2 c = uv - 0.5;
    vec2 ca = c * (0.0012 + uWarp * 0.01) + n * seam * 0.01;
    vec3 col;
    col.r = texture2D(tScene, suv + ca).r;
    col.g = texture2D(tScene, suv).g;
    col.b = texture2D(tScene, suv - ca).b;

    if (uWarp > 0.04) {
      vec3 acc = vec3(0.0);
      for (int i = 1; i <= 4; i++) {
        float k = 1.0 - float(i) * 0.035 * uWarp;
        acc += texture2D(tScene, 0.5 + (suv - 0.5) * k).rgb;
      }
      col = mix(col, (col + acc) / 5.0, clamp(uWarp, 0.0, 0.8));
    }

    col += texture2D(tBloom, suv).rgb * uBloom;
    if (uRays > 0.001) {
      vec2 rdir = uRayC - suv;
      vec3 racc = vec3(0.0);
      float rsum = 0.0;
      for (int i = 1; i <= 5; i++) {
        float k = float(i) / 5.0;
        float wt = 1.0 - k * 0.85;
        racc += texture2D(tBloom, suv + rdir * k * 0.4).rgb * wt;
        rsum += wt;
      }
      col += racc / rsum * uRays * 0.7;
    }
    col *= 1.0 - shadow;

    if (open > 0.002) {
      vec2 g = (tp + vec2(uTime * 0.004, 0.0)) * 110.0;
      vec2 cell = floor(g);
      float star = step(0.975, h21(cell + uTearSeed)) * smoothstep(0.32, 0.0, length(fract(g) - 0.5));
      float neb = vn(tp * 5.0 + uTearSeed) * vn(tp * 11.0 - uTearSeed);
      vec3 beyond = vec3(0.01, 0.004, 0.03) + neb * vec3(0.45, 0.16, 0.7) + star * vec3(1.2, 1.1, 1.4);
      beyond += vec3(0.6, 0.4, 0.9) * exp(-abs(sd) * 160.0) * 0.12;
      col = mix(col, beyond, rift);

      vec2 gp = (tp - n * sign(sd) * 0.04 * open * exp(-outside * 6.0)) * 26.0;
      vec2 gf = abs(fract(gp) - 0.5);
      float grid = smoothstep(0.06, 0.0, 0.5 - max(gf.x, gf.y));
      col += vec3(0.25, 0.65, 1.0) * grid * exp(-outside * 13.0) * open * 0.45 * (1.0 - rift);

      float edge = 1.0 - rift * 0.92;
      vec3 heat = vec3(1.0, 0.96, 0.86) * exp(-rimD * 520.0) * 1.5
                + (vec3(1.0, 0.66, 0.24) * exp(-outside * 55.0) * 0.9
                +  vec3(1.0, 0.3, 0.06) * exp(-outside * 14.0) * 0.3) * edge;
      col += heat * open * flick;

      float cr = abs(vn(vec2(along * 13.0 + uTearSeed, sd * 13.0)) - 0.5);
      col += vec3(1.0, 0.72, 0.35) * smoothstep(0.018, 0.0, cr) * exp(-outside * 16.0) * open * 0.8 * (1.0 - rift);

      vec2 eg = vec2(along * 46.0, (abs(sd) - uTime * 0.05) * 46.0);
      vec2 ec = floor(eg);
      float ember = step(0.93, h21(ec + uTearSeed * 3.1)) * smoothstep(0.22, 0.0, length(fract(eg) - 0.5));
      col += vec3(1.0, 0.7, 0.32) * ember * exp(-outside * 9.0) * open * 1.4 * (1.0 - rift);
    }
    col += light * vec3(0.8, 0.88, 1.0);

        vec3 sceneCol = col;
    vec3 tunCol = vec3(0.0);
    if (uTunnel > 0.001 || uReveal > 0.001) {
      vec2 v = (uv - 0.5) * asp;
      float r = length(v) + 1e-3;
      float a = atan(v.y, v.x);
      float z = 0.32 / r + uTime * 2.4;
      float streak = 0.0;
      for (int q = 0; q < 2; q++) {
        float aa = a + float(q) * 6.2831853;
        float sw = aa * 1.27 + z * 0.35 + 0.5 / r;
        float s1 = vn(vec2(sw * 4.0, z * 1.5));
        float s2 = vn(vec2(sw * 11.0 + 7.0, z * 4.0));
        float st = pow(s1, 3.0) * 1.5 + pow(s2, 7.0) * 3.0;
        float wq = (a + 3.1415926) / 6.2831853;
        streak += st * (q == 0 ? wq : 1.0 - wq);
      }
      vec3 tc = mix(vec3(0.72, 0.32, 1.0), vec3(0.3, 0.88, 1.0), smoothstep(0.15, 0.8, r)) * streak;
      tc *= smoothstep(0.02, 0.3, r);
      tc += vec3(1.0, 0.97, 1.0) * exp(-r * r * 140.0) * 2.4 + vec3(0.6, 0.3, 1.0) * exp(-r * r * 30.0) * 0.5;
      tunCol = tc;
      col = mix(col, tc, uTunnel);
    }
    if (uReveal > 0.001 && uReveal < 0.999) {
      float rr = length((uv - 0.5) * asp);
      float edgeR = uReveal * 1.3;
      float inR = smoothstep(edgeR + 0.01, edgeR - 0.04, rr);
      float ring = exp(-abs(rr - edgeR) * 40.0);
      vec3 outside = mix(sceneCol, tunCol, 0.9);
      col = mix(outside, sceneCol, inR) + (vec3(0.62, 0.28, 1.0) * ring + vec3(0.7, 0.95, 1.0) * exp(-abs(rr - edgeR) * 180.0)) * (1.2 - uReveal);
    }

    col *= 1.0 + uWarp * 0.15;
    col = 1.0 - exp(-col * 1.25);
    col = mix(col, vec3(0.97, 0.98, 1.0), clamp(uFlash, 0.0, 1.0));
    float vig = smoothstep(1.2, 0.2, length(c * vec2(uAspect * 0.8, 1.0)));
    col *= mix(0.5, 1.0, vig);
    col += (h21(uv * 1000.0 + fract(uTime * 7.0) * 100.0) - 0.5) * 0.03;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const warpVert = /* glsl */ `
  uniform float uTime;
  uniform float uWarp;
  attribute vec3 aSeed;
  attribute float aEnd;
  varying float vA;
  const float L = 160.0;
  void main() {
    float z = -mod(aSeed.z * L + uTime * (60.0 + uWarp * 280.0), L) - 2.0;
    vec3 p = vec3(aSeed.xy, z + aEnd * (4.0 + 46.0 * uWarp));
    vA = uWarp * smoothstep(-L, -L * 0.45, z) * (1.0 - aEnd * 0.95) * 1.6;
    gl_Position = projectionMatrix * vec4(p, 1.0);
  }
`;
const warpFrag = /* glsl */ `
  varying float vA;
  void main() { gl_FragColor = vec4(mix(vec3(0.62, 0.4, 1.0), vec3(0.55, 0.92, 1.0), vA) * vA, 1.0); }
`;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(Math.max(t, 0), 1);
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

export interface Quality { mobile: boolean; maxDpr: number; scale: number }

export class Space {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(50, 1, 0.1, 4000);
  q: Quality;
  reduced: boolean;
  dpr: number;
  width = 0;
  height = 0;

  private rt: THREE.WebGLRenderTarget;
  private rtA: THREE.WebGLRenderTarget;
  private rtB: THREE.WebGLRenderTarget;
  private fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private brightMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private composite: THREE.ShaderMaterial;
  private nebula!: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private skyMat: THREE.ShaderMaterial;
  private warpMat: THREE.ShaderMaterial;

  worlds: WorldObj[] = [];
  private disks: GalaxyDisk[] = [];
  private css?: CSS3DRenderer;
  private cssScene = new THREE.Scene();
  private cards: CSS3DObject[] = [];
  private anchorCam = new THREE.PerspectiveCamera();
  private aP = new THREE.Vector3();
  private aL = new THREE.Vector3();
  private t1 = new THREE.Vector3();
  private t2 = new THREE.Vector3();
  private push = 0;
  private focusInit = false;
  entering = false;
  private intro = 0;
  private cssCam = new THREE.PerspectiveCamera(48, 1, 0.1, 5000);
  private cP = new THREE.Vector3();
  private cL = new THREE.Vector3();
  private fis?: FissureObj;
  private fisL = 30;
  private fisRatio = 0.67;
  private pullT = 0;
  private pullS = 0;
  system!: SystemObj;
  runes!: RunesObj;
  gates!: GatesObj;

  private camPath!: THREE.CatmullRomCurve3;
  private lookPath!: THREE.CatmullRomCurve3;
  private portrait = false;

  ripples = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -10, 0));
  private rippleIdx = 0;

  time = 0;
  warp = 0;
  tear = 0;
  tunnel = 0;
  flash = 0;
  private pulseFlash = 0;
  private tearAng = 0.5;
  private tearSeed = 0;
  private tearArmed = true;
  private tearC = new THREE.Vector2(0.5, 0.5);
  private tearLen = 3;
  private manual = 0;
  private manualHeld = false;
  private orbitY = 0;
  private orbitX = 0;
  private orbitTY = 0;
  private orbitTX = 0;
  private orbitHeld = false;
  private axisY = new THREE.Vector3(0, 1, 0);
  private axisR = new THREE.Vector3();
  onTear?: () => void;
    ready: Promise<void> = Promise.resolve();

  private mouse = new THREE.Vector2();
  private mouseS = new THREE.Vector2();
  private focusLook = new THREE.Vector3();
  private focusCam = new THREE.Vector3();
  private v4 = new THREE.Vector3();
  private pW = new THREE.Vector3();
  private lift = new THREE.Vector3(0, 0.18, 0);
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private nA = STATIONS.map((s) => new THREE.Color(s.nebA));
  private nB = STATIONS.map((s) => new THREE.Color(s.nebB));
  private frameTimes: number[] = [];
  private lastAdapt = 0;
  private maxDpr = 1;

  constructor(canvas: HTMLCanvasElement, q: Quality, reduced: boolean) {
    this.q = q;
    this.reduced = reduced;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.setClearColor(0x010104, 1);
    // pixel budget: big or high-density laptop screens start at a resolution the GPU can hold at 60 fps
    const budget = q.mobile ? 1.3e6 : 2.4e6;
    const area = Math.max(1, window.innerWidth * window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, q.maxDpr, Math.max(0.75, Math.sqrt(budget / area)));
    this.maxDpr = this.dpr;

    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const half = this.renderer.capabilities.isWebGL2 && !!gl.getExtension('EXT_color_buffer_float');
    const type = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const opts = { type, depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(4, 4, { ...opts, depthBuffer: true });
    this.rtA = new THREE.WebGLRenderTarget(4, 4, opts);
    this.rtB = new THREE.WebGLRenderTarget(4, 4, opts);

    this.brightMat = new THREE.ShaderMaterial({ vertexShader: fsVert, fragmentShader: brightFrag, uniforms: { tScene: { value: this.rt.texture }, uTexel: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false });
    this.blurMat = new THREE.ShaderMaterial({ vertexShader: fsVert, fragmentShader: blurFrag, uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false });
    this.composite = new THREE.ShaderMaterial({
      vertexShader: fsVert,
      fragmentShader: compositeFrag,
      uniforms: {
        tScene: { value: this.rt.texture }, tBloom: { value: this.rtA.texture },
        uTime: { value: 0 }, uAspect: { value: 1 }, uWarp: { value: 0 }, uFlash: { value: 0 },
        uRip: { value: this.ripples }, uBH: { value: new THREE.Vector3(0.5, 0.5, 0.0) }, uLens: { value: 0 },
        uTear: { value: 0 }, uTearAng: { value: 0 }, uTearSeed: { value: 0 }, uTunnel: { value: 0 },
        uTearC: { value: this.tearC }, uTearLen: { value: 3 },
        uBloom: { value: 0.9 }, uRays: { value: 0 }, uRayC: { value: new THREE.Vector2(0.5, 0.5) }, uReveal: { value: 0 },
      },
      depthTest: false, depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.composite);
    this.quad.frustumCulled = false;

    const wq: Q = { mobile: q.mobile, scale: q.scale, pr: this.dpr };

    this.buildNebula();
    const sk = sky(wq);
    this.skyMat = sk.mat;
    this.scene.add(sk.points);

    reseed(11);
    this.fis = fissure(q.mobile);
    this.add(0, this.fis);
    reseed(23);
    const isl = buildIslands(wq);
    reseed(29);
    const wh = buildWhale(wq);
    isl.group.add(wh.group);
    this.add(1, {
      group: isl.group,
      mats: [...isl.mats, ...wh.mats],
      update: (t, dt, c) => { isl.update?.(t, dt, c); wh.update?.(t, dt, c); },
    });
    reseed(37);
    this.runes = buildRunes(wq);
    this.add(2, this.runes);
    reseed(41);
    this.gates = buildGates(wq);
    this.add(3, this.gates);
    reseed(53);
    this.system = planetarySystem(wq);
    upgradePlanets(this.system.group, this.renderer);
    this.add(4, this.system);
    reseed(71);
    this.add(5, blackHole(wq, BH_R));

    this.worlds[2].group.rotation.set(0.12, 0, 0);
    this.worlds[4].group.rotation.set(0.12, 0, 0);
    this.worlds[5].group.rotation.set(0.18, 0, 0.1);

    this.warpMat = new THREE.ShaderMaterial({
      vertexShader: warpVert, fragmentShader: warpFrag,
      uniforms: { uTime: { value: 0 }, uWarp: { value: 0 } },
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    });
    const n = q.mobile ? 420 : 900;
    const seeds = new Float32Array(n * 6), ends = new Float32Array(n * 2);
    reseed(5);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = 3 + Math.pow(Math.random(), 0.7) * 34, z = Math.random();
      for (let e = 0; e < 2; e++) {
        const j = i * 2 + e;
        seeds[j * 3] = Math.cos(a) * r; seeds[j * 3 + 1] = Math.sin(a) * r * 0.75; seeds[j * 3 + 2] = z;
        ends[j] = e;
      }
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    wg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    wg.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));
    const lines = new THREE.LineSegments(wg, this.warpMat);
    lines.frustumCulled = false;
    this.camera.add(lines);
    this.scene.add(this.camera);

    this.resize(true);

    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    void aniso;
    this.precompile();
  }

    private precompile() {
    const shown = this.worlds.map((w) => w.group.visible);
    this.worlds.forEach((w) => { w.group.visible = true; });
    const r = this.renderer as THREE.WebGLRenderer & { compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<unknown> };
    let job: Promise<unknown>;
    try {
      job = r.compileAsync ? r.compileAsync(this.scene, this.camera) : Promise.resolve(r.compile(this.scene, this.camera));
    } catch {
      job = Promise.resolve();
    }
    this.worlds.forEach((w, i) => { w.group.visible = shown[i]; });
    const photos = Promise.race([Promise.all(this.disks.map((d) => d.ready)), new Promise((r) => setTimeout(r, 2600))]);
    this.ready = Promise.all([job.catch(() => undefined), photos]).then(() => undefined, () => undefined);
  }

  private add(i: number, w: WorldObj) {
    w.group.position.copy(STATIONS[i].pos);
    this.scene.add(w.group);
    this.worlds[i] = w;
  }

  private buildNebula() {
    const size = this.q.mobile ? 1024 : 2048;
    const target = new THREE.WebGLRenderTarget(size, size / 2, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, wrapS: THREE.RepeatWrapping });
    const genMat = new THREE.ShaderMaterial({ vertexShader: fsVert, fragmentShader: nebulaGenFrag });
    const sc = new THREE.Scene();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), genMat);
    m.frustumCulled = false;
    sc.add(m);
    this.renderer.setRenderTarget(target);
    this.renderer.render(sc, this.fsCam);
    this.renderer.setRenderTarget(null);
    genMat.dispose();
    const mat = new THREE.ShaderMaterial({
      vertexShader: nebulaVert, fragmentShader: nebulaFrag,
      uniforms: { tNebula: { value: target.texture }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uIntensity: { value: 0.7 } },
      side: THREE.BackSide, depthWrite: false, depthTest: false,
    });
    this.nebula = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), mat);
    this.nebula.renderOrder = -10;
    this.nebula.frustumCulled = false;
    this.scene.add(this.nebula);
  }

  private stationCam(i: number, out: THREE.Vector3) {
    const s = STATIONS[i];
    const k = this.portrait ? 1.5 : 1;
    return out.copy(s.cam).multiplyScalar(k).add(s.pos);
  }

  private buildPaths() {
    const cams: THREE.Vector3[] = [];
    const looks: THREE.Vector3[] = [];
    for (let i = 0; i < CHAPTERS; i++) {
      cams.push(this.stationCam(i, new THREE.Vector3()));
      looks.push(STATIONS[i].pos.clone());
    }
    cams.unshift(cams[0].clone().add(new THREE.Vector3(-30, 60, 260)));
    looks.unshift(looks[0].clone());
    this.camPath = new THREE.CatmullRomCurve3(cams, false, 'centripetal', 0.5);
    this.lookPath = new THREE.CatmullRomCurve3(looks, false, 'centripetal', 0.5);
  }

  resize(force = false) {
    const c = this.renderer.domElement;
    const w = c.clientWidth || window.innerWidth;
    const h = c.clientHeight || window.innerHeight;
    if (!force && w === this.width && Math.abs(h - this.height) < 160) return;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    const W = Math.round(w * this.dpr), H = Math.round(h * this.dpr);
    this.rt.setSize(W, H);
    const bw = Math.max(1, Math.round(W / 4)), bh = Math.max(1, Math.round(H / 4));
    this.rtA.setSize(bw, bh);
    this.rtB.setSize(bw, bh);
    (this.brightMat.uniforms.uTexel.value as THREE.Vector2).set(1 / W, 1 / H);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composite.uniforms.uAspect.value = w / h;
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (m && (m as THREE.ShaderMaterial).uniforms?.uPR) m.uniforms.uPR.value = this.dpr;
    });
    this.sizeCards();
    const portrait = w / h < 0.9;
    this.fisRatio = portrait ? 0.9 : 0.67;
    this.fisL = (portrait ? 90 : 60) * Math.tan(THREE.MathUtils.degToRad(24)) * (w / h) * this.fisRatio;
    this.fis?.setLength(this.fisL);
    if (portrait !== this.portrait || !this.camPath) {
      this.portrait = portrait;
      this.buildPaths();
    }
  }

  private setDpr(d: number) {
    if (Math.abs(d - this.dpr) < 0.01) return;
    this.dpr = d;
    this.resize(true);
  }

      attachPanels(host: HTMLElement, els: HTMLElement[]) {
    this.css = new CSS3DRenderer();
    const d = this.css.domElement;
    d.style.position = 'absolute';
    d.style.inset = '0';
    d.style.pointerEvents = 'none';
    host.appendChild(d);
    for (const el of els) {
      const o = new CSS3DObject(el);
      el.style.userSelect = '';
      o.visible = false;
      this.cssScene.add(o);
      this.cards.push(o);
    }
    this.sizeCards();
  }

  settle() { for (const d of this.disks) d.settle(); }

  private sizeCards() {
    if (!this.css) return;
    this.css.setSize(this.width, this.height);
    for (const o of this.cards) {
      o.element.style.width = `${this.width}px`;
      o.element.style.height = `${this.height}px`;
    }
  }

    private basePose(pc: number, introE: number, pos: THREE.Vector3, look: THREE.Vector3) {
    pc = Math.min(Math.max(pc, 0), CHAPTERS - 1);
    if (pc < 1) {
      this.stationCam(0, this.t1);
      this.t2.set(0, 0, -this.fisL * 0.4);
      if (pc < 0.5) {
        const g = pc / 0.5;
        pos.copy(this.t1).lerp(this.t2, g * g);
        look.copy(pos);
        look.z -= 60;
      } else {
        const g = (pc - 0.5) / 0.5;
        const lenA = this.stationCam(0, this.t1).distanceTo(this.t2);
        this.stationCam(1, this.t1);
        const m = Math.min(3, (2 * lenA) / Math.max(this.t1.distanceTo(this.t2), 1e-3));
        const he = 3 * g * g - 2 * g * g * g + m * (g - 2 * g * g + g * g * g);
        pos.copy(this.t2).lerp(this.t1, he);
        look.copy(this.t2);
        look.z -= 60;
        look.lerp(STATIONS[1].pos, smooth(g));
      }
    } else {
      const seg = Math.min(Math.floor(pc), CHAPTERS - 2);
      const f = pc - seg;
      const u = (1 + seg + smooth(clamp01(f)) - introE) / (this.camPath.points.length - 1);
      this.camPath.getPoint(clamp01(u), pos);
      this.lookPath.getPoint(clamp01(u), look);
    }
    const near4 = 1 - Math.min(Math.abs(pc - 4), 1);
    if (near4 > 0) {
      const nE = smooth(near4) * 0.96;
      pos.lerp(this.focusCam, nE);
      look.lerp(this.focusLook, nE);
    }
    pos.lerp(look, this.push * (1 - near4));
    const hand = (this.reduced ? 0.2 : 1) * Math.min(1.3, Math.max(0.25, pos.distanceTo(look) / 60));
    pos.x += Math.sin(this.time * 0.11) * 1.2 * hand;
    pos.y += Math.cos(this.time * 0.09) * 0.8 * hand;
  }

  private placeCards(pc: number, cam: THREE.PerspectiveCamera) {
    if (!this.css) return;
    const tanH = Math.tan(THREE.MathUtils.degToRad(24));
    const aspect = this.width / Math.max(this.height, 1);
    this.basePose(pc, Math.pow(this.intro, 2.4), this.cP, this.cL);
    this.cP.lerp(cam.position, 0.25);
    const near = Math.min(Math.max(Math.round(pc), 0), this.cards.length - 1);
    this.basePose(near, 0, this.aP, this.aL);
    const K = (this.height / 2) / (Math.max(3, this.aP.distanceTo(this.aL) * 0.5) * tanH);
    const cc = this.cssCam;
    cc.aspect = aspect;
    cc.position.copy(this.cP).multiplyScalar(K);
    this.cL.multiplyScalar(K);
    cc.lookAt(this.cL);
    if (cam.view) cc.setViewOffset(cam.view.fullWidth, cam.view.fullHeight, cam.view.offsetX, cam.view.offsetY, cam.view.width, cam.view.height);
    cc.updateProjectionMatrix();
    cc.updateMatrixWorld();
    for (let i = 0; i < this.cards.length; i++) {
      const o = this.cards[i];
      if (Math.abs(pc - i) > 0.95) { o.visible = false; continue; }
      this.basePose(i, 0, this.aP, this.aL);
      const D = Math.max(3, this.aP.distanceTo(this.aL) * 0.5);
      this.anchorCam.position.copy(this.aP);
      this.anchorCam.lookAt(this.aL);
      const fr = STATIONS[i].frame;
      const fx = this.portrait ? fr[2] : fr[0];
      const fy = this.portrait ? fr[3] : fr[1];
      this.t1.set(2 * fx * D * tanH * aspect, -2 * fy * D * tanH, -D).applyQuaternion(this.anchorCam.quaternion).add(this.aP);
      o.position.copy(this.t1).multiplyScalar(K);
      o.quaternion.copy(this.anchorCam.quaternion);
      o.scale.setScalar(((D * tanH) / (this.height / 2)) * K);
      this.t2.copy(o.position).applyMatrix4(cc.matrixWorldInverse);
      o.visible = this.t2.z < -0.5 * K;
    }
    this.css.render(this.cssScene, cc);
  }

  ripple(x: number, y: number, power = 1) {
    if (this.reduced) power *= 0.4;
    this.ripples[this.rippleIdx].set(x / this.width, 1 - y / this.height, this.time, power);
    this.rippleIdx = (this.rippleIdx + 1) % this.ripples.length;
  }

    tearAlong(ax: number, ay: number, bx: number, by: number) {
    if (this.reduced) return;
    const h = this.height || 1, w = this.width || 1;
    const dx = (bx - ax) / h, dy = -(by - ay) / h;
    const len = Math.hypot(dx, dy);
    if (len < 0.04) return;
    const tx = dx / len, ty = dy / len;
    const first = this.manual < 0.05 && !this.manualHeld;
    this.tearAng = Math.atan2(-tx, ty);
    this.tearC.set((ax + bx) / 2 / w, 1 - (ay + by) / 2 / h);
    this.tearLen = len * 0.62 + 0.1;
    this.manual = Math.min(1, 0.45 + len * 1.4);
    this.manualHeld = true;
    if (first) {
      this.tearSeed = Math.random() * 100;
      this.onTear?.();
    }
  }

    releaseTear() { this.manualHeld = false; }

    orbitBy(dx: number, dy: number) {
    const k = 3.2 / Math.max(this.height, 1);
    this.orbitTY = Math.max(-1.3, Math.min(1.3, this.orbitTY - dx * k));
    this.orbitTX = Math.max(-0.55, Math.min(0.55, this.orbitTX - dy * k));
    this.orbitHeld = true;
  }

  releaseOrbit() { this.orbitHeld = false; }

  pulse(amount = 1) {
    this.pulseFlash = Math.max(this.pulseFlash, 0.22 * amount);
  }

  setMouse(nx: number, ny: number) { this.mouse.set(nx, ny); }

  setSkillGroup(i: number) { this.runes.setGroup(i); }

  setGate(i: number) { this.gates.setActive(i); }

  setPlanet(i: number) { this.system.focus = i; }

    setPull(v: number) { this.pullT = Math.min(Math.max(v, 0), 1); }

  update(dt: number, progress: number, velocity: number, intro: number) {
    this.time += dt;
    const t = this.time;
    const cam = this.camera;
    const pc = Math.min(Math.max(progress, 0), CHAPTERS - 1);
    const introE = Math.pow(intro, 2.4);
    this.intro = intro;
    let tunnel = 0;
    let exitFlash = 0;
    const seg = Math.min(Math.floor(pc), CHAPTERS - 2);
    const f = pc - seg;
    if (pc < 1) {
      tunnel = smooth(clamp01((pc - 0.3) / 0.12)) * (1 - smooth(clamp01((pc - 0.52) / 0.2))) * (this.entering ? 1 : 0.55);
      exitFlash = this.entering ? (pc < 0.5 ? smooth(clamp01((pc - 0.478) / 0.022)) : Math.exp(-(pc - 0.5) / 0.07)) * 0.95 : 0;
    }

    const S4 = STATIONS[4].pos;
    this.system.planetPos(this.system.focus, this.pW).applyQuaternion(this.worlds[4].group.quaternion).add(S4);
    this.stationCam(4, this.t1);
    this.v4.copy(this.t1).sub(this.pW).normalize().multiplyScalar(0.6);
    this.v3.copy(S4).sub(this.pW).normalize().multiplyScalar(0.55);
    this.v4.add(this.v3).add(this.lift).normalize().multiplyScalar(PLANET_R[this.system.focus] * 6.5).add(this.pW);
    if (!this.focusInit) { this.focusCam.copy(this.v4); this.focusLook.copy(this.pW); this.focusInit = true; }
    this.focusCam.lerp(this.v4, 1 - Math.exp(-2.2 * dt));
    this.focusLook.lerp(this.pW, 1 - Math.exp(-2.6 * dt));

    this.push = (0.5 - 0.5 * Math.cos(t * 0.045)) * 0.12;
    this.basePose(pc, introE, this.v1, this.v2);
    const lookDist = this.v1.distanceTo(this.v2);

    this.mouseS.x = damp(this.mouseS.x, this.mouse.x, 2.5, dt);
    this.mouseS.y = damp(this.mouseS.y, this.mouse.y, 2.5, dt);
    const drift = this.reduced ? 0.2 : 1;
    const hand = drift * Math.min(1.3, Math.max(0.25, lookDist / 60));
    this.v1.x += this.mouseS.x * 2.6 * hand;
    this.v1.y -= this.mouseS.y * 1.8 * hand;
    if (!this.orbitHeld) {
      this.orbitTY = damp(this.orbitTY, 0, 0.55, dt);
      this.orbitTX = damp(this.orbitTX, 0, 0.55, dt);
    }
    this.orbitY = damp(this.orbitY, this.orbitTY, 6, dt);
    this.orbitX = damp(this.orbitX, this.orbitTX, 6, dt);
    if (Math.abs(this.orbitY) + Math.abs(this.orbitX) > 1e-4) {
      this.v4.copy(this.v1).sub(this.v2).applyAxisAngle(this.axisY, this.orbitY);
      this.axisR.crossVectors(this.v4, this.axisY).normalize();
      this.v4.applyAxisAngle(this.axisR, this.orbitX);
      this.v1.copy(this.v2).add(this.v4);
    }
    cam.position.copy(this.v1);
    cam.lookAt(this.v2);

    const speed = Math.abs(velocity);
    const target = Math.min(1, speed * 0.7);
    this.warp = damp(this.warp, target, target > this.warp ? 6 : 4, dt);
    const travelTear = 0;
    if (!this.manualHeld) this.manual = damp(this.manual, 0, 1.4, dt);
    if (travelTear > 0.15 && this.tearArmed && this.manual < 0.05) {
      this.tearArmed = false;
      this.tearC.set(0.5, 0.5);
      this.tearLen = 3;
      this.tearAng = (Math.random() - 0.5) * 1.1 + (Math.random() < 0.5 ? 0 : Math.PI / 2);
      this.tearSeed = Math.random() * 100;
      this.onTear?.();
    }
    if (speed < 0.05) this.tearArmed = true;
    const tearTarget = Math.max(travelTear, this.manual);
    this.tear = damp(this.tear, this.reduced ? 0 : tearTarget, tearTarget > this.tear ? 7 : 3, dt);
    this.tunnel = tunnel;

    const wv = this.reduced ? this.warp * 0.3 : this.warp;
    cam.fov = 48 + wv * 16 + tunnel * 30;

    const a = STATIONS[seg], b = STATIONS[seg + 1];
    const e = smooth(clamp01(f));
    const fx = this.portrait ? a.frame[2] + (b.frame[2] - a.frame[2]) * e : a.frame[0] + (b.frame[0] - a.frame[0]) * e;
    const fy = this.portrait ? a.frame[3] + (b.frame[3] - a.frame[3]) * e : a.frame[1] + (b.frame[1] - a.frame[1]) * e;
    cam.setViewOffset(this.width, this.height, fx * this.width, fy * this.height, this.width, this.height);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    const nm = this.nebula.material.uniforms;
    (nm.uA.value as THREE.Color).copy(this.nA[seg]).lerp(this.nA[seg + 1], e);
    (nm.uB.value as THREE.Color).copy(this.nB[seg]).lerp(this.nB[seg + 1], e);
    this.nebula.position.copy(cam.position);
    this.nebula.rotation.set(Math.sin(pc * 0.6) * 0.3, pc * 0.5 + t * 0.003, 0);

    this.skyMat.uniforms.uTime.value = t;
    (this.skyMat.uniforms.uCam.value as THREE.Vector3).copy(cam.position);

    if (this.fis) {
      const fs = this.fis.state;
      this.pullS = damp(this.pullS, this.pullT, this.pullT > this.pullS ? 8 : 3, dt);
      const breathe = 1 + 0.12 * Math.sin(t * 0.9) + 0.05 * Math.sin(t * 2.3);
      const opening = 1 + 16 * smooth(clamp01((pc - 0.04) / 0.42));
      const wake = 0.15 + 0.85 * (1 - Math.pow(2, -10 * (1 - intro)));
      fs.open = breathe * wake * (1 + this.pullS * 1.4) * opening * (this.portrait ? 1.5 : 1);
      fs.mouse.set(this.mouseS.x / this.fisRatio, 0);
      fs.near = this.q.mobile ? 0 : Math.exp(-this.mouseS.y * this.mouseS.y * 6);
      fs.enter = smooth(clamp01(pc / 0.5));
    }
    this.worlds[1].group.scale.setScalar(pc < 1.3 ? 0.25 + 0.75 * smooth(clamp01((pc - 0.42) / 0.5)) : 1);

    for (let i = 0; i < this.worlds.length; i++) {
      const w = this.worlds[i];
      let vis = (i <= pc ? pc - i < 1.15 : i - pc < 0.75) && cam.position.distanceTo(STATIONS[i].pos) < 430;
      if (i === 0) vis = pc < 0.6 && tunnel < 0.6;
      if (i === 5) vis = pc > 3.6;
      w.group.visible = vis;
      if (!vis) continue;
      for (const m of w.mats) m.uniforms.uTime.value = t;
      w.update?.(t, dt, cam);
    }

    for (const d of this.disks) d.update(dt);

    const bhVis = pc > 4.4;
    let lens = 0;
    if (bhVis) {
      const p = this.v3.copy(STATIONS[5].pos).project(cam);
      const dist = cam.position.distanceTo(STATIONS[5].pos);
      if (p.z < 1 && dist > BH_R * 1.2) {
        const rad = (BH_R / dist) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 0.5;
        (this.composite.uniforms.uBH.value as THREE.Vector3).set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, rad);
        lens = clamp01((pc - 4.4) * 2);
      }
    }

    this.pulseFlash = damp(this.pulseFlash, 0, 3, dt);
    this.flash = this.pulseFlash + exitFlash;

    this.warpMat.uniforms.uTime.value = t;
    this.warpMat.uniforms.uWarp.value = Math.min(wv + tunnel * 0.5, 1);

    const cu = this.composite.uniforms;
    cu.uTime.value = t;
    cu.uWarp.value = Math.min(wv, 1);
    cu.uFlash.value = this.flash;
    cu.uLens.value = lens * (1 - tunnel);
    cu.uTear.value = this.tear;
    cu.uTearAng.value = this.tearAng;
    cu.uTearSeed.value = this.tearSeed;
    cu.uTearLen.value = this.tearLen;
    cu.uTunnel.value = tunnel;
    cu.uReveal.value = pc < 1 ? smooth(clamp01((pc - 0.46) / 0.3)) : 0;
    cu.uRays.value = pc < 0.5 ? (1 - pc * 2) * (1 - introE) : 0;
    if (cu.uRays.value > 0) {
      const rp = this.v3.set(0, 0, 0).project(cam);
      (cu.uRayC.value as THREE.Vector2).set(rp.x * 0.5 + 0.5, rp.y * 0.5 + 0.5);
    }

    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.render(this.scene, cam);
    this.quad.material = this.brightMat;
    r.setRenderTarget(this.rtA);
    r.render(this.quad, this.fsCam);
    this.quad.material = this.blurMat;
    this.blurMat.uniforms.tSrc.value = this.rtA.texture;
    (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(1.6 / this.rtA.width, 0);
    r.setRenderTarget(this.rtB);
    r.render(this.quad, this.fsCam);
    this.blurMat.uniforms.tSrc.value = this.rtB.texture;
    (this.blurMat.uniforms.uDir.value as THREE.Vector2).set(0, 1.6 / this.rtA.height);
    r.setRenderTarget(this.rtA);
    r.render(this.quad, this.fsCam);
    this.quad.material = this.composite;
    r.setRenderTarget(null);
    r.render(this.quad, this.fsCam);

    this.placeCards(pc, cam);
    if (tunnel === 0) this.adapt(dt);
  }

  private adapt(dt: number) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 90) this.frameTimes.shift();
    if (this.time - this.lastAdapt < 1.5 || this.frameTimes.length < 45) return;
    const sorted = [...this.frameTimes].sort((x, y) => x - y);
    const p75 = sorted[Math.floor(sorted.length * 0.75)];
    const minDpr = this.q.mobile ? 0.55 : 0.7;
    if (p75 > 1 / 52 && this.dpr > minDpr) {
      this.setDpr(Math.max(minDpr, this.dpr * 0.85));
      this.lastAdapt = this.time;
      this.frameTimes.length = 0;
    } else if (p75 < 1 / 59 && this.dpr < this.maxDpr - 0.01 && this.time - this.lastAdapt > 6) {
      this.setDpr(Math.min(this.maxDpr, this.dpr + 0.1));
      this.lastAdapt = this.time;
      this.frameTimes.length = 0;
    }
  }
}
