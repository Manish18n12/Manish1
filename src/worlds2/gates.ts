import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Q, WorldObj } from '../worlds';

/*
 * EXPERIENCE world: two monumental ancient gates floating in space (0 = Amdox, 1 = 1Stop.ai).
 * Each gate: a ring of carved, weathered voussoir blocks (inner rune ring + recessed outer ring +
 * keystones), a stepped dais and buttresses, all on a floating broken rock island with orbiting debris.
 * Inside: a swirling energy membrane showing lensed stars. The membrane is also the key light: stone is
 * lit analytically by both portal discs (representative-point disc light), so stone near the portal
 * takes its colour and falls off to dark away from it.
 * Draw calls: stone 1, debris 1, membranes 1, halos 1, beams 1, motes 1 = 6.
 */

export interface GatesObj extends WorldObj { setActive: (i: number) => void }

/* ------------------------------------------------------------------ */
/*  Layout                                                             */
/* ------------------------------------------------------------------ */
const R_IN = 8.4, R_MID = 10.4, R_OUT = 12.0;   // inner rune ring / outer ring radii
const D_IN = 1.6, D_OUT = 1.2;                   // half depths
const R_PORTAL = 8.85;
const FLOOR = -10.6;                             // platform top (gate local)
const STEP = 0.5;
const GATES = [
  { pos: new THREE.Vector3(-15, 3, 3), rotY: 0.27, col: new THREE.Color('#9e5cff'), seed: 11 },
  { pos: new THREE.Vector3(15, 3, -6), rotY: -0.2, col: new THREE.Color('#4fdcff'), seed: 29 },
];

/* ------------------------------------------------------------------ */
/*  JS noise (deterministic)                                           */
/* ------------------------------------------------------------------ */
function mulberry(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const h3 = (x: number, y: number, z: number) => {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (i: number, j: number, k: number) => h3(xi + i, yi + j, zi + k);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}
function fbm(x: number, y: number, z: number, oct = 4) {
  let a = 0.5, s = 0, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, z * f); f *= 2.03; a *= 0.5; }
  return s;
}

/* ------------------------------------------------------------------ */
/*  Geometry builders                                                  */
/* ------------------------------------------------------------------ */
// grid coordinates along one axis with extra loops near the edges (for crisp-but-worn bevels)
let LOW = false;
function axisCoords(half: number, bevel: number, inner: number): number[] {
  const out = LOW ? [-half, -half + bevel] : [-half, -half + bevel * 0.35, -half + bevel];
  const a = -half + bevel, b = half - bevel;
  for (let i = 1; i < inner; i++) out.push(a + ((b - a) * i) / inner);
  out.push(...(LOW ? [half - bevel, half] : [half - bevel, half - bevel * 0.35, half]));
  return out;
}

interface BlockOpts {
  size: [number, number, number];
  bevel: number;
  seed: number;
  chip: number;          // erosion strength at edges
  detail: number;        // interior subdivisions scale
  wedge?: { theta: number; rMid: number };  // map x->arc, y->radius
  mat?: THREE.Matrix4;   // placement in gate-local space
}

/** One weathered stone block in gate-local space. Returns geometry with position/normal + aAO. */
function makeBlock(o: BlockOpts): THREE.BufferGeometry {
  const [sx, sy, sz] = o.size;
  const hx = sx / 2, hy = sy / 2, hz = sz / 2, b = Math.min(o.bevel, hx * 0.45, hy * 0.45, hz * 0.45);
  const nx = Math.max(1, Math.round(sx * 1.1 * o.detail)), ny = Math.max(1, Math.round(sy * 1.1 * o.detail)), nz = Math.max(1, Math.round(sz * 1.1 * o.detail));
  const cx = axisCoords(hx, b, nx), cy = axisCoords(hy, b, ny), cz = axisCoords(hz, b, nz);
  let g: THREE.BufferGeometry = new THREE.BoxGeometry(sx, sy, sz, cx.length - 1, cy.length - 1, cz.length - 1);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  const p = g.attributes.position as THREE.BufferAttribute;
  // remap uniform grid to custom coords
  for (let i = 0; i < p.count; i++) {
    const ix = Math.round(((p.getX(i) + hx) / sx) * (cx.length - 1));
    const iy = Math.round(((p.getY(i) + hy) / sy) * (cy.length - 1));
    const iz = Math.round(((p.getZ(i) + hz) / sz) * (cz.length - 1));
    p.setXYZ(i, cx[ix], cy[iy], cz[iz]);
  }
  g = mergeVertices(g, 1e-4);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3(), inner = new THREE.Vector3(), d = new THREE.Vector3();
  // rounded box
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    inner.set(THREE.MathUtils.clamp(v.x, -hx + b, hx - b), THREE.MathUtils.clamp(v.y, -hy + b, hy - b), THREE.MathUtils.clamp(v.z, -hz + b, hz - b));
    d.subVectors(v, inner);
    if (d.lengthSq() > 1e-8) v.copy(inner).addScaledVector(d.normalize(), b);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const nrm = g.attributes.normal as THREE.BufferAttribute;
  const ao = new Float32Array(pos.count);
  const s = o.seed * 7.31;
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i); n.fromBufferAttribute(nrm, i);
    // edge-ness: near two or more faces
    const fx = THREE.MathUtils.smoothstep(Math.abs(v.x), hx - 0.9, hx);
    const fy = THREE.MathUtils.smoothstep(Math.abs(v.y), hy - 0.9, hy);
    const fz = THREE.MathUtils.smoothstep(Math.abs(v.z), hz - 0.9, hz);
    const edge = Math.min(1, fx + fy + fz - Math.max(fx, fy, fz));
    const big = Math.max(0, fbm(v.x * 0.42 + s, v.y * 0.42 - s, v.z * 0.42 + s * 0.5, 3) + 0.02);
    const small = fbm(v.x * 1.7 + s, v.y * 1.7, v.z * 1.7 - s, 3);
    let disp = -edge * big * o.chip * 2.2 - edge * Math.max(0, small) * 0.18 * o.chip + small * 0.035;
    disp = Math.max(disp, -Math.min(hx, hy, hz) * 0.7);
    v.addScaledVector(n, disp);
    pos.setXYZ(i, v.x, v.y, v.z);
    ao[i] = THREE.MathUtils.clamp(1 + disp * 1.2, 0.45, 1);
  }
  // wedge mapping
  if (o.wedge) {
    const { theta, rMid } = o.wedge;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const a = theta + v.x / rMid, r = rMid + v.y;
      pos.setXYZ(i, Math.cos(a) * r, Math.sin(a) * r, v.z);
    }
  }
  if (o.mat) g.applyMatrix4(o.mat);
  g.computeVertexNormals();
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  return g;
}

