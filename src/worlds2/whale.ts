/*
 * Cosmic whale: a ~40-unit humpback made of deep space, swimming a slow closed loop
 * around the origin. All motion (body heave, fluke beat, flipper flex, lateral bend
 * along the turn) is done in the vertex shader; the stardust wake is fully analytic
 * (each particle re-derives where the fluke was when it was born), so any t is valid.
 *
 * Draw calls: body+fins+fluke (1 merged mesh), inner stars + heart galaxy (1 points),
 * stardust wake (1 points) = 3.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE, rnd, type Q, type WorldObj } from '../worlds';

/* ------------------------------------------------------------------ */
/*  Shared constants (TS + GLSL must agree)                            */
/* ------------------------------------------------------------------ */
const HEADX = 19;      // snout x (local, head points +X)
const BLEN = 37;       // snout -> fluke notch
const R = 4.3;         // max body radius
const LOOP = 72;       // seconds per loop
const RX = 55, RZ = 52, HY = 6;
const BEAT = 5.6;      // fluke beat period (s)
const BEND = -0.0175;  // lateral curvature of the body along the turn

const pathP = (ph: number, o: THREE.Vector3) => o.set(RX * Math.sin(ph), HY * Math.sin(2 * ph + 0.5) + 2.0 * Math.sin(ph + 1.3), RZ * Math.cos(ph));
const pathD = (ph: number, o: THREE.Vector3) => o.set(RX * Math.cos(ph), 2 * HY * Math.cos(2 * ph + 0.5) + 2.0 * Math.cos(ph + 1.3), -RZ * Math.sin(ph));
const bankA = (ph: number) => -0.17 + 0.06 * Math.sin(3 * ph);

/* ------------------------------------------------------------------ */
/*  Humpback profile                                                   */
/* ------------------------------------------------------------------ */
// s: 0 snout .. 1 fluke notch. top/bot/wid in units of R.
const PROF: [number, number, number, number][] = [
  [0.03, 0.15, 0.22, 0.30],
  [0.08, 0.28, 0.46, 0.55],
  [0.15, 0.43, 0.72, 0.73],
  [0.24, 0.60, 0.93, 0.87],
  [0.34, 0.76, 1.00, 0.96],
  [0.45, 0.85, 0.90, 1.00],
  [0.56, 0.87, 0.72, 0.90],
  [0.65, 0.82, 0.56, 0.70],
  [0.74, 0.64, 0.42, 0.46],
  [0.84, 0.46, 0.31, 0.25],
  [0.93, 0.28, 0.20, 0.135],
  [1.00, 0.14, 0.11, 0.075],
];
function cr(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
function profile(s: number) {
  const sc = Math.min(Math.max(s, PROF[0][0]), 1);
  let i = 0;
  while (i < PROF.length - 2 && sc > PROF[i + 1][0]) i++;
  const a = PROF[Math.max(i - 1, 0)], b = PROF[i], c = PROF[i + 1], d = PROF[Math.min(i + 2, PROF.length - 1)];
  const t = (sc - b[0]) / (c[0] - b[0]);
  const out = [1, 2, 3].map((k) => Math.max(0.01, cr(a[k], b[k], c[k], d[k], t)) * R);
  // round the snout
  if (s < 0.03) { const f = Math.sqrt(Math.max(0, 1 - Math.pow(1 - s / 0.03, 2))); out[0] *= f; out[1] *= f; out[2] *= f; }
  // close the tail stock
  if (s > 0.985) { const f = Math.sqrt(Math.max(0, 1 - Math.pow((s - 0.985) / 0.015, 2))); out[0] *= 0.4 + 0.6 * f; out[1] *= 0.4 + 0.6 * f; out[2] *= 0.4 + 0.6 * f; }
  return { top: out[0], bot: out[1], wid: out[2] };
}
const spow = (x: number, p: number) => Math.sign(x) * Math.pow(Math.abs(x), p);
function sectionPoint(s: number, th: number, k = 1) {
  const p = profile(s);
  const c = Math.cos(th), sn = Math.sin(th);
  let top = p.top;
  // small humpback dorsal fin + hump
  const df = Math.exp(-Math.pow((s - 0.655) / (s < 0.655 ? 0.035 : 0.014), 2));
  top += 0.95 * df * Math.pow(Math.max(c, 0), 18);
  // blowhole splash-guard bump + flat rostrum ridge
  top += 0.12 * Math.exp(-Math.pow((s - 0.2) / 0.03, 2)) * Math.pow(Math.max(c, 0), 10);
  const y = c > 0 ? top * spow(c, 2 / 2.1) : p.bot * spow(c, 2 / 2.5);
  const z = p.wid * spow(sn, c > 0 ? 2 / 2.1 : 2 / 2.4);
  return new THREE.Vector3(HEADX - s * BLEN, y * k, z * k);
}

/* ------------------------------------------------------------------ */
/*  Geometry                                                           */
/* ------------------------------------------------------------------ */
function finishPart(g: THREE.BufferGeometry, part: number, uv: number[], fin: number[], expect?: (p: THREE.Vector3, n: THREE.Vector3) => boolean) {
  const n = g.attributes.position.count;
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aFin', new THREE.Float32BufferAttribute(fin, 2));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Array(n).fill(part), 1));
  g.computeVertexNormals();
  if (expect) {
    const p = new THREE.Vector3().fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, 0);
    const nn = new THREE.Vector3().fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, 0);
    if (!expect(p, nn)) {
      const idx = g.index!.array as Uint32Array;
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
      g.index!.needsUpdate = true;
      g.computeVertexNormals();
    }
  }
  return g;
}

