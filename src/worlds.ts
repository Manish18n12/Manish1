import * as THREE from 'three';

/* ================================================================== */
/*  Shared helpers                                                     */
/* ================================================================== */

let seed = 7;
export const reseed = (s: number) => {
  seed = (Math.abs(Math.floor(s * 2654435761)) % 2147483646) + 1;
  for (let i = 0; i < 4; i++) rnd();
};
export const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
export const gauss = () => {
  let u = 0, v = 0;
  while (u === 0) u = rnd();
  while (v === 0) v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

export interface Q { mobile: boolean; scale: number; pr: number }

export interface WorldObj {
  group: THREE.Group;
  update?: (t: number, dt: number, cam: THREE.Camera) => void;
  mats: THREE.ShaderMaterial[];
}

export const NOISE = /* glsl */ `
  vec3 hash3(vec3 p) {
    p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
    return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
  }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(dot(hash3(i), f), dot(hash3(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x),
                   mix(dot(hash3(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(hash3(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
               mix(mix(dot(hash3(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(hash3(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x),
                   mix(dot(hash3(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(hash3(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z);
  }
  float fbm(vec3 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.02; a *= 0.5; }
    return s;
  }
`;

/* ---------- stars: points with gaussian cores and diffraction spikes ---------- */

const starVert = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uPR;
  uniform float uSpin;
  uniform float uRadius;
  uniform float uFade;
  attribute float aScale;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpike;
  void main() {
    vec3 p = position;
    float r = length(p.xz);
    float ang = uTime * uSpin / (0.25 + r / uRadius);
    float s = sin(ang), c = cos(ang);
    p.xz = mat2(c, -s, s, c) * p.xz;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = -mv.z;
    vSpike = step(2.4, aScale);
    float size = uSize * aScale * uPR * (60.0 / max(dist, 0.1));
    gl_PointSize = clamp(size * (1.0 + vSpike * 2.5), 0.0, (vSpike > 0.5 ? 44.0 : 10.0) * uPR);
    vColor = aColor;
    float tw = 0.85 + 0.15 * sin(uTime * 1.3 + aScale * 91.0);
    vAlpha = tw * uFade * smoothstep(0.6, 4.0, dist);
  }
`;

const starFrag = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpike;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    if (d > 1.0) discard;
    float a;
    if (vSpike > 0.5) {
      float sx = exp(-abs(q.y) * 120.0) * (1.0 - abs(q.x) * 2.0);
      float sy = exp(-abs(q.x) * 120.0) * (1.0 - abs(q.y) * 2.0);
      a = exp(-d * d * 60.0) * 2.0 + max(sx, sy) * 0.9 + exp(-d * 9.0) * 0.25;
    } else {
      a = exp(-d * d * 7.0);
    }
    gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
  }
`;

export function starMat(q: Q, size = 1, spin = 0, radius = 1) {
  return new THREE.ShaderMaterial({
    vertexShader: starVert,
    fragmentShader: starFrag,
    uniforms: {
      uTime: { value: 0 }, uSize: { value: size * (q.mobile ? 1.4 : 1) }, uPR: { value: q.pr },
      uSpin: { value: spin }, uRadius: { value: radius }, uFade: { value: 1 },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

/* ---------- dust: dark particles that block light (normal blending) ---------- */

const dustFrag = /* glsl */ `
  uniform vec3 uDust;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSpike;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    if (d > 1.0) discard;
    float a = (1.0 - d * d) * 0.22 * vAlpha;
    gl_FragColor = vec4(uDust * vColor, a);
  }
`;

function dustMat(q: Q, color: string, size: number, spin: number, radius: number) {
  const m = new THREE.ShaderMaterial({
    vertexShader: starVert,
    fragmentShader: dustFrag,
    uniforms: {
      uTime: { value: 0 }, uSize: { value: size }, uPR: { value: q.pr },
      uSpin: { value: spin }, uRadius: { value: radius }, uFade: { value: 1 },
      uDust: { value: new THREE.Color(color) },
    },
    transparent: true, depthWrite: false, blending: THREE.NormalBlending,
  });
  return m;
}

/* ---------- soft billboard glow ---------- */

const glowVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec2 scale = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
    mv.xy += position.xy * scale;
    gl_Position = projectionMatrix * mv;
  }
`;
const glowFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uRing;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float g;
    if (uRing > 0.0) {
      g = exp(-pow((d - uRing) * 60.0, 2.0)) * 1.4 + exp(-pow(max(d - uRing, 0.0) * 6.0, 2.0)) * step(uRing, d) * 0.35;
    } else {
      g = exp(-d * d * 6.0) * 0.8 + exp(-d * 10.0) * 0.5;
    }
    g *= smoothstep(1.0, 0.7, d);
    gl_FragColor = vec4(uColor * g * uIntensity, 1.0);
  }
`;
export function glow(color: string, size: number, intensity = 1, ring = 0) {
  const m = new THREE.ShaderMaterial({
    vertexShader: glowVert, fragmentShader: glowFrag,
    uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: intensity }, uRing: { value: ring } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
  mesh.scale.set(size, size, 1);
  return mesh;
}

/* ---------- star surfaces (granulation + limb darkening) ---------- */

const surfVert = /* glsl */ `
  varying vec3 vN;
  varying vec3 vP;
  varying vec3 vV;
  void main() {
    vP = position;
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const sunFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uHeat;
  varying vec3 vN;
  varying vec3 vP;
  varying vec3 vV;
  ${NOISE}
  void main() {
    float mu = max(dot(normalize(vN), vV), 0.0);
    vec3 p = normalize(vP) * 3.0;
    float g = fbm(p * 2.0 + vec3(0.0, uTime * 0.05, 0.0));
    float spots = smoothstep(0.35, 0.55, fbm(p * 0.7 + 11.0));
    vec3 col = uColor * (0.75 + g * 0.6) * (1.0 - spots * 0.35);
    col *= pow(mu, 0.45) * 1.25 + 0.15;
    col += vec3(1.0) * pow(mu, 3.0) * 0.25 * uHeat;
    gl_FragColor = vec4(col * uHeat, 1.0);
  }
`;
function sun(color: string, radius: number, heat = 1.6) {
  const m = new THREE.ShaderMaterial({
    vertexShader: surfVert, fragmentShader: sunFrag,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uHeat: { value: heat } },
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), m);
}

/* ---------- planets ---------- */

const planetVert = /* glsl */ `
  varying vec3 vN;
  varying vec3 vP;
  varying vec3 vW;
  void main() {
    vP = position;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const planetFrag = /* glsl */ `
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uC;
  uniform vec3 uAtm;
  uniform float uKind;
  uniform float uSeed;
  uniform float uTime;
  uniform vec3 uSun;
  uniform float uHi;
  varying vec3 vN;
  varying vec3 vP;
  varying vec3 vW;
  ${NOISE}
  void main() {
    vec3 n = normalize(vN);
    vec3 p = normalize(vP);
    vec3 col;
    float lat = p.y;
    if (uKind < 0.5) {
      // ocean world with continents, clouds, ice caps
      float h = fbm(p * 2.2 + uSeed);
      float land = smoothstep(0.02, 0.08, h);
      col = mix(uA, uB, land);
      col = mix(col, vec3(0.92), smoothstep(0.78, 0.9, abs(lat) + h * 0.2));
      float cl = smoothstep(0.1, 0.45, fbm(p * 3.5 + vec3(uTime * 0.01, 0.0, 0.0) + uSeed * 2.0));
      col = mix(col, vec3(1.0), cl * 0.75);
    } else if (uKind < 1.5) {
      // banded gas giant
      float w = fbm(p * vec3(1.0, 6.0, 1.0) * 1.5 + uSeed) * 2.0;
      float b = sin(lat * 18.0 + w * 2.5) * 0.5 + 0.5;
      col = mix(uA, uB, b);
      col = mix(col, uC, smoothstep(0.55, 0.8, sin(lat * 7.0 + w) * 0.5 + 0.5) * 0.5);
    } else {
      // rocky / icy / molten
      float h = fbm(p * 3.0 + uSeed);
      float cr = smoothstep(0.25, 0.32, fbm(p * 7.0 + uSeed * 3.0));
      col = mix(uA, uB, smoothstep(-0.2, 0.3, h));
      col = mix(col, uC, cr * 0.4);
    }
    vec3 L = normalize(uSun - vW);
    vec3 V = normalize(cameraPosition - vW);
    float diff = max(dot(n, L), 0.0);
    float term = smoothstep(-0.15, 0.25, dot(n, L));
    vec3 lit = col * (diff * 1.25 + 0.025);
    float rim = pow(1.0 - max(dot(n, V), 0.0), 3.0);
    lit += uAtm * rim * (0.15 + term * 1.1);
    lit += uAtm * uHi * rim * 0.8;
    gl_FragColor = vec4(lit, 1.0);
  }
`;
function planet(kind: number, a: string, b: string, c: string, atm: string, radius: number, s: number) {
  const m = new THREE.ShaderMaterial({
    vertexShader: planetVert, fragmentShader: planetFrag,
    uniforms: {
      uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uC: { value: new THREE.Color(c) },
      uAtm: { value: new THREE.Color(atm) }, uKind: { value: kind }, uSeed: { value: s }, uTime: { value: 0 },
      uSun: { value: new THREE.Vector3() }, uHi: { value: 0 },
    },
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), m);
}

/* ---------- gas clouds (textured billboards) ---------- */

let puffTex: THREE.Texture | null = null;
function puffTexture() {
  if (puffTex) return puffTex;
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  // cheap value noise
  const g = 16;
  const grid: number[] = [];
  for (let i = 0; i < (g + 1) * (g + 1); i++) grid.push(rnd());
  const vn = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const at = (a: number, b: number) => grid[((b % g) * (g + 1)) + (a % g)];
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x / S - 0.5) * 2, dy = (y / S - 0.5) * 2;
      const r = Math.sqrt(dx * dx + dy * dy);
      let n = 0, amp = 0.5, f = 3;
      for (let o = 0; o < 4; o++) { n += vn((x / S) * f, (y / S) * f) * amp; f *= 2; amp *= 0.5; }
      const fall = Math.max(0, 1 - r);
      const v = Math.pow(fall, 1.6) * (0.35 + n * 1.1);
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.max(0, Math.min(255, v * 255));
    }
  }
  ctx.putImageData(img, 0, 0);
  puffTex = new THREE.CanvasTexture(cv);
  return puffTex;
}

const cloudVert = /* glsl */ `
  uniform float uPR;
  uniform float uTime;
  uniform float uMax;
  attribute float aSize;
  attribute float aRot;
  attribute vec3 aColor;
  attribute float aAlpha;
  varying vec3 vColor;
  varying float vA;
  varying float vRot;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = -mv.z;
    gl_PointSize = min(aSize * uPR * (300.0 / max(dist, 0.1)), uMax * uPR);
    vColor = aColor;
    vA = aAlpha * smoothstep(1.0, 10.0, dist);
    vRot = aRot + uTime * 0.01 * (fract(aRot * 7.0) - 0.5);
  }
`;
const cloudFrag = /* glsl */ `
  uniform sampler2D uTex;
  uniform float uDark;
  varying vec3 vColor;
  varying float vA;
  varying float vRot;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float s = sin(vRot), c = cos(vRot);
    q = mat2(c, -s, s, c) * q;
    float a = texture2D(uTex, q + 0.5).a * vA;
    if (uDark > 0.5) gl_FragColor = vec4(vColor, a);
    else gl_FragColor = vec4(vColor * a, 1.0);
  }
`;
function cloudMat(q: Q, dark: boolean) {
  return new THREE.ShaderMaterial({
    vertexShader: cloudVert, fragmentShader: cloudFrag,
    uniforms: {
      uPR: { value: q.pr }, uTime: { value: 0 }, uTex: { value: puffTexture() }, uDark: { value: dark ? 1 : 0 },
      uMax: { value: q.mobile ? 260 : 420 },
    },
    transparent: true, depthWrite: false,
    blending: dark ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
}

function pointsGeo(n: number) {
  return {
    pos: new Float32Array(n * 3),
    col: new Float32Array(n * 3),
    scl: new Float32Array(n),
  };
}
function toGeo(b: { pos: Float32Array; col: Float32Array; scl: Float32Array }, radius: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(b.col, 3));
  g.setAttribute('aScale', new THREE.BufferAttribute(b.scl, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius);
  return g;
}

const C = (h: string) => new THREE.Color(h);
const tmpC = new THREE.Color();

/* ================================================================== */
/*  Spiral galaxy: bulge, logarithmic arms, young blue stars,          */
/*  pink HII knots and dust lanes on the inner edge of each arm         */
/* ================================================================== */

export interface GalaxyOpts {
  R: number; arms: number; twist: number; bar?: number;
  bulge: string; old: string; young: string; hii: string; dust: string;
  spin: number; count: number;
}

export function spiralGalaxy(q: Q, o: GalaxyOpts): WorldObj {
  const n = Math.round(o.count * q.scale);
  const b = pointsGeo(n);
  const R = o.R;
  const bar = o.bar ?? 0;
  const cB = C(o.bulge), cO = C(o.old), cY = C(o.young), cH = C(o.hii);
  let i = 0;
  const put = (x: number, y: number, z: number, col: THREE.Color, br: number, sc: number) => {
    if (i >= n) return;
    b.pos[i * 3] = x; b.pos[i * 3 + 1] = y; b.pos[i * 3 + 2] = z;
    b.col[i * 3] = col.r * br; b.col[i * 3 + 1] = col.g * br; b.col[i * 3 + 2] = col.b * br;
    b.scl[i] = sc;
    i++;
  };
  const armAngle = (r: number, arm: number) => (arm / o.arms) * Math.PI * 2 + o.twist * Math.log(1 + r / (0.12 * R));

  while (i < n) {
    const k = rnd();
    if (k < 0.16) {
      // bulge: old, warm, dense
      const r = Math.abs(gauss()) * R * 0.09;
      const th = rnd() * Math.PI * 2, ph = Math.acos(2 * rnd() - 1);
      tmpC.copy(cB).lerp(cO, rnd() * 0.4);
      put(r * Math.sin(ph) * Math.cos(th) * (1 + bar), r * Math.cos(ph) * 0.55, r * Math.sin(ph) * Math.sin(th), tmpC, 0.9 + rnd() * 0.5, 0.5 + rnd() * 0.7);
    } else if (bar > 0 && k < 0.24) {
      const x = (rnd() * 2 - 1) * R * 0.3 * bar;
      tmpC.copy(cB).lerp(cO, 0.5);
      put(x, gauss() * R * 0.012, gauss() * R * 0.035, tmpC, 0.8, 0.5 + rnd() * 0.5);
    } else if (k < 0.42) {
      // smooth disk of old stars
      const r = -Math.log(1 - rnd() * 0.97) * R * 0.28;
      const a = rnd() * Math.PI * 2;
      tmpC.copy(cO).lerp(cB, rnd() * 0.3);
      put(Math.cos(a) * r, gauss() * R * 0.01, Math.sin(a) * r, tmpC, 0.35 + rnd() * 0.35, 0.4 + rnd() * 0.5);
    } else if (k < 0.985) {
      // arms
      const r = R * (0.1 + Math.pow(rnd(), 0.85) * 0.95);
      const arm = Math.floor(rnd() * o.arms);
      const young = rnd() < 0.55;
      const width = (young ? 0.028 : 0.07) * R + r * (young ? 0.03 : 0.08);
      const a = armAngle(r, arm) + gauss() * width / r;
      const rr = r + gauss() * width * 0.6;
      tmpC.copy(young ? cY : cO).lerp(C('#ffffff'), young ? rnd() * 0.35 : 0);
      const big = young && rnd() < 0.012;
      put(Math.cos(a) * rr, gauss() * R * 0.008, Math.sin(a) * rr, tmpC, young ? 1.0 + rnd() * 0.7 : 0.55 + rnd() * 0.35, big ? 2.6 + rnd() * 1.2 : 0.35 + rnd() * 0.6);
    } else {
      // HII region: a tight knot of pink gas and hot stars on an arm
      const r = R * (0.25 + rnd() * 0.65);
      const arm = Math.floor(rnd() * o.arms);
      const a = armAngle(r, arm);
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      const m = 6 + Math.floor(rnd() * 8);
      for (let j = 0; j < m; j++) {
        put(cx + gauss() * R * 0.008, gauss() * R * 0.004, cz + gauss() * R * 0.008, rnd() < 0.7 ? cH : cY, 0.8 + rnd() * 0.6, 0.6 + rnd() * 0.9);
      }
    }
  }

  const group = new THREE.Group();
  const sm = starMat(q, 2.4, o.spin, R);
  const pts = new THREE.Points(toGeo(b, R * 1.2), sm);
  pts.renderOrder = 1;
  group.add(pts);

  // dust lanes
  const nd = Math.round(n * 0.12);
  const d = pointsGeo(nd);
  for (let j = 0; j < nd; j++) {
    const r = R * (0.12 + Math.pow(rnd(), 0.9) * 0.85);
    const arm = Math.floor(rnd() * o.arms);
    const a = armAngle(r, arm) - 0.16 + gauss() * 0.05;
    const rr = r + gauss() * R * 0.02;
    d.pos[j * 3] = Math.cos(a) * rr; d.pos[j * 3 + 1] = gauss() * R * 0.004; d.pos[j * 3 + 2] = Math.sin(a) * rr;
    d.col[j * 3] = d.col[j * 3 + 1] = d.col[j * 3 + 2] = 1;
    d.scl[j] = 1.4 + rnd() * 2.2;
  }
  const dm = dustMat(q, o.dust, 2.4, o.spin, R);
  const dp = new THREE.Points(toGeo(d, R * 1.2), dm);
  dp.renderOrder = 2;
  group.add(dp);

  const core = glow(o.bulge, R * 0.6, 1.1);
  core.renderOrder = 3;
  group.add(core);
  const halo = glow(o.old, R * 1.9, 0.16);
  group.add(halo);

  return { group, mats: [sm, dm] };
}

/* ================================================================== */
/*  Nebula: stellar nursery with glowing gas, dark pillars, new stars   */
/* ================================================================== */

export function nebula(q: Q): WorldObj {
  const group = new THREE.Group();
  const nClouds = q.mobile ? 90 : 240;
  const palette = ['#1d6f8f', '#2aa3a8', '#d2477f', '#b03a6a', '#e08a4a', '#3a4fb0'].map(C);
  const centers: THREE.Vector3[] = [];
  for (let k = 0; k < 9; k++) centers.push(new THREE.Vector3(gauss() * 16, gauss() * 9, gauss() * 10));

  const pos = new Float32Array(nClouds * 3), col = new Float32Array(nClouds * 3);
  const size = new Float32Array(nClouds), rot = new Float32Array(nClouds), alpha = new Float32Array(nClouds);
  for (let i = 0; i < nClouds; i++) {
    const c = centers[i % centers.length];
    pos[i * 3] = c.x + gauss() * 7; pos[i * 3 + 1] = c.y + gauss() * 5; pos[i * 3 + 2] = c.z + gauss() * 6;
    // hot core is teal/blue (ionised oxygen), outskirts glow red-pink (hydrogen alpha)
    const r = Math.hypot(pos[i * 3], pos[i * 3 + 1] * 1.4, pos[i * 3 + 2]);
    const pick = r < 12 ? palette[Math.floor(rnd() * 2)] : palette[2 + Math.floor(rnd() * 4)];
    tmpC.copy(pick);
    col[i * 3] = tmpC.r; col[i * 3 + 1] = tmpC.g; col[i * 3 + 2] = tmpC.b;
    size[i] = 9 + rnd() * 16;
    rot[i] = rnd() * 6.28;
    alpha[i] = 0.16 + rnd() * 0.2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aRot', new THREE.BufferAttribute(rot, 1));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
  const cm = cloudMat(q, false);
  const clouds = new THREE.Points(g, cm);
  clouds.renderOrder = 1;
  group.add(clouds);

  // dark pillars of dust rising from below
  const nP = q.mobile ? 50 : 110;
  const pp = new Float32Array(nP * 3), pc = new Float32Array(nP * 3), ps = new Float32Array(nP), pr = new Float32Array(nP), pa = new Float32Array(nP);
  const pillars = [new THREE.Vector3(-9, -14, 4), new THREE.Vector3(-2, -15, 2), new THREE.Vector3(7, -16, 5)];
  for (let i = 0; i < nP; i++) {
    const base = pillars[i % 3];
    const h = rnd();
    const height = i % 3 === 1 ? 22 : 16;
    pp[i * 3] = base.x + gauss() * (1.6 - h * 0.6) + h * 1.5; pp[i * 3 + 1] = base.y + h * height; pp[i * 3 + 2] = base.z + gauss() * 1.4;
    tmpC.set('#120806').lerp(C('#3a1a10'), rnd() * 0.4);
    pc[i * 3] = tmpC.r; pc[i * 3 + 1] = tmpC.g; pc[i * 3 + 2] = tmpC.b;
    ps[i] = 3.5 + rnd() * 4.5 * (1 - h * 0.5);
    pr[i] = rnd() * 6.28;
    pa[i] = 0.5 + rnd() * 0.35;
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  pg.setAttribute('aColor', new THREE.BufferAttribute(pc, 3));
  pg.setAttribute('aSize', new THREE.BufferAttribute(ps, 1));
  pg.setAttribute('aRot', new THREE.BufferAttribute(pr, 1));
  pg.setAttribute('aAlpha', new THREE.BufferAttribute(pa, 1));
  pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
  const dm = cloudMat(q, true);
  const dark = new THREE.Points(pg, dm);
  dark.renderOrder = 2;
  group.add(dark);

  // bright rims where starlight hits the pillar tips
  const rims = new THREE.Group();
  pillars.forEach((p, k) => {
    const gl = glow('#ffb38a', 7, 0.35);
    gl.position.set(p.x + 1.5, p.y + (k === 1 ? 22 : 16), p.z);
    rims.add(gl);
  });
  group.add(rims);

  // newborn stars
  const n = Math.round(2600 * q.scale);
  const b = pointsGeo(n);
  for (let i = 0; i < n; i++) {
    const c = centers[i % centers.length];
    b.pos[i * 3] = c.x + gauss() * 9; b.pos[i * 3 + 1] = c.y + gauss() * 7; b.pos[i * 3 + 2] = c.z + gauss() * 8;
    const hot = rnd() < 0.5;
    tmpC.set(hot ? '#cfe2ff' : '#fff0dc');
    const br = 0.5 + rnd() * 0.7;
    b.col[i * 3] = tmpC.r * br; b.col[i * 3 + 1] = tmpC.g * br; b.col[i * 3 + 2] = tmpC.b * br;
    b.scl[i] = rnd() < 0.02 ? 2.6 + rnd() * 1.6 : 0.3 + rnd() * 0.6;
  }
  const sm = starMat(q, 1.8);
  const stars = new THREE.Points(toGeo(b, 60), sm);
  stars.renderOrder = 3;
  group.add(stars);

  // the young cluster lighting the cloud
  const core = glow('#bfe0ff', 26, 0.45);
  core.position.set(2, 4, -2);
  group.add(core);

  return {
    group,
    mats: [cm, dm, sm],
    update: (t) => {
      cm.uniforms.uTime.value = t;
      dm.uniforms.uTime.value = t;
      group.rotation.y = Math.sin(t * 0.03) * 0.15;
    },
  };
}

/* ================================================================== */
/*  Globular cluster with drawable constellations                       */
/* ================================================================== */

const lineVert = /* glsl */ `
  attribute float aOrd;
  varying float vOrd;
  void main() {
    vOrd = aOrd;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const lineFrag = /* glsl */ `
  uniform float uReveal;
  uniform vec3 uColor;
  varying float vOrd;
  void main() {
    float a = smoothstep(uReveal, uReveal - 0.04, vOrd);
    gl_FragColor = vec4(uColor * a * 0.8, 1.0);
  }
`;

export interface ClusterObj extends WorldObj { setConstellation: (i: number, count: number) => void }

export function cluster(q: Q, R: number): ClusterObj {
  const group = new THREE.Group();
  const n = Math.round(9000 * q.scale);
  const b = pointsGeo(n);
  const bright: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    // King-like profile: dense core, sparse halo
    const r = R * Math.pow(rnd(), 2.6) * 1.1;
    const th = rnd() * Math.PI * 2, ph = Math.acos(2 * rnd() - 1);
    const x = r * Math.sin(ph) * Math.cos(th), y = r * Math.cos(ph), z = r * Math.sin(ph) * Math.sin(th);
    b.pos[i * 3] = x; b.pos[i * 3 + 1] = y; b.pos[i * 3 + 2] = z;
    const giant = rnd() < 0.05;
    tmpC.set(giant ? '#ffb26b' : rnd() < 0.15 ? '#cfe0ff' : '#ffe6c2');
    const br = giant ? 1.1 : 0.45 + rnd() * 0.5;
    b.col[i * 3] = tmpC.r * br; b.col[i * 3 + 1] = tmpC.g * br; b.col[i * 3 + 2] = tmpC.b * br;
    b.scl[i] = giant ? 1.0 + rnd() * 0.8 : 0.35 + rnd() * 0.55;
    if (r > R * 0.28 && r < R * 0.95 && bright.length < 160 && rnd() < 0.08) bright.push(new THREE.Vector3(x, y, z));
  }
  const sm = starMat(q, 1.9);
  const pts = new THREE.Points(toGeo(b, R * 1.3), sm);
  group.add(pts);
  const core = glow('#ffe2b8', R * 1.1, 0.6);
  group.add(core);

  // constellation
  const lm = new THREE.ShaderMaterial({
    vertexShader: lineVert, fragmentShader: lineFrag,
    uniforms: { uReveal: { value: 0 }, uColor: { value: C('#dfe8ff') } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), lm);
  lines.frustumCulled = false;
  group.add(lines);
  const nm = starMat(q, 1.6);
  const nodes = new THREE.Points(new THREE.BufferGeometry(), nm);
  nodes.frustumCulled = false;
  group.add(nodes);

  let reveal = 0;
  const setConstellation = (idx: number, count: number) => {
    reseed(101 + idx * 977);
    const k = Math.min(Math.max(count, 3), 12);
    // pick stars near a random direction so each constellation sits in one part of the sky
    const dir = new THREE.Vector3(gauss(), gauss() * 0.6, gauss()).normalize();
    const ranked = bright.map((p) => ({ p, s: p.clone().normalize().dot(dir) + rnd() * 0.5 })).sort((a, b) => b.s - a.s).slice(0, k).map((o) => o.p);
    // nearest-neighbour path
    const path = [ranked.shift()!];
    while (ranked.length) {
      const last = path[path.length - 1];
      let bi = 0, bd = Infinity;
      ranked.forEach((p, i) => { const d = p.distanceTo(last); if (d < bd) { bd = d; bi = i; } });
      path.push(ranked.splice(bi, 1)[0]);
    }
    const pos: number[] = [], ord: number[] = [];
    let total = 0;
    const lens = path.slice(1).map((p, i) => p.distanceTo(path[i]));
    const sum = lens.reduce((s, v) => s + v, 0) || 1;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], c = path[i];
      pos.push(a.x, a.y, a.z, c.x, c.y, c.z);
      ord.push(total / sum, (total + lens[i - 1]) / sum);
      total += lens[i - 1];
    }
    // one branch so it reads as a figure, not a chain
    if (path.length > 5) {
      const a = path[2], c = path[path.length - 1];
      pos.push(a.x, a.y, a.z, c.x, c.y, c.z);
      ord.push(0.98, 1.0);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lg.setAttribute('aOrd', new THREE.Float32BufferAttribute(ord, 1));
    lines.geometry.dispose();
    lines.geometry = lg;

    const ng = new THREE.BufferGeometry();
    const np: number[] = [], nc: number[] = [], ns: number[] = [];
    path.forEach((p) => { np.push(p.x, p.y, p.z); nc.push(1, 0.97, 0.92); ns.push(2.8); });
    ng.setAttribute('position', new THREE.Float32BufferAttribute(np, 3));
    ng.setAttribute('aColor', new THREE.Float32BufferAttribute(nc, 3));
    ng.setAttribute('aScale', new THREE.Float32BufferAttribute(ns, 1));
    nodes.geometry.dispose();
    nodes.geometry = ng;
    reveal = 0;
  };

  return {
    group,
    mats: [sm, nm],
    setConstellation,
    update: (t, dt) => {
      reveal = Math.min(1.05, reveal + dt * 0.7);
      lm.uniforms.uReveal.value = reveal;
      nm.uniforms.uFade.value = Math.min(1, reveal * 1.5);
      group.rotation.y = t * 0.025;
    },
  };
}

/* ================================================================== */
/*  Accreting binary: a red giant feeding a white dwarf                 */
/* ================================================================== */

const streamVert = /* glsl */ `
  uniform float uTime;
  uniform float uPR;
  uniform vec3 uG;
  uniform vec3 uC;
  uniform float uRg;
  attribute vec4 aSeed;
  varying vec3 vColor;
  varying float vA;
  void main() {
    float t = fract(aSeed.x + uTime * 0.07);
    vec3 dirGC = normalize(uC - uG);
    vec3 p0 = uG + dirGC * uRg - uC;          // start on the giant's surface, relative to the dwarf
    float r0 = length(p0.xz);
    float a0 = atan(p0.z, p0.x);
    float disk = aSeed.w;
    float r, a;
    if (disk > 0.5) {
      // accretion disk around the dwarf
      r = mix(0.5, 3.2, aSeed.y);
      a = aSeed.z * 6.2831 + uTime * 1.8 / (r * r * 0.4 + 0.2);
      t = 1.0;
    } else {
      r = mix(r0, 1.0, pow(t, 0.7));
      a = a0 + t * 4.4;
    }
    vec3 p = uC + vec3(cos(a) * r, (aSeed.y - 0.5) * 0.12 * (1.0 + (1.0 - t) * 2.0), sin(a) * r);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uPR * 70.0 / -mv.z, 0.0, 6.0 * uPR);
    float heat = disk > 0.5 ? 1.0 - aSeed.y * 0.6 : t;
    vColor = mix(vec3(1.0, 0.45, 0.2), vec3(0.75, 0.85, 1.0), heat);
    vA = (disk > 0.5 ? 0.9 : 0.6) * smoothstep(0.0, 0.08, t);
  }
`;
const streamFrag = /* glsl */ `
  varying vec3 vColor;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    gl_FragColor = vec4(vColor * exp(-d * d * 4.0) * vA, 1.0);
  }
`;

export function binary(q: Q): WorldObj {
  const group = new THREE.Group();
  const giant = sun('#ff8a4a', 4.2, 1.4);
  const dwarf = sun('#dfe8ff', 0.7, 2.6);
  const gGlow = glow('#ff9a5a', 22, 0.55);
  const dGlow = glow('#cfe0ff', 9, 0.9);
  group.add(giant, dwarf, gGlow, dGlow);

  const n = Math.round(5000 * q.scale);
  const seeds = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    seeds[i * 4] = rnd(); seeds[i * 4 + 1] = rnd(); seeds[i * 4 + 2] = rnd(); seeds[i * 4 + 3] = rnd() < 0.55 ? 1 : 0;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30);
  const m = new THREE.ShaderMaterial({
    vertexShader: streamVert, fragmentShader: streamFrag,
    uniforms: { uTime: { value: 0 }, uPR: { value: q.pr }, uG: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector3() }, uRg: { value: 4.2 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const stream = new THREE.Points(g, m);
  group.add(stream);

  // a field of stars behind
  const nb = Math.round(1500 * q.scale);
  const b = pointsGeo(nb);
  for (let i = 0; i < nb; i++) {
    const r = 25 + rnd() * 40, th = rnd() * 6.28, ph = Math.acos(2 * rnd() - 1);
    b.pos[i * 3] = r * Math.sin(ph) * Math.cos(th); b.pos[i * 3 + 1] = r * Math.cos(ph); b.pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    b.col[i * 3] = b.col[i * 3 + 1] = b.col[i * 3 + 2] = 0.4 + rnd() * 0.5;
    b.scl[i] = 0.4 + rnd() * 0.5;
  }
  const bm = starMat(q, 1);
  group.add(new THREE.Points(toGeo(b, 70), bm));

  const sunMats = [giant.material as THREE.ShaderMaterial, dwarf.material as THREE.ShaderMaterial];
  const gp = new THREE.Vector3(), cp = new THREE.Vector3();
  return {
    group,
    mats: [bm],
    update: (t) => {
      const a = t * 0.12;
      // barycentre at origin; the giant is heavier so it moves less
      gp.set(Math.cos(a) * -3.2, 0, Math.sin(a) * -3.2);
      cp.set(Math.cos(a) * 9.5, 0, Math.sin(a) * 9.5);
      giant.position.copy(gp); gGlow.position.copy(gp);
      dwarf.position.copy(cp); dGlow.position.copy(cp);
      giant.rotation.y = t * 0.05;
      m.uniforms.uTime.value = t;
      (m.uniforms.uG.value as THREE.Vector3).copy(gp);
      (m.uniforms.uC.value as THREE.Vector3).copy(cp);
      sunMats.forEach((s) => (s.uniforms.uTime.value = t));
    },
  };
}

/* ================================================================== */
/*  Planetary system: one planet per project                            */
/* ================================================================== */

export interface SystemObj extends WorldObj { focus: number; planetPos: (i: number, out: THREE.Vector3) => THREE.Vector3 }

const ringFrag = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    if (r < 0.62 || r > 1.0) discard;
    float b = 0.5 + 0.5 * sin(r * 120.0) * sin(r * 37.0);
    float a = smoothstep(0.62, 0.68, r) * smoothstep(1.0, 0.92, r) * (0.35 + b * 0.5);
    gl_FragColor = vec4(uColor * a, a);
  }
`;

export function planetarySystem(q: Q): SystemObj {
  const group = new THREE.Group();
  const star = sun('#f3eeff', 2.6, 1.8);
  const sGlow = glow('#d6c8ff', 26, 0.5);
  group.add(star, sGlow);

  const defs = [
    { kind: 0, a: '#0d3a6e', b: '#2f6b3a', c: '#ffffff', atm: '#6fb6ff', r: 1.3, orbit: 9, speed: 0.11, phase: 0.4 },
    { kind: 2, a: '#a3542a', b: '#e0a46a', c: '#5a2a14', atm: '#ffb27a', r: 1.1, orbit: 13.5, speed: 0.08, phase: 2.2 },
    { kind: 1, a: '#c9a27a', b: '#7a5236', c: '#f3e2c8', atm: '#ffd9a6', r: 2.6, orbit: 20, speed: 0.05, phase: 4.1 },
    { kind: 2, a: '#9fc7d9', b: '#e8f4ff', c: '#5a7a8a', atm: '#bfe6ff', r: 1.0, orbit: 26, speed: 0.04, phase: 1.2 },
    { kind: 2, a: '#3a1608', b: '#ff5a1a', c: '#140804', atm: '#ff7a3a', r: 1.2, orbit: 31.5, speed: 0.032, phase: 5.3 },
  ];
  const planets = defs.map((d, i) => {
    const p = planet(d.kind, d.a, d.b, d.c, d.atm, d.r, i * 3.1 + 1.7);
    p.rotation.z = 0.2 + i * 0.1;
    group.add(p);
    if (d.kind === 1) {
      const rm = new THREE.ShaderMaterial({
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: ringFrag,
        uniforms: { uColor: { value: C('#b9a8ee') } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(d.r * 5, d.r * 5), rm);
      ring.rotation.x = -Math.PI / 2 + 0.35;
      p.add(ring);
    }
    // orbit line
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 160; k++) { const a = (k / 160) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * d.orbit, 0, Math.sin(a) * d.orbit)); }
    const og = new THREE.BufferGeometry().setFromPoints(pts);
    const om = new THREE.LineBasicMaterial({ color: 0x8fa6c8, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending });
    group.add(new THREE.Line(og, om));
    return p;
  });

  // asteroid belt between 3 and 4
  const nA = Math.round(2400 * q.scale);
  const b = pointsGeo(nA);
  for (let i = 0; i < nA; i++) {
    const r = 23 + gauss() * 0.8, a = rnd() * 6.28;
    b.pos[i * 3] = Math.cos(a) * r; b.pos[i * 3 + 1] = gauss() * 0.25; b.pos[i * 3 + 2] = Math.sin(a) * r;
    const br = 0.25 + rnd() * 0.3;
    b.col[i * 3] = br; b.col[i * 3 + 1] = br * 0.92; b.col[i * 3 + 2] = br * 0.85;
    b.scl[i] = 0.3 + rnd() * 0.4;
  }
  const am = starMat(q, 0.9, 0.03, 30);
  group.add(new THREE.Points(toGeo(b, 40), am));

  // highlight ring around the selected planet
  const hl = glow('#ffffff', 1, 0.9, 0.55);
  group.add(hl);

  const sunMat = star.material as THREE.ShaderMaterial;
  const wp = new THREE.Vector3();
  const obj: SystemObj = {
    group,
    mats: [am],
    focus: 0,
    planetPos: (i, out) => out.copy(planets[i].position),
    update: (t, dt) => {
      sunMat.uniforms.uTime.value = t;
      group.getWorldPosition(wp);
      defs.forEach((d, i) => {
        const a = d.phase + t * d.speed;
        planets[i].position.set(Math.cos(a) * d.orbit, 0, Math.sin(a) * d.orbit);
        planets[i].rotation.y = t * 0.2;
        const pm = planets[i].material as THREE.ShaderMaterial;
        pm.uniforms.uTime.value = t;
        (pm.uniforms.uSun.value as THREE.Vector3).copy(wp);
        const target = i === obj.focus ? 1 : 0;
        pm.uniforms.uHi.value += (target - pm.uniforms.uHi.value) * (1 - Math.exp(-4 * dt));
      });
      const f = planets[obj.focus];
      hl.position.copy(f.position);
      const s = defs[obj.focus].r * 4.2;
      hl.scale.set(s, s, 1);
    },
  };
  return obj;
}

/* ================================================================== */
/*  Pulsar inside its supernova remnant                                 */
/* ================================================================== */

const beamFrag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float along = vUv.y;
    float edge = sin(vUv.x * 3.14159);
    float a = pow(1.0 - along, 1.6) * pow(edge, 3.0) * (0.75 + 0.25 * sin(along * 40.0 - uTime * 30.0));
    gl_FragColor = vec4(uColor * a * 0.45, 1.0);
  }
`;

export interface PulsarObj extends WorldObj { beamFacing: number }

export function pulsar(q: Q): PulsarObj {
  const group = new THREE.Group();
  const star = sun('#e6f0ff', 0.6, 3.0);
  const g1 = glow('#bcd6ff', 8, 1.2);
  group.add(star, g1);

  const axis = new THREE.Group();
  axis.rotation.z = 0.5;
  group.add(axis);
  const spinner = new THREE.Group();
  axis.add(spinner);
  const bm = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: beamFrag,
    uniforms: { uColor: { value: C('#a9c8ff') }, uTime: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.CylinderGeometry(1.5, 0.04, 30, 24, 1, true);
  beamGeo.translate(0, 15, 0);
  // flip uv.y so 0 is at the star
  const uv = beamGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  const beamA = new THREE.Mesh(beamGeo, bm);
  const beamB = new THREE.Mesh(beamGeo, bm);
  beamA.rotation.z = 0.9; // magnetic axis offset from spin axis
  beamB.rotation.z = 0.9 + Math.PI;
  spinner.add(beamA, beamB);

  // remnant filaments
  const n = Math.round(9000 * q.scale);
  const b = pointsGeo(n);
  const filaments = 46;
  for (let i = 0; i < n; i++) {
    const f = i % filaments;
    reseed(9000 + f * 31);
    const ax = new THREE.Vector3(gauss(), gauss(), gauss()).normalize();
    const start = rnd() * 6.28;
    const len = 0.8 + rnd() * 1.6;
    reseed(17 + i * 7);
    const a = start + rnd() * len;
    const perp = new THREE.Vector3(1, 0, 0).cross(ax).normalize();
    const v = perp.clone().applyAxisAngle(ax, a);
    const r = 16 + Math.sin(a * 3 + f) * 2 + gauss() * 0.5;
    b.pos[i * 3] = v.x * r * 1.3; b.pos[i * 3 + 1] = v.y * r; b.pos[i * 3 + 2] = v.z * r;
    tmpC.set(rnd() < 0.6 ? '#ff6a3d' : rnd() < 0.5 ? '#ffc070' : '#ff3d6e');
    const br = 0.35 + rnd() * 0.5;
    b.col[i * 3] = tmpC.r * br; b.col[i * 3 + 1] = tmpC.g * br; b.col[i * 3 + 2] = tmpC.b * br;
    b.scl[i] = 0.4 + rnd() * 0.6;
  }
  const fm = starMat(q, 2.4);
  group.add(new THREE.Points(toGeo(b, 30), fm));
  // synchrotron haze
  const haze = glow('#6f8fff', 30, 0.32);
  group.add(haze);

  const dir = new THREE.Vector3(), camDir = new THREE.Vector3(), wp = new THREE.Vector3(), quat = new THREE.Quaternion();
  const sunMat = star.material as THREE.ShaderMaterial;
  const obj: PulsarObj = {
    group,
    mats: [fm],
    beamFacing: 0,
    update: (t, _dt, cam) => {
      spinner.rotation.y = t * 1.6;
      bm.uniforms.uTime.value = t;
      sunMat.uniforms.uTime.value = t;
      // how directly a beam points at the camera: drives a lighthouse flash
      dir.set(0, 1, 0).applyQuaternion(beamA.getWorldQuaternion(quat));
      group.getWorldPosition(wp);
      camDir.copy(cam.position).sub(wp).normalize();
      obj.beamFacing = Math.max(Math.abs(dir.dot(camDir)), 0);
    },
  };
  return obj;
}

/* ================================================================== */
/*  Black hole: Keplerian disk with Doppler beaming                     */
/* ================================================================== */

const diskVert = /* glsl */ `
  uniform float uTime;
  uniform float uPR;
  uniform float uR;
  attribute vec3 aColor;
  attribute float aScale;
  varying vec3 vColor;
  varying float vA;
  void main() {
    vec3 p = position;
    float r = length(p.xz);
    float a = atan(p.z, p.x) + uTime * 2.2 * pow(uR / r, 1.5);
    p.xz = vec2(cos(a), sin(a)) * r;
    vec3 tangent = vec3(-sin(a), 0.0, cos(a));
    vec3 vt = normalize(mat3(modelViewMatrix) * tangent);
    float beaming = pow(clamp(1.0 + 0.75 * vt.z, 0.15, 2.0), 2.2);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aScale * uPR * 120.0 / -mv.z, 0.0, 10.0 * uPR);
    vColor = aColor * beaming;
    vA = smoothstep(0.5, 3.0, -mv.z);
  }
`;

export function blackHole(q: Q, R: number): WorldObj {
  const group = new THREE.Group();
  const n = Math.round(16000 * q.scale);
  const b = pointsGeo(n);
  for (let i = 0; i < n; i++) {
    const t = Math.pow(rnd(), 1.7);
    const r = R * (2.4 + t * 5.5);
    const a = rnd() * 6.28;
    b.pos[i * 3] = Math.cos(a) * r; b.pos[i * 3 + 1] = gauss() * 0.04 * r * (0.4 + t); b.pos[i * 3 + 2] = Math.sin(a) * r;
    tmpC.set('#fff4e6').lerp(C('#ffb35c'), Math.min(1, t * 2)).lerp(C('#c2401a'), Math.max(0, t - 0.5) * 1.6);
    const br = (1.4 - t) * (0.6 + rnd() * 0.5);
    b.col[i * 3] = tmpC.r * br; b.col[i * 3 + 1] = tmpC.g * br; b.col[i * 3 + 2] = tmpC.b * br;
    b.scl[i] = 0.5 + rnd() * 0.7;
  }
  const dm = new THREE.ShaderMaterial({
    vertexShader: diskVert, fragmentShader: streamFrag,
    uniforms: { uTime: { value: 0 }, uPR: { value: q.pr }, uR: { value: R * 2.4 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const disk = new THREE.Points(toGeo(b, R * 9), dm);
  group.add(disk);

  const hole = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  hole.renderOrder = -1;
  group.add(hole);
  const ring = glow('#ffe0b8', R * 2 / 0.5, 0.45, 0.5);
  ring.renderOrder = 4;
  (ring.material as THREE.ShaderMaterial).depthTest = false;
  group.add(ring);

  return { group, mats: [dm], update: (t) => { dm.uniforms.uTime.value = t; } };
}

/* ================================================================== */
/*  Infinite background stars (wrap around the camera)                  */
/* ================================================================== */

const skyVert = /* glsl */ `
  uniform vec3 uCam;
  uniform float uBox;
  uniform float uPR;
  uniform float uTime;
  attribute vec3 aColor;
  attribute float aScale;
  varying vec3 vColor;
  varying float vA;
  void main() {
    vec3 p = mod(position - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = length(p - uCam);
    gl_PointSize = clamp(aScale * uPR * 90.0 / max(-mv.z, 0.1), 0.0, 3.5 * uPR);
    vColor = aColor * (0.85 + 0.15 * sin(uTime * 2.0 + aScale * 70.0));
    vA = smoothstep(uBox * 0.5, uBox * 0.3, d) * smoothstep(1.0, 8.0, d);
  }
`;
const skyFrag = /* glsl */ `
  varying vec3 vColor;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    gl_FragColor = vec4(vColor * exp(-d * d * 5.0) * vA, 1.0);
  }
`;

export function sky(q: Q) {
  const n = q.mobile ? 4500 : 9000;
  const box = 700;
  const b = pointsGeo(n);
  const pal = ['#ffffff', '#cfe0ff', '#ffe9c9', '#bcd2ff', '#ffd2c2'].map(C);
  for (let i = 0; i < n; i++) {
    b.pos[i * 3] = (rnd() - 0.5) * box; b.pos[i * 3 + 1] = (rnd() - 0.5) * box; b.pos[i * 3 + 2] = (rnd() - 0.5) * box;
    const c = pal[Math.floor(rnd() * pal.length)];
    const br = 0.3 + Math.pow(rnd(), 3) * 1.1;
    b.col[i * 3] = c.r * br; b.col[i * 3 + 1] = c.g * br; b.col[i * 3 + 2] = c.b * br;
    b.scl[i] = 0.5 + rnd() * 0.8;
  }
  const g = toGeo(b, 1e6);
  const m = new THREE.ShaderMaterial({
    vertexShader: skyVert, fragmentShader: skyFrag,
    uniforms: { uCam: { value: new THREE.Vector3() }, uBox: { value: box }, uPR: { value: q.pr }, uTime: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return { points: p, mat: m };
}