/** Floating island: flat paved top, broken rim, long jagged underside. */
function makePlatform(detail: number, seed: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-5);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const ao = new Float32Array(pos.count);
  const v = new THREE.Vector3();
  const RX = 14.5, RZ = 12.0, DEPTH = 19;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const ang = Math.atan2(v.z, v.x);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const notch = 1 + 0.16 * fbm(ca * 1.3 + seed, sa * 1.3, seed * 0.3, 3) - 0.22 * Math.max(0, Math.abs(fbm(ca * 3 + seed, sa * 3, 2, 2)) - 0.05);
    const h = Math.sqrt(Math.max(0, 1 - v.y * v.y));
    let x: number, y: number, z: number, a = 1;
    if (v.y >= 0) {
      const rim = THREE.MathUtils.smoothstep(h, 0.86, 1.0);
      x = ca * h * RX * notch; z = sa * h * RZ * notch;
      y = FLOOR - rim * rim * 1.6 + fbm(x * 0.3, 0, z * 0.3, 2) * 0.08 * (1 - rim) + fbm(x * 0.8, 1, z * 0.8, 3) * 0.7 * rim;
      a = 1 - rim * 0.25;
    } else {
      const s = -v.y;
      const taper = Math.pow(1 - s, 0.75);
      const n = fbm(v.x * 2.2 + seed, v.y * 2.2, v.z * 2.2, 5);
      const n2 = fbm(v.x * 6 + seed, v.y * 6, v.z * 6, 3);
      const spire = Math.pow(Math.max(0, 1 - Math.abs(fbm(ca * 2.5 + seed, sa * 2.5, 9, 3)) * 4), 2);
      x = ca * RX * notch * taper * (1 + 0.3 * n + 0.1 * n2);
      z = sa * RZ * notch * taper * (1 + 0.3 * n + 0.1 * n2);
      y = FLOOR - 1.6 - DEPTH * Math.pow(s, 1.1) * (0.75 + 0.45 * fbm(ca * 2 + seed, sa * 2, 5, 3) + 0.5 * spire * s) + n2 * 0.9;
      // terraces / strata ledges
      y += Math.sin(y * 1.3 + n * 3) * 0.25;
      a = 0.9 - 0.5 * s + n * 0.15;
    }
    pos.setXYZ(i, x, y, z);
    ao[i] = THREE.MathUtils.clamp(a, 0.25, 1);
  }
  g.computeVertexNormals();
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  return g;
}

/** Small rough rock (icosa, displaced). */
function makeRock(detail: number, size: number, seed: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-5);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const ao = new Float32Array(pos.count);
  const v = new THREE.Vector3();
  const sx = 0.7 + h3(seed, 1, 2) * 0.6, sy = 0.6 + h3(seed, 3, 4) * 0.5, sz = 0.7 + h3(seed, 5, 6) * 0.6;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n = fbm(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6, 3);
    // faceted cleavage planes
    const f = 1 + n * 0.45 - Math.max(0, v.y - 0.5) * 0.6;
    pos.setXYZ(i, v.x * f * sx * size, v.y * f * sy * size, v.z * f * sz * size);
    ao[i] = THREE.MathUtils.clamp(0.75 + n * 0.5, 0.4, 1);
  }
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  g = g.toNonIndexed(); // faceted look
  g.computeVertexNormals();
  return g;
}

/** Copy current position/normal into aLoc/aLN, add per-vertex info, then transform to world. */
function finalize(g: THREE.BufferGeometry, gate: number, kind: number, rand: number, world: THREE.Matrix4 | null) {
  if (!g.attributes.aAO) g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
  g.setAttribute('aLoc', (g.attributes.position as THREE.BufferAttribute).clone());
  g.setAttribute('aLN', (g.attributes.normal as THREE.BufferAttribute).clone());
  const n = g.attributes.position.count;
  const info = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { info[i * 3] = gate; info[i * 3 + 1] = kind; info[i * 3 + 2] = rand; }
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
  if (world) g.applyMatrix4(world);
  if (g.index) return g.toNonIndexed();
  return g;
}

/* ------------------------------------------------------------------ */
/*  GLSL                                                               */
/* ------------------------------------------------------------------ */
const GL_NOISE = /* glsl */ `
  float hash1(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float hash2d(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec4 hash4(vec2 p){ return fract(sin(vec4(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3)), dot(p, vec2(419.2,371.9)), dot(p, vec2(97.3,53.1)))) * 43758.5453); }
  float vnoise(vec3 x){
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash1(i), hash1(i + vec3(1,0,0)), f.x), mix(hash1(i + vec3(0,1,0)), hash1(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash1(i + vec3(0,0,1)), hash1(i + vec3(1,0,1)), f.x), mix(hash1(i + vec3(0,1,1)), hash1(i + vec3(1,1,1)), f.x), f.y), f.z) * 2.0 - 1.0;
  }
  float fbm3(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
  float fbm2o(vec3 p){ return 0.6 * vnoise(p) + 0.3 * vnoise(p * 2.1 + 3.1); }
`;