function bodyGeo(ns: number, nt: number) {
  const pos: number[] = [], uv: number[] = [], fin: number[] = [], idx: number[] = [];
  for (let i = 0; i < ns; i++) {
    const u = i / (ns - 1);
    const s = 0.55 * u + 0.45 * (0.5 - 0.5 * Math.cos(Math.PI * u));
    for (let j = 0; j <= nt; j++) {
      const th = -Math.PI + (2 * Math.PI * j) / nt;
      const p = sectionPoint(s, th);
      pos.push(p.x, p.y, p.z); uv.push(s, th); fin.push(0, 0);
    }
  }
  const W = nt + 1;
  for (let i = 0; i < ns - 1; i++) for (let j = 0; j < nt; j++) {
    const a = i * W + j, b = a + 1, c = a + W, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
  // check outward using a top vertex at mid body
  finishPart(g, 0, uv, fin);
  const mid = Math.floor(ns / 2) * W + Math.floor(nt / 2);
  const ny = (g.attributes.normal as THREE.BufferAttribute).getY(mid);
  if (ny < 0) {
    const ia = g.index!.array as Uint32Array;
    for (let k = 0; k < ia.length; k += 3) { const t = ia[k + 1]; ia[k + 1] = ia[k + 2]; ia[k + 2] = t; }
    g.computeVertexNormals();
  }
  // weld seam normals
  const nrm = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < ns; i++) {
    const a = i * W, b = i * W + nt;
    const x = nrm.getX(a) + nrm.getX(b), y = nrm.getY(a) + nrm.getY(b), z = nrm.getZ(a) + nrm.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    nrm.setXYZ(a, x / l, y / l, z / l); nrm.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

/** Thin plate (fin / fluke): f(u, v, side) gives the surface point; top and bottom grids. */
function plate(nu: number, nv: number, f: (u: number, v: number, side: number) => THREE.Vector3, part: number,
  uvf: (u: number, v: number) => [number, number], finf: (u: number, v: number, side: number) => [number, number], up: THREE.Vector3) {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    const pos: number[] = [], uv: number[] = [], fin: number[] = [], idx: number[] = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv;
      const p = f(u, v, side);
      pos.push(p.x, p.y, p.z);
      const t = uvf(u, v); uv.push(t[0], t[1]);
      const fn = finf(u, v, side); fin.push(fn[0], fn[1]);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j, b = a + 1, c = a + nv + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
    // reference vertex in the middle of the plate decides winding
    finishPart(g, part, uv, fin);
    const mid = Math.floor(nu / 2) * (nv + 1) + Math.floor(nv / 2);
    const n = new THREE.Vector3().fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, mid);
    if (n.dot(up) * side < 0) {
      const ia = g.index!.array as Uint32Array;
      for (let k = 0; k < ia.length; k += 3) { const t = ia[k + 1]; ia[k + 1] = ia[k + 2]; ia[k + 2] = t; }
      g.computeVertexNormals();
    }
    parts.push(g);
  }
  return parts;
}

const FIN_ROOT_S = 0.3;
const FIN_SPAN = 12.2;
function finFrame(side: number) {
  const root = sectionPoint(FIN_ROOT_S, side * (Math.PI / 2 + 0.62), 0.86);
  const a = new THREE.Vector3(-0.5, -0.42, 0.76 * side).normalize();       // span
  const c0 = new THREE.Vector3(1, 0.12, 0);
  const c = c0.clone().sub(a.clone().multiplyScalar(a.dot(c0))).normalize(); // chord (leading edge forward)
  const n = new THREE.Vector3().crossVectors(c, a).normalize().multiplyScalar(side); // plate normal, roughly up
  if (n.y < 0) n.multiplyScalar(-1);
  return { root, a, c, n };
}
function finPoint(side: number, u: number, v: number, sd: number) {
  const { root, a, c, n } = finFrame(side);
  let chord = 2.9 * (1 - u) + 0.85 * u;
  chord *= Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(u - 0.82, 0) / 0.18, 2)));
  chord = Math.max(chord, 0.0);
  const bumps = 0.2 * Math.pow(Math.abs(Math.sin(u * Math.PI * 9.0)), 0.55) * THREE.MathUtils.smoothstep(u, 0.08, 0.25) * (1 - u * 0.5);
  const le = chord * 0.32 + bumps, te = -chord * 0.68;
  const x = le + (te - le) * v;
  const thick = (0.22 * chord + 0.1 * (1 - u)) * Math.pow(Math.sin(Math.PI * Math.min(Math.max(v, 0), 1)), 0.6) * (1 - 0.55 * v);
  // twist + backward banana curve + slight droop
  const tw = -0.35 * u;
  const cc = c.clone().multiplyScalar(Math.cos(tw)).add(n.clone().multiplyScalar(Math.sin(tw)));
  const nn = n.clone().multiplyScalar(Math.cos(tw)).sub(c.clone().multiplyScalar(Math.sin(tw)));
  return root.clone()
    .add(a.clone().multiplyScalar(u * FIN_SPAN))
    .add(c.clone().multiplyScalar(-1.6 * u * u))
    .add(new THREE.Vector3(0, -0.9 * u * u, 0))
    .add(cc.multiplyScalar(x))
    .add(nn.multiplyScalar(thick * sd * 0.5));
}

