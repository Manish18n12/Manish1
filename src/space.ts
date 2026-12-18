import * as THREE from 'three';
import {
  Q, WorldObj, spiralGalaxy, nebula, cluster, ClusterObj, binary, planetarySystem, SystemObj, pulsar, PulsarObj,
  blackHole, sky, reseed, NOISE,
} from './worlds';

/* ================================================================== */
/*  Stations: where each chapter happens                               */
/* ================================================================== */

interface Station {
  pos: THREE.Vector3;
  cam: THREE.Vector3; // camera offset from pos
  frame: [number, number, number, number]; // subject offset: landscape x,y / portrait x,y
  nebA: string;
  nebB: string;
}

const S = (p: [number, number, number], c: [number, number, number], frame: [number, number, number, number], nebA: string, nebB: string): Station => ({
  pos: new THREE.Vector3(...p), cam: new THREE.Vector3(...c), frame, nebA, nebB,
});

const STATIONS: Station[] = [
  S([0, 0, 0], [0, 26, 112], [0, 0.02, 0, 0.1], '#1b1440', '#0a2040'),            // home galaxy
  S([60, -12, -150], [0, 0, 52], [-0.2, 0, 0, 0.2], '#0c3340', '#3a0f2c'),         // nebula
  S([-50, 18, -300], [0, 2, 34], [-0.2, 0, 0, 0.2], '#2a1c08', '#160a24'),         // cluster
  S([44, 6, -450], [0, 7, 30], [-0.22, 0, 0, 0.22], '#2a1006', '#0a1430'),         // binary
  S([-40, -10, -600], [0, 30, 56], [-0.22, -0.02, 0, 0.24], '#0a1a30', '#1a1020'), // planets
  S([40, 12, -750], [0, 3, 40], [-0.2, 0, 0, 0.2], '#2a0a10', '#0a1440'),          // pulsar
  S([0, 0, -900], [0, 6, 76], [0, 0.26, 0, 0.26], '#1a0804', '#06060f'),         // black hole
  S([0, 0, -3000], [0, 18, 78], [0, 0.12, 0, 0.2], '#0a1a3a', '#20103a'),          // the other side
];
export const CHAPTERS = STATIONS.length;
const BH_R = 6;

/* ================================================================== */
/*  Shaders                                                            */
/* ================================================================== */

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
    // the band of our own galaxy across the sky, with dark rifts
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
  uniform vec3 uBH;      // black hole centre (uv) and apparent radius (uv height units)
  uniform float uLens;
  uniform float uTear;
  uniform float uTearAng;
  uniform float uTearSeed;
  uniform float uTunnel;
  uniform float uBloom;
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

    /* --- gravitational lensing around the black hole --- */
    if (uLens > 0.001) {
      vec2 v = (uv - uBH.xy) * asp;
      float d = length(v) + 1e-5;
      float E = uBH.z * 2.4;
      float defl = E * E / d * smoothstep(E * 14.0, E * 3.0, d) * uLens;
      vec2 src = uBH.xy + (v / d) * (d - defl) / asp;
      suv = src;
      shadow = smoothstep(uBH.z * 1.05, uBH.z * 0.95, d) * uLens;
    }

    /* --- the tear: space ripping open along a line while you travel --- */
    float seam = 0.0;
    vec2 n = vec2(cos(uTearAng), sin(uTearAng));
    vec2 tdir = vec2(-n.y, n.x);
    if (uTear > 0.01) {
      vec2 p = (uv - 0.5) * asp;
      float along = dot(p, tdir);
      float jag = (vn(vec2(along * 9.0 + uTearSeed, uTime * 2.0)) - 0.5) * 0.05
                + (vn(vec2(along * 31.0 - uTearSeed, uTime * 5.0)) - 0.5) * 0.018;
      float s = dot(p, n) + jag * uTear;
      float w = 0.045 * uTear * (0.6 + 0.4 * vn(vec2(along * 3.0 + uTearSeed * 2.0, 1.0)));
      float side = sign(s);
      float outside = max(abs(s) - w, 0.0);
      suv -= (n / asp) * side * w * exp(-outside * 5.0);
      seam = smoothstep(w, w * 0.2, abs(s)) * uTear;
      seam += exp(-outside * 90.0) * uTear * 0.6;
    }

    /* --- button ripples --- */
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
        float k = 1.0 - float(i) * 0.02 * uWarp;
        acc += texture2D(tScene, 0.5 + (suv - 0.5) * k).rgb;
      }
      col = mix(col, (col + acc) / 5.0, clamp(uWarp, 0.0, 0.8));
    }

    col += texture2D(tBloom, suv).rgb * uBloom;
    col *= 1.0 - shadow;

    // light pouring through the seam
    float stream = vn(vec2(dot((uv - 0.5) * asp, tdir) * 14.0 - uTime * 6.0, uTearSeed));
    col += seam * mix(vec3(0.45, 0.6, 1.0), vec3(1.0, 0.95, 0.9), stream) * (0.8 + stream);
    col += light * vec3(0.8, 0.88, 1.0);

    /* --- wormhole --- */
    if (uTunnel > 0.001) {
      vec2 v = (uv - 0.5) * asp;
      float r = length(v) + 1e-3;
      float a = atan(v.y, v.x);
      float z = 0.32 / r + uTime * 2.4;
      float sw = a * 1.27 + z * 0.35;
      float s1 = vn(vec2(sw * 4.0, z * 1.5));
      float s2 = vn(vec2(sw * 11.0 + 7.0, z * 4.0));
      float streak = pow(s1, 3.0) * 1.5 + pow(s2, 7.0) * 3.0;
      vec3 tc = mix(vec3(1.0, 0.5, 0.2), vec3(0.5, 0.68, 1.0), smoothstep(0.15, 0.8, r)) * streak;
      tc *= smoothstep(0.02, 0.3, r);
      tc += vec3(1.0, 0.92, 0.85) * exp(-r * r * 60.0) * 0.8;
      col = mix(col, tc, uTunnel);
    }

    col *= 1.0 + uWarp * 0.15;
    col += uFlash * vec3(0.9, 0.93, 1.0);

    col = 1.0 - exp(-col * 1.25);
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
    vec3 p = vec3(aSeed.xy, z + aEnd * 30.0 * uWarp);
    vA = uWarp * smoothstep(-L, -L * 0.5, z) * (1.0 - aEnd * 0.9);
    gl_Position = projectionMatrix * vec4(p, 1.0);
  }