const STONE_VERT = /* glsl */ `
  uniform float uTime;
  uniform mat4 uGM0, uGM1;
  attribute vec3 aLoc;
  attribute vec3 aLN;
  attribute vec3 aInfo;
  attribute float aAO;
#ifdef DEBRIS
  attribute vec4 aOrb;   // radius, angle0, speed, height
  attribute vec4 aSpin;  // axis xyz, speed
#endif
  varying vec3 vW; varying vec3 vN; varying vec3 vLoc; varying vec3 vLN; varying vec3 vInfo; varying float vAO;
  vec3 rotAxis(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
  void main(){
    vInfo = aInfo; vAO = aAO;
#ifdef DEBRIS
    float sa = aSpin.w * uTime + aInfo.z * 20.0;
    vec3 lp = rotAxis(position, aSpin.xyz, sa);
    vec3 ln = rotAxis(normal, aSpin.xyz, sa);
    float ang = aOrb.y + aOrb.z * uTime;
    vec3 c = vec3(cos(ang) * aOrb.x, aOrb.w + sin(uTime * 0.35 + aOrb.y * 3.0) * 0.5, sin(ang) * aOrb.x * 0.85);
    vec3 gl = c + lp;
    mat4 G = aInfo.x < 0.5 ? uGM0 : uGM1;
    vec4 w = G * vec4(gl, 1.0);
    vW = w.xyz; vN = normalize(mat3(G) * ln); vLoc = gl; vLN = ln;
#else
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vLoc = aLoc; vLN = aLN;
#endif
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const STONE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec2 uAct;            // 0..1 activity per gate (smoothed)
  uniform vec3 uC0, uC1;        // gate colours
  uniform vec3 uP0, uP1;        // portal centres (world)
  uniform vec3 uN0, uN1;        // portal normals (world)
  uniform float uRP;
  varying vec3 vW; varying vec3 vN; varying vec3 vLoc; varying vec3 vLN; varying vec3 vInfo; varying float vAO;
  ${GL_NOISE}

  float segD(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
  // procedural glyph: 3-4 strokes between points of a 3x3 lattice, sometimes a ring
  float glyph(vec2 id, vec2 uv){
    float d = 9.0;
    for (int i = 0; i < 4; i++){
      vec4 h = hash4(id + float(i) * 13.7);
      if (i == 3 && h.w < 0.5) break;
      vec2 a = floor(h.xy * 2.999) * 0.5, b = floor(h.zw * 2.999) * 0.5;
      if (length(a - b) < 0.1) b = vec2(1.0) - a;
      d = min(d, segD(uv, a * 0.7 + 0.15, b * 0.7 + 0.15));
    }
    vec4 h = hash4(id + 91.3);
    if (h.x > 0.7) d = min(d, abs(length(uv - vec2(0.5, 0.3 + h.y * 0.4)) - 0.16));
    return d;
  }

  // disc light (two sided): average of the closest point on the disc and the disc centre,
  // a cheap stand-in for integrating the area (closest point alone under-lights grazing floors)
  float discSample(vec3 P, vec3 N, vec3 V, vec3 q, vec3 c, vec3 nD, out float spec){
    vec3 L = q - P; float d2 = dot(L, L); L *= inversesqrt(d2 + 1e-4);
    float ndl = clamp((dot(N, L) + 0.2) / 1.2, 0.0, 1.0);
    float facing = 0.3 + 0.7 * abs(dot(nD, normalize(P - c)));
    float att = 1.0 / (1.0 + d2 * 0.022);
    vec3 H = normalize(L + V);
    spec = pow(max(dot(N, H), 0.0), 24.0) * 0.25 * att * facing * step(0.0, dot(N, L));
    return ndl * facing * att;
  }
  vec3 discLight(vec3 P, vec3 N, vec3 V, vec3 c, vec3 nD, float albedo, out float specOut){
    vec3 d = P - c; float dn = dot(d, nD);
    vec3 ip = d - dn * nD; float l = length(ip);
    vec3 q = c + ip * min(1.0, uRP / max(l, 1e-3));
    float sa, sb;
    float ea = discSample(P, N, V, q, c, nD, sa);
    float eb = discSample(P, N, V, c + ip * min(1.0, 0.35 * uRP / max(l, 1e-3)), c, nD, sb);
    specOut = max(sa, sb);
    return vec3(ea * 0.55 + eb * 0.75);
  }

  void main(){
    float gate = vInfo.x, kind = vInfo.y, rnd = vInfo.z;
    float act = gate < 0.5 ? uAct.x : uAct.y;
    float k = mix(0.3, 1.0, act);
    vec3 gc = gate < 0.5 ? uC0 : uC1;
    vec3 N = normalize(vN);
    vec3 V = normalize(cameraPosition - vW);
    if (!gl_FrontFacing) N = -N;

    // ---------- material: weathered stone ----------
    vec3 sp = vLoc * 0.9 + gate * 37.0;
    float n1 = fbm3(sp * 0.35);
    float n2 = fbm3(sp * 1.0 + 4.0);
    float n3 = vnoise(sp * 3.0);
    // hairline cracks: thin ridges of noise, masked so they come and go
    float cr = abs(fbm2o(sp * 0.55 + 21.0));
    float crack = (1.0 - smoothstep(0.0, 0.018 + fwidth(cr), cr)) * smoothstep(0.0, 0.3, fbm2o(sp * 0.3 - 5.0));
    // height for bump: pitting + grain + strata
    float strata = sin(vLoc.y * 2.2 + n1 * 4.0) * 0.5 + 0.5;
    float pits = smoothstep(0.3, 0.6, vnoise(sp * 1.9 + 9.0));
    float hgt = n2 * 0.55 + n3 * 0.05 - pits * 0.3 + strata * 0.1 - crack * 0.5;
    // vertical weathering streaks (old water staining)
    float streak = smoothstep(0.0, 0.6, vnoise(vec3(vLoc.x * 2.5, vLoc.y * 0.25, vLoc.z * 2.5) + gate * 9.0));

    float albedo = (0.2 + (rnd - 0.5) * 0.09) * (1.0 + n1 * 0.45 + n2 * 0.2) * (1.0 - streak * 0.3);
    albedo *= mix(1.0, 1.3, clamp((1.0 - vAO) * 2.0, 0.0, 1.0));   // chipped edges expose paler stone
    vec3 tint = mix(vec3(0.98, 0.93, 0.86), vec3(0.8, 0.85, 0.96), smoothstep(-0.3, 0.4, n1 + rnd * 0.4 - 0.2));
    tint = mix(tint, vec3(0.72, 0.74, 0.68), smoothstep(0.2, 0.5, n2) * 0.3);
    float cavity = (1.0 - pits * 0.4) * (1.0 - crack * 0.7);
    if (kind > 3.5 && kind < 4.5) {
      // platform rock: sedimentary banding, darker toward the underside
      float band = sin(vLoc.y * 1.7 + n1 * 2.5) * 0.5 + 0.5;
      albedo *= mix(0.75, 1.15, band) * mix(0.7, 1.0, smoothstep(FLOOR_Y - 12.0, FLOOR_Y - 1.0, vLoc.y));
      tint = mix(tint, vec3(0.9, 0.84, 0.8), band * 0.3);
    }

    // ---------- carvings ----------
    float glow = 0.0;      // emissive rune mask
    float groove = 0.0;    // carved, not glowing
    float r = length(vLoc.xy), th = atan(vLoc.y, vLoc.x);
    float face = smoothstep(0.55, 0.8, abs(vLN.z));
    float wear = smoothstep(-0.25, 0.15, fbm2o(vLoc * 1.3 + 17.0));     // runes eroded in places
    float flow = 0.55 + 0.45 * pow(0.5 + 0.5 * sin(th * 5.0 * sign(gate - 0.5) - uTime * 1.6), 6.0);
    if (kind < 0.5) {
      // inner ring front/back: glyph band + two channels
      float arc = th * 9.45;
      float cw = 1.05;
      vec2 cell = vec2(floor(arc / cw), floor(vLoc.z > 0.0 ? 1.0 : 2.0));
      vec2 uv = vec2(fract(arc / cw), (r - 9.0) / 0.95);
      float aa = fwidth(arc / cw) * 1.2 + 0.02;
      if (uv.y > 0.0 && uv.y < 1.0 && hash2d(cell + 3.3) > 0.3) {
        float gd = glyph(cell, uv);
        glow += (1.0 - smoothstep(0.05, 0.05 + aa, gd)) * wear * 0.8;
      }
      float ch1 = abs(r - 8.78), ch2 = abs(r - 10.12);
      float aw = fwidth(r) * 1.2 + 0.01;
      glow += (1.0 - smoothstep(0.05, 0.05 + aw, ch1)) * flow * 1.2;
      glow += (1.0 - smoothstep(0.045, 0.045 + aw, ch2)) * wear * 0.8;
      glow *= face;
      // inner bore face (facing the membrane): faint channel down the middle
      float bore = smoothstep(0.6, 0.9, -dot(normalize(vLN.xy), normalize(vLoc.xy)) ) * (1.0 - face);
      glow += bore * (1.0 - smoothstep(0.05, 0.05 + fwidth(vLoc.z) + 0.01, abs(vLoc.z))) * flow;
    } else if (kind < 1.5) {
      // outer ring: carved (dark) concentric groove + radial notches
      float aw = fwidth(r) + 0.01;
      groove += (1.0 - smoothstep(0.06, 0.06 + aw, abs(r - 11.2))) * face;
      float tick = abs(fract(th * 60.0 / 6.2831853) - 0.5) * 6.2831853 / 60.0 * r;
      groove += (1.0 - smoothstep(0.05, 0.08, tick)) * step(11.3, r) * step(r, 11.75) * face;
    } else if (kind < 2.5) {
      // keystone: glowing chevron
      float kth = 6.2831853 / 9.0;
      float a0 = mod(th - 1.5707963 + kth * 0.5, kth) - kth * 0.5;
      vec2 p = vec2(a0 * r, r - 11.35);
      float v1 = segD(vec2(abs(p.x), p.y), vec2(0.0, -0.55), vec2(0.6, 0.45));
      float aa = fwidth(p.y) + 0.02;
      glow += (1.0 - smoothstep(0.07, 0.07 + aa, v1)) * face * wear;
      glow += (1.0 - smoothstep(0.08, 0.08 + aa, length(p - vec2(0.0, 0.95)) - 0.14)) * face;
    } else if (kind < 3.5) {
      // dais & buttresses: carved border line
      groove += 0.0;
    } else if (kind < 4.5) {
      // platform top: flagstones + ritual circle
      float top = smoothstep(0.7, 0.9, vLN.y) * smoothstep(FLOOR_Y - 0.5, FLOOR_Y - 0.05, vLoc.y);
      vec2 fp = vLoc.xz / 2.3;
      vec2 fi = floor(fp), ff = fract(fp);
      float md = 9.0, md2 = 9.0; vec2 mid = vec2(0.0);
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(float(i), float(j));
        vec2 pt = o + 0.5 + 0.38 * (hash4(fi + o).xy - 0.5);
        float dd = length(pt - ff);
        if (dd < md) { md2 = md; md = dd; mid = fi + o; } else if (dd < md2) md2 = dd;
      }
      float edge = md2 - md;
      groove += (1.0 - smoothstep(0.02, 0.07, edge)) * top;
      albedo += (hash2d(mid) - 0.5) * 0.06 * top;
      float rr = length(vLoc.xz);
      float aw = fwidth(rr) + 0.01;
      float ring = (1.0 - smoothstep(0.06, 0.06 + aw, abs(rr - 6.4))) + (1.0 - smoothstep(0.05, 0.05 + aw, abs(rr - 7.5)));
      float ta = atan(vLoc.z, vLoc.x) * 6.95;
      vec2 cuv = vec2(fract(ta / 1.0), (rr - 6.6) / 0.7);
      float gm = 0.0;
      if (cuv.y > 0.0 && cuv.y < 1.0) gm = 1.0 - smoothstep(0.07, 0.07 + fwidth(ta) + 0.03, glyph(vec2(floor(ta), 7.0), cuv));
      glow += (ring * (0.6 + 0.4 * flow) + gm * wear) * top * 0.8;
    }
    groove = clamp(groove, 0.0, 1.0);
    glow = clamp(glow, 0.0, 1.5);
    hgt -= (groove + min(glow, 1.0)) * 0.6;

    // ---------- bump (surface gradient from screen derivatives) ----------
    vec3 dpdx = dFdx(vW), dpdy = dFdy(vW);
    float hx = dFdx(hgt), hy = dFdy(hgt);
    vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
    float det = dot(dpdx, r1);
    vec3 grad = sign(det) * (hx * r1 + hy * r2);
    vec3 Nb = normalize(abs(det) * N - grad * 0.28);
    if (abs(det) > 1e-9) N = Nb;

    float occ = vAO * cavity * (1.0 - groove * 0.55);
    vec3 alb = tint * albedo;

    // ---------- lighting ----------
    vec3 col = vec3(0.0);
    // starlight key (cool, from upper left front) and violet nebula rim from behind
    vec3 Lk = normalize(vec3(-0.45, 0.65, 0.55));
    col += alb * vec3(0.62, 0.68, 0.85) * 1.15 * max(dot(N, Lk), 0.0) * (0.6 + 0.4 * occ);
    vec3 Lr = normalize(vec3(0.5, 0.15, -0.85));
    float rimT = max(dot(N, Lr), 0.0);
    col += alb * vec3(0.36, 0.38, 0.95) * 0.6 * rimT;
    col += vec3(0.36, 0.38, 0.95) * 0.04 * pow(max(dot(reflect(-V, N), Lr), 0.0), 12.0);
    // hemispheric ambient
    col += alb * mix(vec3(0.02, 0.016, 0.035), vec3(0.06, 0.065, 0.085), N.y * 0.5 + 0.5) * occ;
    // portal disc lights
    float s0, s1;
    float i0 = 7.5 * mix(0.25, 1.0, uAct.x), i1 = 7.5 * mix(0.25, 1.0, uAct.y);
    vec3 e0 = discLight(vW, N, V, uP0, uN0, albedo, s0) * i0;
    vec3 e1 = discLight(vW, N, V, uP1, uN1, albedo, s1) * i1;
    e0 /= 1.0 + e0 * 0.22; e1 /= 1.0 + e1 * 0.22;   // soft knee: keep lit stone under the bloom threshold
    col += (alb * e0 + s0 * min(i0, 3.0) * 0.4) * uC0 * occ;
    col += (alb * e1 + s1 * min(i1, 3.0) * 0.4) * uC1 * occ;
    // glow spill from runes into the surrounding carved stone
    col += gc * alb * glow * 1.5 * k;

    // emissive runes: hot core, coloured edge
    float pulse = 0.85 + 0.15 * sin(uTime * 2.3 + rnd * 30.0);
    vec3 em = gc * glow * mix(0.7, 2.6, act) * pulse;
    em += vec3(1.0) * smoothstep(0.8, 1.3, glow) * act * 0.5;
    col = col * (1.0 - min(glow, 1.0) * 0.6) + em;

    gl_FragColor = vec4(col, 1.0);
  }
`;