const FLUKE_HALF = 6.3;
function flukePoint(u: number, v: number, sd: number) {
  // u in [0,1] -> span coordinate w in [-1,1]
  const w = u * 2 - 1, aw = Math.abs(w);
  const xle = HEADX - BLEN + 0.9 - 2.4 * Math.pow(aw, 1.35);
  let chord = 2.55 * Math.pow(Math.max(0, 1 - Math.pow(aw, 2.2)), 0.7);
  chord -= 0.75 * Math.exp(-Math.pow(w / 0.07, 2));                      // median notch
  chord += 0.11 * Math.sin(aw * 46) * THREE.MathUtils.smoothstep(aw, 0.15, 0.3) * (1 - aw); // serrated trailing edge
  chord = Math.max(chord, 0);
  const x = xle - chord * v;
  const thick = (0.55 * (1 - aw) + 0.04) * Math.pow(Math.sin(Math.PI * v), 0.65) * (1 - 0.5 * v) * (chord > 0.01 ? 1 : 0);
  const sweepUp = 0.25 * aw * aw; // tips lift slightly
  return new THREE.Vector3(x, sweepUp + thick * sd * 0.5, w * FLUKE_HALF);
}

/* ------------------------------------------------------------------ */
/*  GLSL                                                                */
/* ------------------------------------------------------------------ */
const SWIM = /* glsl */ `
  uniform float uTime;
  uniform float uBend;
  const float HEADX = ${HEADX.toFixed(1)};
  const float BLEN = ${BLEN.toFixed(1)};
  const float BEAT = ${BEAT.toFixed(2)};
  float swimAmp(float s) { return 0.18 + 2.0 * pow(smoothstep(0.22, 1.18, s), 1.7); }
  float swimY(float s, float t) { return swimAmp(s) * sin(6.2831853 * t / BEAT - s * 4.6); }
  // deform a rest-pose point (and its normal) by heave/fluke wave + lateral bend
  vec3 swim(vec3 p, inout vec3 n, float t) {
    float s = (HEADX - p.x) / BLEN;
    float y0 = swimY(s, t);
    float e = 0.01;
    float slope = (swimY(s + e, t) - swimY(s - e, t)) / (2.0 * e) * (-1.0 / BLEN);
    float a = atan(slope);
    // extra fluke pitch lagging the heave (real flukes lead the stroke)
    if (s > 0.985) a += 0.28 * cos(6.2831853 * t / BEAT - 1.0 * 4.6 - 0.9) * smoothstep(0.985, 1.05, s);
    float ca = cos(a), sa = sin(a);
    float px = HEADX - min(s, 0.985) * BLEN;
    vec2 off = vec2(p.x - px, p.y);
    vec2 r = vec2(off.x * ca - off.y * sa, off.x * sa + off.y * ca);
    vec3 q = vec3(px + r.x, y0 + r.y, p.z);
    n = vec3(n.x * ca - n.y * sa, n.x * sa + n.y * ca, n.z);
    // lateral bend following the turn
    float zc = 0.5 * uBend * q.x * q.x;
    float b = atan(uBend * q.x);
    float cb = cos(b), sb = sin(b);
    q = vec3(q.x - q.z * sb, q.y, zc + q.z * cb);
    n = vec3(n.x * cb - n.z * sb, n.y, n.x * sb + n.z * cb);
    return q;
  }
`;