`;
const warpFrag = /* glsl */ `
  varying float vA;
  void main() { gl_FragColor = vec4(vec3(0.75, 0.83, 1.0) * vA, 1.0); }
`;

/* ================================================================== */
/*  Engine                                                             */
/* ================================================================== */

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
  cluster!: ClusterObj;
  system!: SystemObj;
  pulsar!: PulsarObj;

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
  onTear?: () => void;

  private mouse = new THREE.Vector2();
  private mouseS = new THREE.Vector2();
  private focusLook = new THREE.Vector3();
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private nA = STATIONS.map((s) => new THREE.Color(s.nebA));
  private nB = STATIONS.map((s) => new THREE.Color(s.nebB));
  private frameTimes: number[] = [];
  private lastAdapt = 0;

  constructor(canvas: HTMLCanvasElement, q: Quality, reduced: boolean) {
    this.q = q;
    this.reduced = reduced;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.setClearColor(0x010104, 1);
    this.dpr = Math.min(window.devicePixelRatio || 1, q.maxDpr);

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
        uBloom: { value: 0.9 },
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
    this.add(0, spiralGalaxy(wq, { R: 34, arms: 2, twist: 2.4, bar: 1, bulge: '#ffe2b0', old: '#ffd9a8', young: '#9cc3ff', hii: '#ff6fa3', dust: '#1a0e08', spin: 0.04, count: 26000 }));
    reseed(23);
    this.add(1, nebula(wq));
    reseed(37);
    this.cluster = cluster(wq, 15);
    this.add(2, this.cluster);
    reseed(41);
    this.add(3, binary(wq));
    reseed(53);
    this.system = planetarySystem(wq);
    this.add(4, this.system);
    reseed(67);
    this.pulsar = pulsar(wq);
    this.add(5, this.pulsar);
    reseed(71);
    this.add(6, blackHole(wq, BH_R));
    reseed(89);
    this.add(7, spiralGalaxy(wq, { R: 40, arms: 4, twist: 2.9, bulge: '#fff3dc', old: '#ffe6c4', young: '#8fb8ff', hii: '#ff7fb0', dust: '#120a06', spin: 0.05, count: 28000 }));

    // tilts
    this.worlds[0].group.rotation.set(0.95, 0.4, 0.22);
    this.worlds[2].group.rotation.set(0, 0, 0);
    this.worlds[3].group.rotation.set(0.32, 0, 0.08);
    this.worlds[4].group.rotation.set(0.12, 0, 0);
    this.worlds[6].group.rotation.set(0.18, 0, 0.1);
    this.worlds[7].group.rotation.set(0.6, 0.2, -0.3);

    this.warpMat = new THREE.ShaderMaterial({
      vertexShader: warpVert, fragmentShader: warpFrag,
      uniforms: { uTime: { value: 0 }, uWarp: { value: 0 } },
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    });
    const n = q.mobile ? 200 : 380;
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
    for (let i = 0; i <= 6; i++) {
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
    const portrait = w / h < 0.9;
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

  /** x, y in CSS pixels; only buttons call this */
  ripple(x: number, y: number, power = 1) {
    if (this.reduced) power *= 0.4;
    this.ripples[this.rippleIdx].set(x / this.width, 1 - y / this.height, this.time, power);
    this.rippleIdx = (this.rippleIdx + 1) % this.ripples.length;
  }

  pulse(amount = 1) {
    this.pulseFlash = Math.max(this.pulseFlash, 0.22 * amount);
  }

  setMouse(nx: number, ny: number) { this.mouse.set(nx, ny); }

  setConstellation(i: number, count: number) { this.cluster.setConstellation(i, count); }

  setPlanet(i: number) { this.system.focus = i; }

  update(dt: number, progress: number, velocity: number, intro: number) {
    this.time += dt;
    const t = this.time;
    const cam = this.camera;
    const pc = Math.min(Math.max(progress, 0), CHAPTERS - 1);
    const introE = Math.pow(intro, 2.4);
    let tunnel = 0;
    let exitFlash = 0;
    let seg: number, f: number;

    if (pc <= 6) {
      seg = Math.min(Math.floor(pc), 5);
      f = pc - seg;
      const u = (1 + seg + smooth(clamp01(f)) - introE) / (this.camPath.points.length - 1);
      this.camPath.getPoint(clamp01(u), this.v1);
      this.lookPath.getPoint(clamp01(u), this.v2);
      if (seg === 5 && f >= 1) seg = 6, f = 0;
    } else {
      // the wormhole: dive into the hole, come out beside another galaxy
      seg = 6;
      f = pc - 6;
      const bh = STATIONS[6].pos;
      if (f < 0.5) {
        const g = f / 0.5;
        const e = g * g;
        this.stationCam(6, this.v3);
        this.v1.copy(this.v3).lerp(this.v2.copy(bh).add(this.v3.clone().sub(bh).normalize().multiplyScalar(BH_R * 0.6)), e);
        this.v2.copy(bh);
      } else {
        const g = (f - 0.5) / 0.5;
        const e = 1 - Math.pow(1 - g, 3);
        this.stationCam(7, this.v3);
        const far = this.v2.copy(STATIONS[7].cam).multiplyScalar(5).add(STATIONS[7].pos);
        this.v1.copy(far).lerp(this.v3, e);
        this.v2.copy(STATIONS[7].pos);
      }
      tunnel = smooth(clamp01((f - 0.16) / 0.24)) * (1 - smooth(clamp01((f - 0.58) / 0.22)));
      exitFlash = Math.exp(-Math.pow((f - 0.6) / 0.07, 2)) * 0.9;
    }

    // planets chapter: drift the look toward the selected planet
    const near4 = 1 - Math.min(Math.abs(pc - 4), 1);
    if (near4 > 0) {
      this.system.planetPos(this.system.focus, this.v3).applyQuaternion(this.worlds[4].group.quaternion);
      this.focusLook.lerp(this.v3.multiplyScalar(0.45), 1 - Math.exp(-2.5 * dt));
      this.v2.addScaledVector(this.focusLook, near4);
    }

    // breathing camera + pointer parallax
    this.mouseS.x = damp(this.mouseS.x, this.mouse.x, 2.5, dt);
    this.mouseS.y = damp(this.mouseS.y, this.mouse.y, 2.5, dt);
    const drift = this.reduced ? 0.2 : 1;
    this.v1.x += (Math.sin(t * 0.11) * 1.2 + this.mouseS.x * 2.6) * drift;
    this.v1.y += (Math.cos(t * 0.09) * 0.8 - this.mouseS.y * 1.8) * drift;
    cam.position.copy(this.v1);
    cam.lookAt(this.v2);
    cam.rotateZ(Math.sin(t * 0.07) * 0.012 + this.tear * 0.03 * Math.sign(velocity));

    // travel energy
    const speed = Math.abs(velocity);
    const target = Math.min(1, speed * 0.7 + introE * 0.9);
    this.warp = damp(this.warp, target, target > this.warp ? 6 : 2.4, dt);
    const tearTarget = clamp01((speed - 0.25) * 1.1) * (1 - tunnel);
    if (tearTarget > 0.15 && this.tearArmed) {
      this.tearArmed = false;
      this.tearAng = (Math.random() - 0.5) * 1.1 + (Math.random() < 0.5 ? 0 : Math.PI / 2);
      this.tearSeed = Math.random() * 100;
      this.onTear?.();
    }
    if (speed < 0.05) this.tearArmed = true;
    this.tear = damp(this.tear, this.reduced ? 0 : tearTarget, tearTarget > this.tear ? 7 : 3, dt);
    this.tunnel = tunnel;

    const wv = this.reduced ? this.warp * 0.3 : this.warp;
    cam.fov = 48 + wv * 16 + tunnel * 30;

    // subject framing
    const a = STATIONS[Math.min(seg, 7)], b = STATIONS[Math.min(seg + 1, 7)];
    const e = smooth(clamp01(f));
    const fx = this.portrait ? a.frame[2] + (b.frame[2] - a.frame[2]) * e : a.frame[0] + (b.frame[0] - a.frame[0]) * e;
    const fy = this.portrait ? a.frame[3] + (b.frame[3] - a.frame[3]) * e : a.frame[1] + (b.frame[1] - a.frame[1]) * e;
    cam.setViewOffset(this.width, this.height, fx * this.width, fy * this.height, this.width, this.height);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    // background sky follows the chapter's colour
    const nm = this.nebula.material.uniforms;
    (nm.uA.value as THREE.Color).copy(this.nA[Math.min(seg, 7)]).lerp(this.nA[Math.min(seg + 1, 7)], e);
    (nm.uB.value as THREE.Color).copy(this.nB[Math.min(seg, 7)]).lerp(this.nB[Math.min(seg + 1, 7)], e);
    this.nebula.position.copy(cam.position);
    this.nebula.rotation.set(Math.sin(pc * 0.6) * 0.3, pc * 0.5 + t * 0.003, 0);

    this.skyMat.uniforms.uTime.value = t;
    (this.skyMat.uniforms.uCam.value as THREE.Vector3).copy(cam.position);

    // only the nearby worlds are drawn and animated
    for (let i = 0; i < this.worlds.length; i++) {
      const w = this.worlds[i];
      let vis = Math.abs(i - pc) < 1.55;
      if (i === 7) vis = pc > 6.45;
      if (i === 6) vis = pc > 5.45 && pc < 6.6;
      w.group.visible = vis;
      if (!vis) continue;
      for (const m of w.mats) m.uniforms.uTime.value = t;
      w.update?.(t, dt, cam);
    }

    // pulsar beams sweep past the lens like a lighthouse
    const near5 = 1 - Math.min(Math.abs(pc - 5), 1);
    const beam = near5 > 0 ? Math.pow(this.pulsar.beamFacing, 60) * 0.35 * near5 : 0;

    // black hole on screen → lensing
    const bhVis = pc > 5.5 && pc < 6.55;
    let lens = 0;
    if (bhVis) {
      const p = this.v3.copy(STATIONS[6].pos).project(cam);
      const dist = cam.position.distanceTo(STATIONS[6].pos);
      if (p.z < 1 && dist > BH_R * 1.2) {
        const rad = (BH_R / dist) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 0.5;
        (this.composite.uniforms.uBH.value as THREE.Vector3).set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, rad);
        lens = clamp01((6.55 - pc) * 4) * clamp01((pc - 5.5) * 2);
      }
    }

    this.pulseFlash = damp(this.pulseFlash, 0, 3, dt);
    this.flash = this.pulseFlash + beam + exitFlash;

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
    cu.uTunnel.value = tunnel;

    // render: scene → bloom (quarter res) → composite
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

    this.adapt(dt);
  }

  private adapt(dt: number) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length > 90) this.frameTimes.shift();
    if (this.time - this.lastAdapt < 2 || this.frameTimes.length < 60) return;
    const avg = this.frameTimes.reduce((s, v) => s + v, 0) / this.frameTimes.length;
    if (avg > 1 / 48 && this.dpr > 0.75) {
      this.setDpr(Math.max(0.75, this.dpr - 0.25));
      this.lastAdapt = this.time;
      this.frameTimes.length = 0;
    }
  }
}