const MEMBRANE_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aLoc;
  attribute float aGate;
  uniform mat3 uR0, uR1;
  varying vec3 vLoc; varying float vGate; varying vec3 vViewL;
  void main(){
    vLoc = aLoc; vGate = aGate;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vec3 vw = w.xyz - cameraPosition;
    mat3 R = aGate < 0.5 ? uR0 : uR1;
    vViewL = transpose(R) * vw;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const MEMBRANE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec2 uAct;
  uniform vec3 uC0, uC1;
  uniform float uRP;
  varying vec3 vLoc; varying float vGate; varying vec3 vViewL;
  ${GL_NOISE}
  float starLayer(vec2 p, float dens){
    vec2 id = floor(p), f = fract(p) - 0.5;
    vec4 h = hash4(id);
    float s = step(1.0 - dens, h.x);
    float d = length(f - (h.yz - 0.5) * 0.7);
    float b = h.w * h.w;
    return s * (smoothstep(0.09, 0.0, d) * (0.5 + 2.5 * b) + exp(-d * 18.0) * 0.4 * b);
  }
  void main(){
    float act = vGate < 0.5 ? uAct.x : uAct.y;
    float k = mix(0.3, 1.0, act);
    vec3 gc = vGate < 0.5 ? uC0 : uC1;
    vec3 alt = vGate < 0.5 ? vec3(0.95, 0.35, 0.75) : vec3(0.35, 0.55, 1.0);
    float dir = vGate < 0.5 ? 1.0 : -1.0;
    vec2 p = vLoc.xy / uRP;
    float r = length(p), th = atan(p.y, p.x);
    float t = uTime;

    // swirl field (rotating, tighter near centre)
    float sw = th * dir + 1.6 / (r + 0.3) - t * 0.22;
    vec2 q = vec2(cos(sw), sin(sw)) * r;
    float n1 = fbm3(vec3(q * 2.6, t * 0.12 + vGate * 5.0));
    float n2 = fbm3(vec3(q * 6.0 + n1 * 1.4, t * 0.2));
    float fil = pow(max(1.0 - abs(n2 * 1.9), 0.0), 5.0);
    float fil2 = pow(max(1.0 - abs(fbm3(vec3(q * 13.0 + n2, t * 0.3)) * 2.0), 0.0), 8.0);

    // glimpse of far space: parallax + gravitational lensing swirl
    vec3 vd = normalize(vViewL);
    vec2 sp = p * 1.1 + vd.xy / max(abs(vd.z), 0.25) * 0.55;
    float la = 1.4 * (1.0 - r) * (1.0 - r) + n1 * 0.25;
    sp = mat2(cos(la), -sin(la), sin(la), cos(la)) * sp;
    sp *= 1.0 + 0.6 * (1.0 - smoothstep(0.0, 0.9, r));   // magnification toward the centre
    float stars = starLayer(sp * 16.0 + 3.0, 0.16) + starLayer(sp * 34.0 + 9.0, 0.22) * 0.5;
    float neb = smoothstep(-0.1, 0.6, fbm3(vec3(sp * 1.8, 2.0 + vGate)));
    vec3 deep = vec3(0.004, 0.003, 0.01) + mix(gc, alt, 0.5) * neb * 0.07 + mix(alt, gc, 0.5) * pow(neb, 3.0) * 0.12;
    deep += vec3(0.85, 0.9, 1.0) * stars * (0.6 + 0.4 * k);

    float rim = smoothstep(0.35, 1.0, r);
    float hz = (r - 0.985) / 0.03; float horizon = exp(-hz * hz);
    float ripple = 0.5 + 0.5 * sin(r * 46.0 + t * 3.0 + n1 * 5.0);
    float veil = smoothstep(0.15, 0.85, r);

    // logarithmic spiral arms, broken up by noise
    float arms = 0.5 + 0.5 * sin(th * 3.0 * dir + log(r + 0.02) * 5.5 - t * 0.9 + n1 * 2.6);
    arms = pow(arms, 3.0);
    float inner = exp(-(1.0 - r) * 5.0);
    vec3 energy = gc * (arms * veil * (0.3 + 1.3 * inner) + fil * veil * 0.5 + fil2 * veil * 0.3 + inner * 0.45 + ripple * 0.08 * rim);
    energy += mix(gc, vec3(1.0), 0.45) * horizon * 3.2;
    energy += alt * fil * 0.25 * veil * (1.0 - inner);
    // Einstein ring around the dark well
    float er = (r - 0.2) / 0.08; energy += mix(gc, vec3(1.0), 0.3) * exp(-er * er) * 0.12 * (0.6 + 0.4 * arms);
    // facing-ratio sheen
    float fres = pow(1.0 - abs(vd.z), 3.0);
    energy += gc * fres * 0.6;

    float occl = 1.0 - veil * 0.7 * smoothstep(0.0, 0.6, arms + fil * 0.5);
    vec3 col = deep * occl * mix(0.55, 1.0, k) + energy * k * (0.6 + 0.4 * act) * (0.9 + 0.1 * sin(t * 3.1 + r * 9.0));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const FX_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec3 aLoc;
  attribute float aGate;
  varying vec3 vLoc; varying float vGate; varying vec3 vW;
  void main(){
    vLoc = aLoc; vGate = aGate;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const HALO_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec2 uAct;
  uniform vec3 uC0, uC1, uN0, uN1;
  varying vec3 vLoc; varying float vGate; varying vec3 vW;
  void main(){
    float act = vGate < 0.5 ? uAct.x : uAct.y;
    vec3 gc = vGate < 0.5 ? uC0 : uC1;
    vec3 nD = vGate < 0.5 ? uN0 : uN1;
    float r = length(vLoc.xy);
    vec3 V = normalize(cameraPosition - vW);
    float face = smoothstep(0.1, 0.6, abs(dot(V, nD)));
    float corona = exp(-pow(max(r - 11.0, 0.0) / 4.5, 1.3)) * smoothstep(8.5, 12.0, r);
    float wide = exp(-r / 10.0) * 0.35;
    float a = (corona * 0.3 + wide * 0.22) * face * (0.06 + 0.94 * act * act);
    a *= 1.0 - smoothstep(20.0, 24.0, r);
    gl_FragColor = vec4(gc * a, 1.0);
  }
`;

const BEAM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec2 uAct;
  uniform vec3 uC0, uC1;
  varying vec3 vLoc; varying float vGate; varying vec3 vW;
  ${GL_NOISE}
  void main(){
    float act = vGate < 0.5 ? uAct.x : uAct.y;
    vec3 gc = vGate < 0.5 ? uC0 : uC1;
    // vLoc.x: -1..1 across the ribbon, vLoc.y: height
    float x = vLoc.x;
    float core = exp(-x * x * 18.0), soft = exp(-x * x * 3.0);
    float h = vLoc.y;
    float fade = smoothstep(12.5, 18.0, abs(h)) * exp(-max(abs(h) - 15.0, 0.0) / 22.0);
    float n = 0.75 + 0.25 * vnoise(vec3(x * 2.0, h * 0.08 - uTime * 0.6 * sign(h), vGate * 7.0));
    float a = (core * 0.4 + soft * 0.16) * fade * n * act * act * act;
    gl_FragColor = vec4(mix(gc, vec3(1.0), core * 0.35) * a, 1.0);
  }
`;

const MOTE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPR;
  uniform vec2 uAct;
  uniform mat4 uGM0, uGM1;
  attribute vec4 aP;   // angle0, radius0, speed, phase
  attribute float aGate;
  varying float vA; varying float vGate;
  void main(){
    vGate = aGate;
    float act = aGate < 0.5 ? uAct.x : uAct.y;
    float life = fract(uTime * aP.z + aP.w);
    float rr = mix(aP.y, 2.0, pow(life, 1.6));
    float ang = aP.x + life * 3.5 * (aGate < 0.5 ? 1.0 : -1.0);
    float z = (aP.w - 0.5) * 22.0 * (1.0 - life);
    vec3 lp = vec3(cos(ang) * rr, sin(ang) * rr, z);
    mat4 G = aGate < 0.5 ? uGM0 : uGM1;
    vec4 mv = viewMatrix * G * vec4(lp, 1.0);
    gl_Position = projectionMatrix * mv;
    float fade = smoothstep(0.0, 0.15, life) * (1.0 - smoothstep(0.85, 1.0, life));
    vA = fade * (0.25 + 0.75 * act);
    gl_PointSize = clamp(uPR * 60.0 / -mv.z * (0.6 + 0.6 * fract(aP.w * 13.0)), 1.0, 6.0 * uPR);
  }
`;
const MOTE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uC0, uC1;
  varying float vA; varying float vGate;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float a = exp(-d * d * 30.0) * vA;
    vec3 gc = vGate < 0.5 ? uC0 : uC1;
    gl_FragColor = vec4(mix(gc, vec3(1.0), 0.3) * a * 1.6, 1.0);
  }
`;

/* ------------------------------------------------------------------ */
/*  Build                                                              */
/* ------------------------------------------------------------------ */
export function build(q: Q): GatesObj {
  const group = new THREE.Group();
  group.name = 'gates';
  const lo = q.mobile;
  LOW = lo;
  const detail = lo ? 0.5 : 1.0;

  const gateMats = GATES.map((g) => new THREE.Matrix4().compose(g.pos, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), g.rotY), new THREE.Vector3(1, 1, 1)));

  const stoneParts: THREE.BufferGeometry[] = [];
  const debrisParts: THREE.BufferGeometry[] = [];
  const memParts: THREE.BufferGeometry[] = [];
  const haloParts: THREE.BufferGeometry[] = [];
  const beamParts: THREE.BufferGeometry[] = [];

  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(1, 1, 1), tp = new THREE.Vector3();

  GATES.forEach((G, gi) => {
    const rand = mulberry(G.seed * 977);
    const W = gateMats[gi];
    const add = (geo: THREE.BufferGeometry, kind: number) => stoneParts.push(finalize(geo, gi, kind, rand(), W));

    // ---- inner rune ring: 24 voussoirs ----
    const nIn = 24;
    const crackedIn = Math.floor(rand() * nIn);
    for (let i = 0; i < nIn; i++) {
      const span = (Math.PI * 2) / nIn;
      const theta = i * span + span * 0.5 + (gi ? 0.04 : 0);
      const rMid = (R_IN + R_MID) / 2;
      const gap = 0.09;
      let mat: THREE.Matrix4 | undefined;
      if (i === crackedIn) { // one block slipped forward
        mat = new THREE.Matrix4().makeRotationZ((rand() - 0.5) * 0.03).setPosition(0, 0, 0.35);
      }
      add(makeBlock({ size: [span * rMid - gap, R_MID - R_IN - 0.06, D_IN * 2 - rand() * 0.15], bevel: 0.16, seed: G.seed + i, chip: 0.35, detail, wedge: { theta, rMid }, mat }), 0);
    }
    // ---- outer ring: 30 recessed blocks, a few missing / displaced ----
    const nOut = 30;
    const missing = new Set([Math.floor(rand() * 8) + 2, Math.floor(rand() * 6) + 12]);
    const floater = 22 + Math.floor(rand() * 4);
    for (let i = 0; i < nOut; i++) {
      if (missing.has(i)) continue;
      const span = (Math.PI * 2) / nOut;
      const theta = i * span + 0.05;
      // skip blocks that sit inside a keystone
      const kth = (Math.PI * 2) / 9;
      const rel = ((theta - Math.PI / 2) % kth + kth) % kth;
      if (rel < 0.05 || rel > kth - 0.05) continue;
      const rMid = (R_MID + R_OUT) / 2 + 0.03;
      let mat: THREE.Matrix4 | undefined;
      if (i === floater) {
        const ax = new THREE.Vector3(Math.cos(theta), Math.sin(theta), 0);
        mat = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0.3, 0.2, 1).normalize(), 0.12);
        mat.setPosition(ax.multiplyScalar(2.2).add(new THREE.Vector3(0, 0, 0.9)));
      }
      add(makeBlock({ size: [span * rMid - 0.1, R_OUT - R_MID - 0.08, D_OUT * 2 - rand() * 0.2], bevel: 0.14, seed: G.seed * 3 + i, chip: 0.55, detail: detail * 0.8, wedge: { theta, rMid }, mat }), 1);
    }
    // ---- keystones (9 chevron blocks) ----
    const brokenKey = gi === 1 ? 6 : -1;
    for (let i = 0; i < 9; i++) {
      if (i === brokenKey) continue;
      const theta = Math.PI / 2 + (i * Math.PI * 2) / 9;
      const rMid = 11.35;
      add(makeBlock({ size: [1.9, 2.5, D_IN * 2 + 0.5], bevel: 0.18, seed: G.seed * 5 + i, chip: 0.3, detail, wedge: { theta, rMid } }), 2);
    }
    // ---- dais: three stepped courses of masonry ----
    const courses = [
      { w: 26, d: 13, n: 6 },
      { w: 21, d: 10, n: 5 },
      { w: 16, d: 7, n: 4 },
    ];
    courses.forEach((c, ci) => {
      const y = FLOOR + STEP * (ci + 0.5) - 0.05;
      for (let j = 0; j < c.n; j++) {
        const bw = c.w / c.n;
        const x = -c.w / 2 + bw * (j + 0.5);
        const gm = new THREE.Matrix4().makeTranslation(x, y, 0);
        add(makeBlock({ size: [bw - 0.06, STEP + 0.04, c.d - (j % 2) * 0.2], bevel: 0.1, seed: G.seed * 7 + ci * 10 + j, chip: 0.4, detail: detail * 0.7, mat: gm }), 3);
      }
    });
    // ---- buttresses gripping the ring foot ----
    const daisTop = FLOOR + STEP * 3;
    for (const sx of [-1, 1]) {
      const blocks: [number, number, number, number, number, number][] = [
        // x, y, w, h, d, rotZ
        [12.0, daisTop + 1.6, 3.4, 3.2, 4.8, 0],
        [11.0, daisTop + 4.4, 2.6, 2.4, 4.0, 0.0],
        [14.4, daisTop + 1.0, 1.8, 2.0, 3.6, 0],
      ];
      blocks.forEach((b, bi) => {
        e.set(0, 0, b[5] * sx); qt.setFromEuler(e); tp.set(b[0] * sx, b[1], 0);
        m4.compose(tp, qt, sc);
        add(makeBlock({ size: [b[2], b[3], b[4]], bevel: 0.18, seed: G.seed * 11 + bi + (sx > 0 ? 5 : 0), chip: 0.5, detail: detail * 0.8, mat: m4.clone() }), 3);
      });
    }
    // ---- fallen fragments on the floor (scale cues) ----
    for (let i = 0; i < 4; i++) {
      const a = rand() * Math.PI * 2, rr = 8 + rand() * 4;
      e.set(rand() * 0.5, rand() * 3, rand() * 0.6); qt.setFromEuler(e);
      const s = 0.6 + rand() * 0.9;
      tp.set(Math.cos(a) * rr * 1.1, FLOOR + s * 0.3, Math.sin(a) * rr * 0.75 + (Math.sin(a) > 0 ? 1.5 : -1.5));
      m4.compose(tp, qt, sc);
      add(makeBlock({ size: [s * 2.0, s, s * 1.3], bevel: 0.12, seed: G.seed * 13 + i, chip: 0.9, detail: detail * 0.6, mat: m4.clone() }), 3);
    }
    // ---- platform ----
    add(makePlatform(lo ? 4 : 5, G.seed * 0.37), 4);

    // ---- orbiting debris ----
    const nDeb = lo ? 16 : 30;
    for (let i = 0; i < nDeb; i++) {
      const big = rand() < 0.18;
      const size = big ? 1.2 + rand() * 1.4 : 0.25 + rand() * 0.7;
      let geo: THREE.BufferGeometry;
      if (rand() < 0.45) {
        geo = makeBlock({ size: [size * 1.6, size, size * 1.2], bevel: 0.06 * size + 0.04, seed: G.seed * 17 + i, chip: 0.9, detail: lo ? 0.35 : 0.6 });
        geo = geo.toNonIndexed();
      } else {
        geo = makeRock(big && !lo ? 2 : 1, size, G.seed * 19 + i);
      }
      if (!geo.attributes.aAO) geo.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(1), 1));
      const n = geo.attributes.position.count;
      const orb = new Float32Array(n * 4), spin = new Float32Array(n * 4), info = new Float32Array(n * 3);
      const radius = 17 + rand() * 11;
      const a0 = rand() * Math.PI * 2;
      const speed = (0.025 + rand() * 0.04) * (gi ? -1 : 1) * (14 / radius);
      const hgt = FLOOR - 8 + rand() * 26;
      const axis = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      const sp = (rand() - 0.5) * 0.5;
      const rr = rand();
      for (let j = 0; j < n; j++) {
        orb.set([radius, a0, speed, hgt], j * 4);
        spin.set([axis.x, axis.y, axis.z, sp], j * 4);
        info.set([gi, 5, rr], j * 3);
      }
      geo.setAttribute('aOrb', new THREE.BufferAttribute(orb, 4));
      geo.setAttribute('aSpin', new THREE.BufferAttribute(spin, 4));
      geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
      geo.setAttribute('aLoc', (geo.attributes.position as THREE.BufferAttribute).clone());
      geo.setAttribute('aLN', (geo.attributes.normal as THREE.BufferAttribute).clone());
      debrisParts.push(geo);
    }

    // ---- membrane ----
    const mem = new THREE.CircleGeometry(R_PORTAL, lo ? 64 : 128);
    mem.deleteAttribute('uv');
    const mn = mem.attributes.position.count;
    mem.setAttribute('aLoc', (mem.attributes.position as THREE.BufferAttribute).clone());
    mem.setAttribute('aGate', new THREE.BufferAttribute(new Float32Array(mn).fill(gi), 1));
    mem.applyMatrix4(W);
    memParts.push(mem.index ? mem.toNonIndexed() : mem);

    // ---- halo quad (behind the ring) ----
    const halo = new THREE.PlaneGeometry(50, 50);
    halo.deleteAttribute('uv');
    halo.translate(0, 0, -2.4);
    halo.setAttribute('aLoc', (halo.attributes.position as THREE.BufferAttribute).clone());
    halo.setAttribute('aGate', new THREE.BufferAttribute(new Float32Array(4).fill(gi), 1));
    halo.applyMatrix4(W);
    haloParts.push(halo.toNonIndexed());

    // ---- vertical beam: two crossed ribbons through the gate axis ----
    for (const ry of [0, Math.PI / 2]) {
      const bm = new THREE.PlaneGeometry(2, 220, 1, 24);
      bm.deleteAttribute('uv');
      bm.setAttribute('aLoc', (bm.attributes.position as THREE.BufferAttribute).clone());
      bm.scale(4.0, 1, 1);
      bm.rotateY(ry);
      bm.setAttribute('aGate', new THREE.BufferAttribute(new Float32Array(bm.attributes.position.count).fill(gi), 1));
      bm.applyMatrix4(W);
      beamParts.push(bm.toNonIndexed());
    }
  });

  /* ---------- shared uniforms ---------- */
  const uAct = { value: new THREE.Vector2(1, 0) };
  const uC0 = { value: GATES[0].col.clone() }, uC1 = { value: GATES[1].col.clone() };
  const nrm = (i: number) => new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), GATES[i].rotY);
  const common = {
    uAct, uC0, uC1,
    uP0: { value: GATES[0].pos.clone() }, uP1: { value: GATES[1].pos.clone() },
    uN0: { value: nrm(0) }, uN1: { value: nrm(1) },
    uRP: { value: R_PORTAL },
    uGM0: { value: gateMats[0] }, uGM1: { value: gateMats[1] },
  };
  const defines = { FLOOR_Y: FLOOR.toFixed(2) };

  const stoneMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, ...common }, vertexShader: STONE_VERT, fragmentShader: STONE_FRAG, defines, side: THREE.DoubleSide });
  const debrisMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, ...common }, vertexShader: STONE_VERT, fragmentShader: STONE_FRAG, defines: { ...defines, DEBRIS: 1 } });
  const r0 = new THREE.Matrix3().setFromMatrix4(gateMats[0]), r1 = new THREE.Matrix3().setFromMatrix4(gateMats[1]);
  const memMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, ...common, uR0: { value: r0 }, uR1: { value: r1 } }, vertexShader: MEMBRANE_VERT, fragmentShader: MEMBRANE_FRAG, side: THREE.DoubleSide });
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const;
  const haloMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, ...common }, vertexShader: FX_VERT, fragmentShader: HALO_FRAG, ...additive });
  const beamMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, ...common }, vertexShader: FX_VERT, fragmentShader: BEAM_FRAG, ...additive });

  const stone = new THREE.Mesh(mergeGeometries(stoneParts), stoneMat);
  const debris = new THREE.Mesh(mergeGeometries(debrisParts), debrisMat);
  debris.frustumCulled = false;
  const membrane = new THREE.Mesh(mergeGeometries(memParts), memMat);
  const halo = new THREE.Mesh(mergeGeometries(haloParts), haloMat);
  halo.renderOrder = 2;
  const beam = new THREE.Mesh(mergeGeometries(beamParts), beamMat);
  beam.renderOrder = 3;
  stoneParts.forEach((g) => g.dispose()); debrisParts.forEach((g) => g.dispose());

  /* ---------- motes spiralling into the portals ---------- */
  const nM = lo ? 160 : 360;
  const mp = new Float32Array(nM * 2 * 4), mg = new Float32Array(nM * 2);
  const mr = mulberry(4242);
  for (let i = 0; i < nM * 2; i++) {
    mp.set([mr() * Math.PI * 2, 10 + mr() * 14, 0.04 + mr() * 0.06, mr()], i * 4);
    mg[i] = i < nM ? 0 : 1;
  }
  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nM * 2 * 3), 3));
  mGeo.setAttribute('aP', new THREE.BufferAttribute(mp, 4));
  mGeo.setAttribute('aGate', new THREE.BufferAttribute(mg, 1));
  const moteMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uPR: { value: q.pr }, ...common }, vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, ...additive });
  const motes = new THREE.Points(mGeo, moteMat);
  motes.frustumCulled = false;
  motes.renderOrder = 4;

  group.add(stone, debris, membrane, halo, beam, motes);

  /* ---------- state ---------- */
  const target = new THREE.Vector2(1, 0);
  let snapped = false;
  const setActive = (i: number) => {
    const a = Math.round(THREE.MathUtils.clamp(Number(i) || 0, 0, 1));
    target.set(a === 0 ? 1 : 0, a === 1 ? 1 : 0);
    if (!snapped) uAct.value.copy(target);
  };
  setActive(0);
  if (typeof location !== 'undefined') {
    const g = new URLSearchParams(location.search).get('g');
    if (g !== null && g !== '') setActive(Number(g));
  }
  snapped = true;

  const update = (_t: number, dt: number) => {
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 7.5);
    uAct.value.x += (target.x - uAct.value.x) * k;
    uAct.value.y += (target.y - uAct.value.y) * k;
  };

  return { group, mats: [stoneMat, debrisMat, memMat, haloMat, beamMat, moteMat], update, setActive };
}