const bodyVert = /* glsl */ `
  ${SWIM}
  uniform vec3 uCamL;
  attribute vec2 aUV;
  attribute vec2 aFin;
  attribute float aPart;
  varying vec2 vUV;
  varying float vPart;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vObj;
  varying vec3 vRay;
  varying float vRad;
  varying float vSide;
  varying float vNy;
  varying float vDist;
  void main() {
    vec3 p = position;
    vec3 n = normal;
    // flipper flex: slow sculling around the root, stronger toward the tip
    float fu = aFin.x;
    float fl = 0.11 * sin(6.2831853 * uTime / BEAT - 0.9) + 0.05 * sin(uTime * 0.71 + aFin.y);
    p.y += fu * fu * 12.0 * fl;
    p.x += fu * fu * 1.6 * (0.6 * sin(6.2831853 * uTime / BEAT + 0.6));
    vec3 q = swim(p, n, uTime);
    vec4 mv = modelViewMatrix * vec4(q, 1.0);
    vN = normalize(normalMatrix * n);
    vV = normalize(-mv.xyz);
    vDist = -mv.z;
    vUV = aUV;
    vPart = aPart;
    vObj = position;
    vRad = length(position.yz);
    vSide = aFin.y;
    vNy = normal.y;
    // view ray in whale-local space (model is rotation + translation)
    vRay = normalize(q - uCamL);
    gl_Position = projectionMatrix * mv;
  }
`;

const bodyFrag = /* glsl */ `
  uniform float uTime;
  uniform vec3 uViolet;
  uniform vec3 uCyan;
  varying vec2 vUV;
  varying float vPart;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vObj;
  varying vec3 vRay;
  varying float vRad;
  varying float vSide;
  varying float vNy;
  varying float vDist;
  ${NOISE}
  float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
  vec3 nebula(vec3 p) {
    float n1 = fbm(p * 0.21 + vec3(uTime * 0.02, 0.0, uTime * 0.012));
    float n2 = noise(p * 0.3 + 7.3);
    float lane = 1.0 - smoothstep(0.0, 0.3, abs(noise(p * 0.32 + 2.0)));
    vec3 col = mix(uViolet, mix(uCyan, vec3(0.35, 0.45, 1.0), 0.35), smoothstep(-0.25, 0.35, n2));
    float d = smoothstep(-0.05, 0.4, n1) * (1.0 - 0.45 * lane);
    // milky-way band flowing head -> tail along the body's mid plane
    float by = p.y + 0.6 + 0.8 * sin(p.x * 0.17 + 1.0);
    float band = exp(-by * by / 1.6) * smoothstep(-0.2, 0.3, n1 + 0.15) * (1.0 - 0.5 * lane);
    return col * d + mix(vec3(0.72, 0.6, 1.0), uCyan, 0.18) * band * 0.6;
  }
  // a row of photophores at angle th0 along s in [s0,s1], spacing sp (units)
  float row(float s, float tha, float th0, float s0, float s1, float sp, float rad, float seed) {
    float x = s * BLEN_F;
    float id = floor(x / sp);
    float j = h21(vec2(id, seed));
    float cx = (id + 0.5 + (j - 0.5) * 0.35) * sp;
    float dx = x - cx;
    float dy = (tha - th0 - (j - 0.5) * 0.12) * vRad;
    float r = rad * (0.65 + 0.7 * h21(vec2(seed, id)));
    float m = smoothstep(s0, s0 + 0.04, s) * (1.0 - smoothstep(s1 - 0.05, s1, s));
    float d = length(vec2(dx, dy));
    return (smoothstep(r, r * 0.25, d) + 0.25 * smoothstep(r * 3.0, 0.0, d)) * m * step(0.18, j);
  }
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(vV);
    float ndv = abs(dot(N, V));
    float fr = 1.0 - ndv;
    vec3 col = vec3(0.0);

    // ---- deep-space interior: parallax nebula sampled behind the skin ----
    vec3 neb = vec3(0.0);
    neb += nebula(vObj + vRay * 1.2) * 0.55;
    neb += nebula(vObj + vRay * 4.0 + 11.0) * 0.35;
    neb += nebula(vObj + vRay * 8.0 + 23.0) * 0.22;
    float thick = mix(0.55, 1.0, ndv);              // more depth where we look straight in
    float nl = max(neb.r, max(neb.g, neb.b));
    neb *= sqrt(nl) * 2.4;
    col += vec3(0.006, 0.004, 0.016) + min(neb * 0.5 * thick, vec3(0.24));
    // faint top light for form (a distant blue star above)
    col += mix(uViolet, uCyan, 0.4) * 0.03 * max(dot(N, normalize(vec3(0.2, 1.0, 0.3))), 0.0);

    // ---- rim / fresnel: violet back, cyan belly ----
    float belly = smoothstep(0.3, -0.6, vNy);
    vec3 rimC = mix(uViolet, uCyan, belly);
    float plateK = vPart < 0.5 ? 1.0 : (vPart < 1.5 ? 0.45 : 0.7);
    float far = smoothstep(70.0, 200.0, vDist);
    col += rimC * (pow(fr, mix(3.2, 2.2, far)) * mix(2.4, 3.4, far) + pow(fr, 1.4) * 0.12) * plateK;

    float s = vUV.x;
    if (vPart < 0.5) {
      float th = vUV.y;
      float tha = abs(th);                           // 0 top .. pi belly
      // throat grooves (ventral pleats) chin -> navel
      float gm = smoothstep(0.02, 0.07, s) * (1.0 - smoothstep(0.38, 0.5, s)) * smoothstep(1.75, 2.25, tha);
      float gl = abs(fract(th * 34.0 / 6.2831853) - 0.5);
      float groove = smoothstep(0.36, 0.5, gl);
      float shimmer = 0.55 + 0.45 * sin(uTime * 1.3 - s * 26.0);
      col += uCyan * groove * gm * (0.35 + 0.65 * shimmer) * 0.9;
      col += uCyan * gm * 0.03;
      // photophore rows along the flanks (travelling pulse head -> tail)
      float pulse = 0.55 + 0.45 * sin(uTime * 1.6 - s * 15.0);
      float rA = row(s, tha, 1.8, 0.31, 0.9, 1.05, 0.19, 1.0);
      float rB = row(s, tha, 2.35, 0.3, 0.72, 1.35, 0.16, 2.0);
      float rC = row(s, tha, 1.12, 0.36, 0.86, 1.7, 0.17, 3.0);
      col += uCyan * (rA + rB) * (0.9 + 2.0 * pulse);
      col += uViolet * rC * (0.9 + 2.0 * pulse) * 1.1;
      // knobby head tubercles
      vec3 hp = vObj * 1.6;
      vec3 hc = floor(hp);
      float hh = h31(hc);
      vec3 hq = hc + 0.5 + (vec3(h31(hc + 3.1), h31(hc + 5.7), h31(hc + 9.2)) - 0.5) * 0.4;
      float tub = smoothstep(0.22, 0.06, length(hp - hq)) * step(0.45, hh);
      float tm = (1.0 - smoothstep(0.17, 0.22, s)) * smoothstep(0.015, 0.04, s) * (1.0 - smoothstep(1.0, 1.25, tha));
      col += mix(uCyan, vec3(0.8, 0.9, 1.0), 0.4) * tub * tm * 1.6;
      // mouth line
      float sm = clamp(s / 0.235, 0.0, 1.0);
      float thm = 1.57 + 0.12 + 0.42 * sm * sm;
      float mw = abs(tha - thm) * vRad;
      float mm = smoothstep(0.004, 0.02, s) * (1.0 - smoothstep(0.22, 0.24, s));
      col += mix(uViolet, vec3(1.0, 0.85, 1.0), 0.3) * smoothstep(0.09, 0.0, mw) * mm * 1.6;
      // eye: bright cyan with a soft halo
      vec2 ed = vec2((s - 0.252) * BLEN_F, (tha - 1.86) * vRad);
      float el = length(ed);
      col *= smoothstep(0.2, 0.75, el) * 0.8 + 0.2;                  // dark socket
      col += vec3(0.85, 1.0, 1.0) * smoothstep(0.15, 0.04, el) * 9.0;
      col += uViolet * smoothstep(0.08, 0.0, abs(el - 0.27)) * 3.0;
      col += uCyan * smoothstep(1.3, 0.0, el) * 0.35;
      // blowholes
      vec2 bd = vec2((s - 0.2) * BLEN_F, (tha - 0.1) * vRad);
      col += uCyan * smoothstep(0.17, 0.03, length(bd)) * 2.2;
      // dorsal ridge spine line from blowhole to dorsal fin
      float ridge = smoothstep(0.06, 0.0, tha * vRad) * smoothstep(0.22, 0.3, s) * (1.0 - smoothstep(0.62, 0.66, s));
      col += uViolet * ridge * (0.4 + 0.6 * pulse) * 0.9;
      // dorsal fin edge
      col += uViolet * smoothstep(0.62, 0.66, s) * (1.0 - smoothstep(0.66, 0.69, s)) * smoothstep(0.25, 0.0, tha) * 1.0;
    } else if (vPart < 1.5) {
      // pectoral flipper (white in a real humpback -> paler, more luminous here)
      float u = s, v = vUV.y;
      col += mix(uCyan, vec3(0.7, 0.8, 1.0), 0.3) * 0.05;
      float le = smoothstep(0.14, 0.0, v);
      float bumps = pow(abs(sin(u * 3.14159 * 9.0)), 4.0) * smoothstep(0.08, 0.25, u);
      col += uCyan * le * (0.6 + 2.4 * bumps);
      col += uViolet * smoothstep(0.9, 1.0, v) * 0.8;
      col += uCyan * smoothstep(0.88, 1.0, u) * 1.4;
      // finger bones (x-ray): four digits converging to the tip, with joints
      float bones = 0.0;
      for (int k = 0; k < 4; k++) {
        float fk = float(k);
        float bv = mix(0.24 + fk * 0.16, 0.42, u * u);
        float line = smoothstep(0.035, 0.0, abs(v - bv)) * smoothstep(0.03, 0.12, u) * (1.0 - smoothstep(0.85 - fk * 0.07, 0.95 - fk * 0.07, u));
        float joint = smoothstep(0.5, 0.9, sin(u * 34.0 - fk * 1.3));
        bones += line * (0.45 + 0.55 * joint);
      }
      col += mix(uViolet, vec3(0.85, 0.8, 1.0), 0.35) * bones * 0.55;
    } else {
      // flukes
      float u = s * 2.0 - 1.0, v = vUV.y;
      float te = smoothstep(0.8, 1.0, v);
      float pulse = 0.6 + 0.4 * sin(uTime * 2.0 + abs(u) * 8.0);
      col += mix(uViolet, uCyan, abs(u)) * te * 1.3 * pulse;
      col += mix(uCyan, uViolet, 0.3) * smoothstep(0.12, 0.0, v) * 0.6;
      col += mix(uViolet, uCyan, 0.5) * 0.05;
      col += vec3(0.8, 1.0, 1.0) * smoothstep(0.9, 0.99, abs(u)) * 1.2;
      // radial ray veins in the fluke
      float ray = smoothstep(0.9, 1.0, sin(atan(v * 2.6, u * 6.3) * 22.0));
      col += uViolet * ray * 0.18 * (0.3 + v);
      // underside identity pattern
      float pat = smoothstep(0.1, 0.3, noise(vec3(u * 5.0, v * 4.0, 1.0)));
      col += mix(uCyan, vec3(0.9), 0.3) * pat * 0.3 * step(vSide, -0.5) * smoothstep(0.95, 0.6, abs(u));
    }
    gl_FragColor = vec4(col, 1.0);
  }
`.replace(/BLEN_F/g, BLEN.toFixed(1));

const starsVert = /* glsl */ `
  ${SWIM}
  uniform float uH;
  attribute vec4 aG;   // galaxy: radius, angle, height, isGalaxy
  attribute vec3 aC;
  attribute float aS;
  varying vec3 vC;
  varying float vA;
  uniform vec3 uGc, uGe1, uGe2, uGn;
  void main() {
    vec3 p = position;
    if (aG.w > 0.5) {
      float ang = aG.y + uTime * 0.35 / (0.6 + aG.x);
      p = uGc + (uGe1 * cos(ang) + uGe2 * sin(ang)) * aG.x + uGn * aG.z;
    }
    vec3 n = vec3(0.0, 1.0, 0.0);
    vec3 q = swim(p, n, uTime);
    vec4 mv = modelViewMatrix * vec4(q, 1.0);
    float tw = 0.65 + 0.35 * sin(uTime * (1.5 + aS * 3.0) + aS * 91.0);
    vC = aC * tw;
    gl_PointSize = clamp(aS * uH / -mv.z, 1.0, 48.0);
    vA = clamp(aS * uH / -mv.z, 0.0, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;
const ptsFrag = /* glsl */ `
  varying vec3 vC;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = exp(-d * d * 5.0) + 0.4 * exp(-d * d * 40.0);
    gl_FragColor = vec4(vC * a * max(vA, 0.35), 1.0);
  }
`;

const trailVert = /* glsl */ `
  uniform float uTime;
  uniform float uH;
  uniform float uLife;
  uniform float uBend;
  uniform vec3 uFinTip;
  uniform vec3 uViolet, uCyan;
  attribute vec4 aR;
  attribute float aS;
  varying vec3 vC;
  varying float vA;
  const float LOOP = ${LOOP.toFixed(1)};
  const float BEAT = ${BEAT.toFixed(2)};
  vec3 pathP(float ph) { return vec3(${RX.toFixed(1)} * sin(ph), ${HY.toFixed(1)} * sin(2.0 * ph + 0.5) + 2.0 * sin(ph + 1.3), ${RZ.toFixed(1)} * cos(ph)); }
  vec3 pathD(float ph) { return vec3(${RX.toFixed(1)} * cos(ph), ${(2 * HY).toFixed(1)} * cos(2.0 * ph + 0.5) + 2.0 * cos(ph + 1.3), -${RZ.toFixed(1)} * sin(ph)); }
  void main() {
    float life = uLife * (0.55 + 0.45 * aR.y) * (aR.w < 0.86 ? 1.0 : 0.55);
    float age = mod(uTime + aR.x * 97.0, life);
    float tb = uTime - age;
    float ph = tb * 6.2831853 / LOOP;
    vec3 f = normalize(pathD(ph));
    vec3 z = normalize(cross(f, vec3(0.0, 1.0, 0.0)));
    vec3 u = cross(z, f);
    float bk = -0.17 + 0.06 * sin(3.0 * ph);
    vec3 u2 = u * cos(bk) + z * sin(bk);
    vec3 z2 = z * cos(bk) - u * sin(bk);
    vec3 l;
    float w = aR.z * 2.0 - 1.0;
    float beat = sin(6.2831853 * tb / BEAT - 1.08 * 4.6);
    if (aR.w < 0.86) {
      // along the trailing edge of the flukes
      l = vec3(-19.2 - 1.5 * sin(3.14159 * abs(w)) - 0.3 * abs(w) - 0.5 * fract(aR.y * 13.0), (0.18 + 2.0 * pow(smoothstep(0.22, 1.18, 1.08), 1.7)) * beat + 0.3 * w * w, w * 6.4);
    } else {
      // vortex threads off the flipper tips
      l = uFinTip;
      l.z *= (aR.w < 0.93 ? 1.0 : -1.0);
      l += vec3(0.0, 0.0, 0.15 * w);
      w *= 0.25;
    }
    l.z += 0.5 * uBend * l.x * l.x;
    vec3 p = pathP(ph) + f * l.x + u2 * l.y + z2 * l.z;
    // drift: wake widens, slowly curls, sinks a little
    float sw = aR.y * 6.2831853;
    p += z2 * (w * 0.45 * age) + u2 * (sin(age * 0.6 + sw) * 0.35 * age - 0.06 * age * age * 0.1);
    p += vec3(sin(sw * 3.0 + age * 0.4), cos(sw * 5.0 + age * 0.3), sin(sw * 7.0 - age * 0.5)) * 0.22 * age;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float k = age / life;
    float fade = smoothstep(0.0, 0.06, k) * pow(1.0 - k, 1.5);
    float hot = step(0.95, fract(aR.x * 31.0));
    vec3 c = mix(uCyan * 1.7, uViolet * 1.5, smoothstep(0.05, 0.6, k));
    c = mix(c, vec3(1.6, 1.7, 2.0), hot * 0.7);
    float tw = 0.6 + 0.4 * sin(uTime * (3.0 + aR.z * 6.0) + aR.x * 50.0);
    vC = c * fade * tw * (aR.w < 0.86 ? 1.0 : 0.9);
    float size = aS * (1.0 + 0.6 * k) * (1.0 + hot * 1.6);
    gl_PointSize = clamp(size * uH / -mv.z, 1.0, 40.0);
    vA = clamp(size * uH / -mv.z, 0.0, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

/* ------------------------------------------------------------------ */
/*  build                                                              */
/* ------------------------------------------------------------------ */
export function build(q: Q): WorldObj {
  const group = new THREE.Group();
  const whale = new THREE.Group();
  group.add(whale);
  const violet = new THREE.Color('#9e5cff'), cyan = new THREE.Color('#4fdcff');
  const m = q.mobile;

  // ---- geometry: body + 2 flippers + flukes, merged ----
  const body = bodyGeo(m ? 80 : 170, m ? 32 : 64);
  const geos: THREE.BufferGeometry[] = [body];
  for (const side of [1, -1]) {
    const fr = finFrame(side);
    geos.push(...plate(m ? 26 : 56, m ? 6 : 12, (u, v, sd) => finPoint(side, u, v, sd), 1,
      (u, v) => [u, v], (u) => [u, side], fr.n));
  }
  geos.push(...plate(m ? 40 : 90, m ? 7 : 14, (u, v, sd) => flukePoint(u, v, sd), 2,
    (u, v) => [u, v], () => [0, 0], new THREE.Vector3(0, 1, 0)));
  // bottom fluke side marker (aFin.y = -1 on the underside)
  const fg = geos[geos.length - 1];
  const fa = fg.attributes.aFin as THREE.BufferAttribute;
  for (let i = 0; i < fa.count; i++) fa.setY(i, -1);
  const geo = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());

  const bodyMat = new THREE.ShaderMaterial({
    vertexShader: bodyVert, fragmentShader: bodyFrag,
    uniforms: { uTime: { value: 0 }, uBend: { value: BEND }, uViolet: { value: violet }, uCyan: { value: cyan }, uCamL: { value: new THREE.Vector3() } },
  });
  const mesh = new THREE.Mesh(geo, bodyMat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  whale.add(mesh);

  // ---- inner stars + a small spiral galaxy for a heart ----
  const nStars = m ? 1100 : 2600;
  const sp = new Float32Array(nStars * 3), sg = new Float32Array(nStars * 4), sc = new Float32Array(nStars * 3), ss = new Float32Array(nStars);
  const gc = new THREE.Vector3(HEADX - 0.4 * BLEN, -0.4, 0);
  const gn = new THREE.Vector3(0.25, 0.4, 1).normalize();
  const ge1 = new THREE.Vector3(1, 0, 0).sub(gn.clone().multiplyScalar(gn.x)).normalize();
  const ge2 = new THREE.Vector3().crossVectors(gn, ge1).normalize();
  const white = new THREE.Color(1, 0.95, 1);
  const gaussLike = () => (rnd() + rnd() + rnd() - 1.5) * 1.4;
  for (let i = 0; i < nStars; i++) {
    const gal = rnd() < 0.42;
    let c: THREE.Color, br: number, size: number;
    if (gal) {
      const arm = Math.floor(rnd() * 2);
      const r = Math.pow(rnd(), 0.7) * 3.1;
      const ang = arm * Math.PI + Math.log(0.3 + r) * 2.3 + gaussLike() * (0.55 + 0.25 * r) / (0.5 + r);
      const core = r < 0.45;
      sg.set([r, ang, (rnd() - 0.5) * 0.25 * (1.2 - r / 3), 1], i * 4);
      c = core ? new THREE.Color(1, 0.85, 1) : (rnd() < 0.5 ? cyan.clone() : violet.clone()).lerp(white, 0.35);
      br = core ? 0.9 : 0.4 + rnd() * 0.7;
      size = (core ? 0.14 : 0.08) + rnd() * 0.08;
    } else {
      const s = 0.06 + rnd() * 0.86;
      const th = (rnd() * 2 - 1) * Math.PI;
      const k = Math.sqrt(rnd()) * 0.82;
      const p = sectionPoint(s, th, k);
      sp.set([p.x, p.y, p.z], i * 3);
      sg.set([0, 0, 0, 0], i * 4);
      const pick = rnd();
      c = pick < 0.45 ? white.clone() : pick < 0.75 ? cyan.clone() : violet.clone();
      br = 0.25 + Math.pow(rnd(), 4) * 1.6;
      size = 0.06 + Math.pow(rnd(), 3) * 0.16;
    }
    sc.set([c.r * br, c.g * br, c.b * br], i * 3);
    ss[i] = size;
  }
  // a few soft "heart" glow sprites at the core
  for (let i = 0; i < 4; i++) { sg.set([0.04 * i, i * 1.7, 0, 1], i * 4); sc.set([0.28, 0.16, 0.5], i * 3); ss[i] = 1.2 + i * 0.5; }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sGeo.setAttribute('aG', new THREE.BufferAttribute(sg, 4));
  sGeo.setAttribute('aC', new THREE.BufferAttribute(sc, 3));
  sGeo.setAttribute('aS', new THREE.BufferAttribute(ss, 1));
  const starMat = new THREE.ShaderMaterial({
    vertexShader: starsVert, fragmentShader: ptsFrag,
    uniforms: { uTime: { value: 0 }, uBend: { value: BEND }, uH: { value: 400 }, uGc: { value: gc }, uGe1: { value: ge1 }, uGe2: { value: ge2 }, uGn: { value: gn } },
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(sGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = 2;
  whale.add(stars);

  // ---- stardust wake (world space, analytic) ----
  const nTrail = m ? 2600 : 7000;
  const tr = new Float32Array(nTrail * 4), ts = new Float32Array(nTrail), tp = new Float32Array(nTrail * 3);
  for (let i = 0; i < nTrail; i++) {
    tr.set([rnd(), rnd(), rnd(), rnd()], i * 4);
    ts[i] = 0.07 + Math.pow(rnd(), 4) * 0.3;
  }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tp, 3));
  tGeo.setAttribute('aR', new THREE.BufferAttribute(tr, 4));
  tGeo.setAttribute('aS', new THREE.BufferAttribute(ts, 1));
  const tipL = finPoint(1, 1, 0.5, 0);
  const trailMat = new THREE.ShaderMaterial({
    vertexShader: trailVert, fragmentShader: ptsFrag,
    uniforms: {
      uTime: { value: 0 }, uH: { value: 400 }, uLife: { value: m ? 9 : 13 }, uBend: { value: BEND },
      uFinTip: { value: tipL }, uViolet: { value: violet }, uCyan: { value: cyan },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const trail = new THREE.Points(tGeo, trailMat);
  trail.frustumCulled = false;
  trail.renderOrder = 3;
  group.add(trail);

  // ---- motion along the loop ----
  const P = new THREE.Vector3(), D = new THREE.Vector3(), Z = new THREE.Vector3(), U = new THREE.Vector3();
  const U2 = new THREE.Vector3(), Z2 = new THREE.Vector3(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  const place = (t: number) => {
    const ph = (t * Math.PI * 2) / LOOP;
    pathP(ph, P); pathD(ph, D).normalize();
    Z.crossVectors(D, UP).normalize();
    U.crossVectors(Z, D);
    const b = bankA(ph);
    U2.copy(U).multiplyScalar(Math.cos(b)).addScaledVector(Z, Math.sin(b));
    Z2.copy(Z).multiplyScalar(Math.cos(b)).addScaledVector(U, -Math.sin(b));
    M.makeBasis(D, U2, Z2);
    whale.quaternion.setFromRotationMatrix(M);
    whale.position.copy(P);
  };
  place(0);

  const mats = [bodyMat, starMat, trailMat];
  return {
    group,
    mats,
    update: (t: number, _dt: number, cam: THREE.Camera) => {
      place(t);
      whale.updateMatrixWorld(true);
      cam.getWorldPosition(bodyMat.uniforms.uCamL.value);
      whale.worldToLocal(bodyMat.uniforms.uCamL.value);
      const h = (typeof window !== 'undefined' ? window.innerHeight : 720) * 0.5 * q.pr * 2.2;
      starMat.uniforms.uH.value = h;
      trailMat.uniforms.uH.value = h;
    },
  };
}
