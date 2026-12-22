/*
 * Floating islands world: a cluster of procedurally sculpted rock islands drifting in space.
 * Hero island (~22 u wide) with a ruined shrine, a hovering crystal, glowing crystal clusters,
 * a glowing stream feeding a waterfall that dissolves into stardust, plus smaller satellites.
 *
 * Draw calls: rock (all islands, one mesh), crystals, grass (instanced), water/runes,
 * clouds, particles = 6. All island motion is done in vertex shaders through a shared
 * per-island transform uniform array, so everything stays batched.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE } from '../worlds';
import type { Q, WorldObj } from '../worlds';

export const ISLANDS_RADIUS = 45;

const PI = Math.PI;
const HP = PI / 2;
const VIOLET = new THREE.Vector3(0.62, 0.36, 1.0);
const CYAN = new THREE.Vector3(0.31, 0.86, 1.0);

/* ------------------------------------------------------------------ */
/*  deterministic helpers                                              */
/* ------------------------------------------------------------------ */

function mulberry(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R0 = mulberry(9157);
const rr = (a: number, b: number) => a + (b - a) * R0();
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const perm = (() => {
  const r = mulberry(4242);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
  const p = new Uint8Array(512);
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  return p;
})();
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const grad = (h: number, x: number, y: number, z: number) => {
  h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
};
function pn(x: number, y: number, z: number) {
  let X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  x -= X; y -= Y; z -= Z; X &= 255; Y &= 255; Z &= 255;
  const u = fade(x), v = fade(y), w = fade(z), p = perm;
  const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
  return lerp(
    lerp(lerp(grad(p[AA], x, y, z), grad(p[BA], x - 1, y, z), u), lerp(grad(p[AB], x, y - 1, z), grad(p[BB], x - 1, y - 1, z), u), v),
    lerp(lerp(grad(p[AA + 1], x, y, z - 1), grad(p[BA + 1], x - 1, y, z - 1), u), lerp(grad(p[AB + 1], x, y - 1, z - 1), grad(p[BB + 1], x - 1, y - 1, z - 1), u), v),
    w);
}
function fbm(x: number, y: number, z: number, o = 5) {
  let a = 0.5, s = 0;
  for (let i = 0; i < o; i++) { s += a * pn(x, y, z); x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; }
  return s;
}

/* ------------------------------------------------------------------ */
/*  island shape                                                       */
/* ------------------------------------------------------------------ */

interface IslDef { pos: [number, number, number]; R: number; D: number; so: number; det: number; bob: number; yaw: number; pw?: number; lean?: [number, number] }
interface MapOut { x: number; y: number; z: number; zone: number; ao: number }

const DEFS: IslDef[] = [
  { pos: [0, 4, 0], R: 11, D: 19, so: 0.37, det: 50, bob: 0.3, yaw: 0, pw: 0.62, lean: [0.8, -0.5] },
  { pos: [-27.5, 12, -6.6], R: 6.6, D: 12, so: 3.1, det: 30, bob: 0.6, yaw: 1.2, pw: 0.5, lean: [1.6, 0.8] },
  { pos: [25.3, 1, -9.9], R: 7.8, D: 15.5, so: 7.7, det: 34, bob: 0.5, yaw: 2.4, pw: 0.78, lean: [-2.2, 0.6] },
  { pos: [16.5, 15.4, 18.7], R: 4.8, D: 11.5, so: 11.3, det: 24, bob: 0.8, yaw: 0.7, pw: 0.9, lean: [0.4, 1.5] },
  { pos: [-18.7, -4.4, 17.6], R: 5.5, D: 8.5, so: 15.9, det: 26, bob: 0.7, yaw: 4.1, pw: 0.45, lean: [-1.2, -1.0] },
  { pos: [-7.7, 20.9, -24.2], R: 3.8, D: 9, so: 19.2, det: 20, bob: 0.9, yaw: 3.3, pw: 0.7, lean: [1.0, 0.2] },
  { pos: [36.3, 18.7, 6.6], R: 2.9, D: 6.3, so: 23.5, det: 16, bob: 1.0, yaw: 5.0 },
];

class Shape {
  R: number; D: number; so: number; lip: number; pw: number; lx: number; lz: number;
  flat: { x: number; z: number; r: number; h: number } | null = null;
  path: THREE.Vector2[] | null = null;
  constructor(d: IslDef) { this.R = d.R; this.D = d.D; this.so = d.so; this.lip = d.R * 0.05; this.pw = d.pw ?? 0.62; this.lx = d.lean?.[0] ?? 0; this.lz = d.lean?.[1] ?? 0; }
  edgeR(th: number) {
    const c = Math.cos(th), s = Math.sin(th), so = this.so;
    return this.R * (1 + 0.13 * pn(c * 1.2 + so, s * 1.2 - so, so) + 0.06 * pn(c * 3.3 + so * 2, s * 3.3, 4.1 + so));
  }
  pathDist(x: number, z: number) {
    const P = this.path!; let best = 1e9;
    for (let i = 0; i < P.length - 1; i++) {
      const ax = P[i].x, az = P[i].y, bx = P[i + 1].x - ax, bz = P[i + 1].y - az;
      const t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1);
      best = Math.min(best, Math.hypot(x - ax - bx * t, z - az - bz * t));
    }
    return best;
  }
  rawTop(x: number, z: number) {
    const R = this.R, so = this.so, r = Math.hypot(x, z) / R;
    return R * 0.035 * (1 - r * r) + R * 0.06 * fbm(x / R * 1.3 + so, so * 0.3, z / R * 1.3, 4) + 0.1 * pn(x * 0.7, 2.3 + so, z * 0.7);
  }
  topH(x: number, z: number) {
    let h = this.rawTop(x, z);
    if (this.flat) { const f = this.flat; h = lerp(f.h, h, sstep(f.r, f.r + 3.5, Math.hypot(x - f.x, z - f.z))); }
    if (this.path) { const d = this.pathDist(x, z); h -= 0.32 * Math.exp(-(d * d) / 0.5); }
    return h;
  }
  /** surface point at polar coords of the source sphere: th = azimuth, phi = 0 (top centre) .. PI (root tip) */
  map(th: number, phi: number, o: MapOut) {
    const c = Math.cos(th), s = Math.sin(th), re = this.edgeR(th), R = this.R, so = this.so;
    let x: number, y: number, z: number, amp: number, dy = 0, b = 0;
    if (phi <= HP) {
      const a = phi / HP, k = sstep(0.8, 1, a);
      x = re * a * c; z = re * a * s;
      y = this.topH(x, z) - this.lip * k * k;
      o.zone = 1 - a; amp = k;
    } else {
      b = (phi - HP) / HP;
      const yE = this.topH(re * c, re * s) - this.lip;
      y = yE - this.D * (0.78 * b + 0.22 * b * b);
      let prof = Math.pow(1 - b, this.pw) * (1 + 0.07 * Math.sin(Math.min(b * 4.0, PI)));
      const gro = Math.abs(pn(c * 3.4 + so, s * 3.4, y / R * 0.55 + so));
      prof *= 1 - 0.13 * Math.pow(1 - gro, 7) * sstep(0, 0.1, b);
      const fin = 1 - Math.abs(pn(c * 6.5 - so, s * 6.5, y / R * 0.25 + so * 2));
      prof *= 1 + 0.07 * (fin * fin - 0.5) * sstep(0, 0.15, b);
      const st = y / (R * 0.085) + 1.6 * pn(c * 1.5, s * 1.5, so + 3);
      prof *= 1 + 0.04 * (1 - (st - Math.floor(st))) * (1 - b);
      x = re * prof * c + this.lx * b * b; z = re * prof * s + this.lz * b * b;
      o.zone = -b; amp = 1 - 0.55 * b; dy = -0.3 * b;
    }
    const n = fbm(x / R * 1.7 + so, y / R * 1.7, z / R * 1.7 - so, 5);
    const n2 = pn(x * 0.85 + so, y * 0.85, z * 0.85);
    const d = (R * 0.1 * n + 0.18 * n2) * amp;
    const il = 1 / Math.hypot(1, dy);
    o.x = x + c * d * il; o.y = y + dy * d * il; o.z = z + s * d * il;
    o.ao = clamp(0.62 + n * 1.1 + n2 * 0.3, 0.15, 1.0);
  }
  topPoint(th: number, a: number) {
    const re = this.edgeR(th), x = re * a * Math.cos(th), z = re * a * Math.sin(th);
    return new THREE.Vector3(x, this.topH(x, z), z);
  }
}

/* ------------------------------------------------------------------ */
/*  geometry builders                                                  */
/* ------------------------------------------------------------------ */

function tagRock(g: THREE.BufferGeometry, isl: number, kind: number, zone?: number, ao?: number) {
  const n = g.attributes.position.count;
  g.setAttribute('aIsl', new THREE.BufferAttribute(new Float32Array(n).fill(isl), 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
  if (zone !== undefined) g.setAttribute('aZone', new THREE.BufferAttribute(new Float32Array(n).fill(zone), 1));
  if (ao !== undefined) g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(n).fill(ao), 1));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}

function bodyGeo(S: Shape, det: number, isl: number) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, det);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const n = pos.count, zone = new Float32Array(n), ao = new Float32Array(n);
  const o: MapOut = { x: 0, y: 0, z: 0, zone: 0, ao: 0 };
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    S.map(Math.atan2(z, x), Math.acos(clamp(y, -1, 1)), o);
    pos.setXYZ(i, o.x, o.y, o.z); zone[i] = o.zone; ao[i] = o.ao;
  }
  g.setAttribute('aZone', new THREE.BufferAttribute(zone, 1));
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  g.computeVertexNormals();
  return tagRock(g, isl, 0);
}

function stalactite(S: Shape, th: number, b: number, lenMul: number, isl: number, mobile: boolean) {
  const o: MapOut = { x: 0, y: 0, z: 0, zone: 0, ao: 0 };
  S.map(th, HP + b * HP, o);
  const rad = Math.hypot(o.x, o.z);
  const rb = clamp(rad * 0.2, 0.25, S.R * 0.17);
  const L = S.D * rr(0.3, 0.62) * lenMul;
  let g: THREE.BufferGeometry = new THREE.CylinderGeometry(rb, rb * 0.04, L, mobile ? 6 : 8, mobile ? 6 : 10, true);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position as THREE.BufferAttribute;
  const n = p.count, zone = new Float32Array(n), ao = new Float32Array(n);
  const bx = rr(-1, 1), bz = rr(-1, 1), sd = rr(0, 50);
  const k = 0.82, base = new THREE.Vector3(o.x * k, o.y + L * 0.06, o.z * k);
  for (let i = 0; i < n; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = (L / 2 - y) / L;
    const nn = pn(x * 1.4 + sd, y * 0.8, z * 1.4);
    const sc = 1 + 0.4 * nn + 0.15 * Math.sin(t * 19 + sd);
    x *= sc; z *= sc;
    x += bx * t * t * L * 0.16; z += bz * t * t * L * 0.16;
    y -= L / 2;
    p.setXYZ(i, x + base.x, y + base.y, z + base.z);
    zone[i] = -(b + (1 - b) * (0.4 + 0.6 * t)); ao[i] = clamp(0.55 + nn * 0.8 - t * 0.1, 0.2, 1);
  }
  g.setAttribute('aZone', new THREE.BufferAttribute(zone, 1));
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  g.computeVertexNormals();
  return tagRock(g, isl, 0);
}

function boulder(p: THREE.Vector3, r: number, isl: number) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 3);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const pos = g.attributes.position as THREE.BufferAttribute, n = pos.count;
  const zone = new Float32Array(n), ao = new Float32Array(n), sd = rr(0, 100);
  const sx = rr(0.8, 1.3), sy = rr(0.9, 1.5);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const d = 1 + 0.45 * fbm(x * 1.1 + sd, y * 1.1, z * 1.1, 3) + 0.12 * Math.abs(pn(x * 3 + sd, y * 3, z * 3));
    const yy = y > 0 ? y * sy : y * 0.4;
    pos.setXYZ(i, p.x + x * d * r * sx, p.y + yy * d * r, p.z + z * d * r);
    zone[i] = -0.3; ao[i] = clamp(0.45 + y * 0.4 + (d - 1), 0.2, 1);
  }
  g.setAttribute('aZone', new THREE.BufferAttribute(zone, 1));
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  g.computeVertexNormals();
  return tagRock(g, isl, 0);
}

/** ruined shrine on the hero island; returns rock-kind geometries (kind 1 = worked stone) */
function shrine(S: Shape, cx: number, cz: number, yawA: number, isl: number) {
  const out: THREE.BufferGeometry[] = [];
  const h0 = S.flat!.h;
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry); g.translate(x, y, z);
    out.push(tagRock(g, isl, 1, 0.5, 0.8));
  };
  add(new THREE.CylinderGeometry(3.9, 4.25, 0.5, 40, 1), cx, h0 - 0.05, cz);
  add(new THREE.CylinderGeometry(3.1, 3.3, 0.45, 40, 1), cx, h0 + 0.4, cz);
  const top = h0 + 0.62;
  // ring of broken columns
  const hs = [2.6, 1.1, 3.4, 0.7, 2.0, 1.6];
  for (let i = 0; i < 6; i++) {
    const a = yawA + PI / 6 + (i / 6) * PI * 2 + 0.2;
    if (Math.abs(Math.sin(a - yawA)) < 0.35 && Math.cos(a - yawA) > 0) continue; // keep arch opening clear
    const h = hs[i], x = cx + Math.cos(a) * 2.75, z = cz + Math.sin(a) * 2.75;
    add(new THREE.BoxGeometry(0.85, 0.3, 0.85), x, top + 0.15, z, 0, a, 0);
    add(new THREE.CylinderGeometry(0.3, 0.34, h, 12, 1), x, top + 0.3 + h / 2, z, rr(-0.05, 0.05), 0, rr(-0.05, 0.05));
  }
  // arch facing yawA direction
  const ax = Math.cos(yawA + HP), az = Math.sin(yawA + HP);
  const ph = 3.9, ar = 1.75;
  for (const sg of [-1, 1]) {
    const x = cx + ax * ar * sg + Math.cos(yawA) * 2.1, z = cz + az * ar * sg + Math.sin(yawA) * 2.1;
    add(new THREE.BoxGeometry(0.95, 0.35, 0.95), x, top + 0.17, z, 0, -yawA, 0);
    add(new THREE.CylinderGeometry(0.34, 0.38, ph, 12, 1), x, top + 0.35 + ph / 2, z);
    add(new THREE.BoxGeometry(0.85, 0.3, 0.85), x, top + 0.35 + ph + 0.15, z, 0, -yawA, 0);
  }
  const arc = new THREE.TorusGeometry(ar, 0.32, 4, 18, PI * 0.78);
  arc.rotateZ(PI * 0.04);
  add(arc, cx + Math.cos(yawA) * 2.1, top + 0.65 + ph, cz + Math.sin(yawA) * 2.1, 0, -yawA + HP, 0);
  // fallen column pieces
  const f1 = new THREE.CylinderGeometry(0.3, 0.32, 2.2, 12, 1);
  add(f1, cx + Math.cos(yawA + 2.3) * 4.9, h0 + 0.15, cz + Math.sin(yawA + 2.3) * 4.9, HP, yawA + 0.5, 0);
  const f2 = new THREE.CylinderGeometry(0.3, 0.3, 1.1, 12, 1);
  add(f2, cx + Math.cos(yawA + 3.4) * 4.6, h0 + 0.12, cz + Math.sin(yawA + 3.4) * 4.6, HP, yawA - 0.7, 0.2);
  add(new THREE.BoxGeometry(0.8, 0.5, 0.7), cx + Math.cos(yawA - 2.0) * 4.5, h0 + 0.1, cz + Math.sin(yawA - 2.0) * 4.5, 0.2, 0.7, 0.15);
  return { geos: out, top };
}

/* ---------- crystals ---------- */

interface CrystalOpts { isl: number; pos: THREE.Vector3; n: number; h: number; spread: number; col: number; down?: boolean; kind?: number }

function crystalGeo(h: number, r: number) {
  const tipF = 0.38;
  const body = new THREE.CylinderGeometry(r, r * 0.82, h, 6, 1, true); body.translate(0, h / 2, 0);
  const tip = new THREE.ConeGeometry(r, h * tipF, 6, 1, true); tip.translate(0, h + (h * tipF) / 2, 0);
  body.deleteAttribute('uv'); tip.deleteAttribute('uv');
  const g = mergeGeometries([body.toNonIndexed(), tip.toNonIndexed()])!;
  g.deleteAttribute('normal');
  const p = g.attributes.position, n = p.count, hh = new Float32Array(n);
  for (let i = 0; i < n; i++) hh[i] = p.getY(i) / (h * (1 + tipF));
  g.setAttribute('aH', new THREE.BufferAttribute(hh, 1));
  return g;
}

function cluster(o: CrystalOpts, mobile: boolean) {
  const out: THREE.BufferGeometry[] = [];
  const n = mobile ? Math.max(1, Math.ceil(o.n * 0.7)) : o.n;
  for (let i = 0; i < n; i++) {
    const main = i === 0;
    const h = main ? o.h : o.h * rr(0.3, 0.75);
    const r = h * rr(0.12, 0.17);
    const g = crystalGeo(h, r);
    g.translate(0, -h * 0.12, 0);
    const ang = rr(0, PI * 2), tilt = main ? rr(0, 0.12) : rr(0.25, 0.7);
    g.rotateY(rr(0, PI));
    g.applyMatrix4(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)), tilt));
    if (o.down) g.rotateX(PI);
    const off = main ? 0 : o.spread * rr(0.35, 1);
    g.translate(o.pos.x + Math.cos(ang + HP) * off, o.pos.y, o.pos.z + Math.sin(ang + HP) * off);
    const cnt = g.attributes.position.count;
    const col = clamp(o.col + rr(-0.25, 0.25), 0, 1), seed = rr(0, 1);
    g.setAttribute('aIsl', new THREE.BufferAttribute(new Float32Array(cnt).fill(o.isl), 1));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(cnt).fill(col), 1));
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(cnt).fill(o.kind ?? 0), 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(cnt).fill(seed), 1));
    const c3 = new Float32Array(cnt * 3);
    for (let k = 0; k < cnt; k++) { c3[k * 3] = o.pos.x; c3[k * 3 + 1] = o.pos.y; c3[k * 3 + 2] = o.pos.z; }
    g.setAttribute('aC', new THREE.BufferAttribute(c3, 3));
    out.push(g);
  }
  return out;
}

/** double-terminated floating crystal */
function floatingCrystal(isl: number, pos: THREE.Vector3, h: number) {
  const r = h * 0.2;
  const a = crystalGeo(h * 0.5, r); const b = crystalGeo(h * 0.5, r); b.rotateX(PI);
  const out: THREE.BufferGeometry[] = [];
  for (const g of [a, b]) {
    g.translate(pos.x, pos.y, pos.z);
    const cnt = g.attributes.position.count;
    g.setAttribute('aIsl', new THREE.BufferAttribute(new Float32Array(cnt).fill(isl), 1));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(cnt).fill(0.15), 1));
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(cnt).fill(1), 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(cnt).fill(0.3), 1));
    const c3 = new Float32Array(cnt * 3);
    for (let k = 0; k < cnt; k++) { c3[k * 3] = pos.x; c3[k * 3 + 1] = pos.y; c3[k * 3 + 2] = pos.z; }
    g.setAttribute('aC', new THREE.BufferAttribute(c3, 3));
    out.push(g);
  }
  return out;
}

/* ---------- water ribbons (waterfalls, stream, rune disc) ---------- */

interface Fall { isl: number; pts: THREE.Vector3[]; tan: THREE.Vector3[]; wid: number[]; side: THREE.Vector3; lipIdx: number }

function makeFall(S: Shape, isl: number, th: number, width: number, H: number, v0: number, mobile: boolean): Fall {
  const c = Math.cos(th), s = Math.sin(th), out = new THREE.Vector3(c, 0, s), side = new THREE.Vector3(-s, 0, c);
  const pts: THREE.Vector3[] = [], wid: number[] = [];
  const o: MapOut = { x: 0, y: 0, z: 0, zone: 0, ao: 0 };
  const nTop = 6;
  for (let i = 0; i <= nTop; i++) {
    const phi = (0.8 + 0.2 * (i / nTop)) * HP;
    S.map(th, phi, o);
    pts.push(new THREE.Vector3(o.x, o.y + 0.12, o.z).addScaledVector(out, i === nTop ? 0.25 : 0));
    wid.push(width * 0.85);
  }
  const lip = pts[pts.length - 1].clone();
  const g = 9.8 * 0.55, tEnd = Math.sqrt((2 * H) / g), N = mobile ? 22 : 40;
  for (let j = 1; j <= N; j++) {
    const u = j / N, t = tEnd * Math.pow(u, 0.8);
    pts.push(lip.clone().addScaledVector(out, v0 * t).add(new THREE.Vector3(0, -0.5 * g * t * t, 0)));
    wid.push(width * (1 + 1.3 * u * u));
  }
  const tan = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    return b.clone().sub(a).normalize();
  });
  return { isl, pts, tan, wid, side, lipIdx: nTop };
}

function ribbonGeo(f: Fall, kind: number, across: number) {
  const n = f.pts.length, pos: number[] = [], uv: number[] = [], sArr: number[] = [], idx: number[] = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) acc += f.pts[i].distanceTo(f.pts[i - 1]);
    const out = new THREE.Vector3().crossVectors(f.side, f.tan[i]).normalize();
    for (let j = 0; j <= across; j++) {
      const x = j / across - 0.5;
      const p = f.pts[i].clone().addScaledVector(f.side, x * f.wid[i]);
      if (kind === 0) p.addScaledVector(out, (0.25 - x * x) * f.wid[i] * 0.25);
      pos.push(p.x, p.y, p.z); uv.push(j / across, i / (n - 1)); sArr.push(acc);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < across; j++) {
    const a = i * (across + 1) + j, b = a + across + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(sArr, 1));
  g.setIndex(idx);
  const cnt = pos.length / 3;
  g.setAttribute('aIsl', new THREE.BufferAttribute(new Float32Array(cnt).fill(f.isl), 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(cnt).fill(kind), 1));
  return g;
}

/* ------------------------------------------------------------------ */
/*  shaders                                                            */
/* ------------------------------------------------------------------ */

const ISL_GLSL = /* glsl */ `
  uniform mat3 uIslR[8];
  uniform vec3 uIslP[8];
  vec3 islPos(vec3 p, float id) { int i = int(id + 0.5); return uIslR[i] * p + uIslP[i]; }
  vec3 islDir(vec3 n, float id) { int i = int(id + 0.5); return uIslR[i] * n; }
`;

const LIGHT_U = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCamL;
  uniform vec3 uKeyD; uniform vec3 uKeyC;
  uniform vec3 uRimD; uniform vec3 uRimC;
  uniform vec3 uBncD; uniform vec3 uBncC;
  uniform vec3 uPLp[8]; uniform vec3 uPLc[8];
  vec3 pointLights(vec3 P, vec3 N, float wrap) {
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      vec3 d = uPLp[i] - P;
      float dd = dot(d, d);
      float ndl = (dot(N, d * inversesqrt(dd)) + wrap) / (1.0 + wrap);
      acc += uPLc[i] * max(ndl, 0.0) / (1.0 + dd * 0.06);
    }
    return acc;
  }
`;

const rockVert = /* glsl */ `
  ${ISL_GLSL}
  ${LIGHT_U}
  ${NOISE}
  attribute float aIsl; attribute float aZone; attribute float aAO; attribute float aKind;
  varying vec3 vL; varying vec3 vP; varying vec3 vN; varying float vZone; varying float vAO; varying float vKind;
  varying vec3 vLow; varying vec3 vPL;
  void main() {
    vL = position;
    vec3 p = islPos(position, aIsl);
    vN = islDir(normal, aIsl);
    vP = p; vZone = aZone; vAO = aAO; vKind = aKind;
    vLow = vec3(fbm(position * 0.22 + 7.0), fbm(position * 0.6 + 3.0), noise(position * 0.15));
    vPL = pointLights(p, normalize(vN), 0.2);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
  }
`;

const rockFrag = /* glsl */ `
  ${LIGHT_U}
  ${NOISE}
  varying vec3 vL; varying vec3 vP; varying vec3 vN; varying float vZone; varying float vAO; varying float vKind;
  varying vec3 vLow; varying vec3 vPL;
  void main() {
    vec3 Ng = normalize(vN);
    float stone = step(0.5, vKind);
    // ---- bump from procedural height (derivative based) ----
    float hb = noise(vL * vec3(1.2, 2.1, 1.2)) * 0.7 + noise(vL * 3.7) * 0.25;
    hb = mix(hb, hb * 0.2, stone);
    vec3 dpx = dFdx(vP), dpy = dFdy(vP);
    float dhx = dFdx(hb), dhy = dFdy(hb);
    vec3 r1 = cross(dpy, Ng), r2 = cross(Ng, dpx);
    float det = dot(dpx, r1);
    vec3 gr = sign(det) * (dhx * r1 + dhy * r2);
    vec3 N = normalize(abs(det) * Ng - gr * 0.55);

    float n1 = vLow.x;
    float n2 = noise(vL * 1.3);
    float n3 = noise(vL * 6.0);
    // ---- rock albedo: layered sediment, cool grey-violet with warm ochre bands ----
    float strata = sin(vL.y * 2.1 + n1 * 6.0) * 0.5 + 0.5;
    vec3 rockA = vec3(0.22, 0.20, 0.25);
    vec3 rockB = vec3(0.40, 0.30, 0.25);
    vec3 rockC = vec3(0.12, 0.12, 0.16);
    vec3 alb = mix(rockA, rockB, smoothstep(0.55, 0.95, strata) * 0.75);
    alb = mix(alb, rockC, smoothstep(0.1, 0.5, n2) * 0.6);
    alb *= 0.85 + 0.3 * n3;
    float under = smoothstep(-0.05, -0.75, vZone);
    alb *= mix(1.0, 0.75, under);
    // soil band just below the lip
    float soil = (1.0 - smoothstep(0.0, 0.14 + n2 * 0.06, -vZone)) * (1.0 - smoothstep(0.0, 0.06, vZone));
    alb = mix(alb, vec3(0.17, 0.1, 0.07) * (0.7 + 0.6 * n3), soil * 0.9 * (1.0 - stone));
    // moss / grass on upward faces of the top
    float up = Ng.y + n1 * 0.45 + n3 * 0.08;
    float moss = smoothstep(0.58, 0.8, up) * smoothstep(-0.04, 0.07, vZone + n3 * 0.03);
    moss = max(moss, smoothstep(0.75, 0.95, up) * smoothstep(-0.5, -0.1, vZone) * 0.7);
    vec3 mossC = mix(vec3(0.03, 0.15, 0.08), vec3(0.08, 0.32, 0.16), smoothstep(-0.3, 0.4, n2));
    mossC = mix(mossC, vec3(0.2, 0.26, 0.1), smoothstep(0.35, 0.7, n1) * 0.45);
    // worked stone
    vec3 stoneC = vec3(0.34, 0.31, 0.34) * (0.8 + 0.4 * n3) * (0.85 + 0.3 * n2);
    alb = mix(alb, stoneC, stone);
    float sMoss = stone * smoothstep(0.55, 0.9, Ng.y + n2 * 0.6) * 0.8;
    float mpatch = vLow.y;
    mossC *= 0.7 + 0.5 * smoothstep(-0.4, 0.4, mpatch) + 0.2 * n3;
    mossC = mix(mossC, vec3(0.11, 0.09, 0.07), smoothstep(0.25, 0.45, mpatch) * 0.55);
    alb = mix(alb, mossC, max(moss * (1.0 - stone), sMoss));
    float mossy = max(moss * (1.0 - stone), sMoss);

    float ao = mix(vAO, 1.0, stone * 0.6);
    ao *= mix(1.0, 0.65, under * under);

    vec3 V = normalize(uCamL - vP);
    float NdV = max(dot(N, V), 0.0);
    // key (violet), wrapped a little on moss for subsurface softness
    float wrap = mossy * 0.35;
    float kd = max((dot(N, uKeyD) + wrap) / (1.0 + wrap), 0.0);
    vec3 H = normalize(uKeyD + V);
    float spec = pow(max(dot(N, H), 0.0), mix(18.0, 40.0, mossy)) * mix(0.12, 0.05, mossy) * kd;
    vec3 sky = mix(vec3(0.06, 0.05, 0.11), vec3(0.15, 0.13, 0.24), N.y * 0.5 + 0.5);
    vec3 lit = uKeyC * kd + sky * ao + uBncC * max(dot(N, uBncD), 0.0) * ao;
    lit += uRimC * max(dot(N, uRimD), 0.0) * 0.45;
    lit += vPL * mix(0.6, 1.0, ao);
    vec3 col = alb * lit * mix(0.55, 1.0, ao) + uKeyC * spec;
    // cyan rim from behind
    float fr = pow(1.0 - max(dot(Ng, V), 0.0), 3.0);
    col += uRimC * fr * smoothstep(-0.25, 0.7, dot(Ng, uRimD)) * (0.75 + 0.5 * mossy) * (0.4 + 0.6 * ao);
    // glowing mineral veins in the underside
    float veinMask = smoothstep(-0.5, -0.9, vZone) * (1.0 - stone);
    if (veinMask > 0.001) {
      float vn = 1.0 - abs(noise(vL * vec3(0.9, 0.45, 0.9) + vec3(n2 * 0.6)));
      vec3 vc = mix(VIOL, CYN, smoothstep(-0.3, 0.3, vLow.z));
      col += vc * pow(vn, 110.0) * veinMask * (0.6 + 0.3 * sin(uTime * 0.9 + vL.y * 0.4));
    }
    // bioluminescent specks in the moss
    if (mossy > 0.05) {
      float sp = smoothstep(0.66, 0.72, noise(vL * 4.5)) * mossy;
      col += CYN * sp * (0.25 + 0.2 * sin(uTime * 2.0 + vL.x * 3.0));
    }
    // atmospheric depth
    float d = length(uCamL - vP);
    col = mix(col, vec3(0.012, 0.01, 0.03), 1.0 - exp(-d * 0.0035));
    gl_FragColor = vec4(col, 1.0);
  }
`.replace(/VIOL/g, 'vec3(0.62,0.36,1.0)').replace(/CYN/g, 'vec3(0.31,0.86,1.0)');

const crystalVert = /* glsl */ `
  ${ISL_GLSL}
  uniform float uTime;
  attribute float aIsl; attribute float aCol; attribute float aKind; attribute float aSeed; attribute float aH; attribute vec3 aC;
  varying vec3 vP; varying vec3 vN; varying vec3 vL; varying float vCol; varying float vH; varying float vSeed; varying float vKind;
  void main() {
    vec3 p = position; vec3 n = normal;
    if (aKind > 0.5) {
      float a = uTime * 0.35;
      mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a));
      vec3 q = p - aC; q.xz = r * q.xz; n.xz = r * n.xz;
      p = aC + q + vec3(0.0, sin(uTime * 0.8) * 0.25, 0.0);
    }
    vL = p;
    vec3 w = islPos(p, aIsl);
    vP = w; vN = islDir(n, aIsl);
    vCol = aCol; vH = aH; vSeed = aSeed; vKind = aKind;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(w, 1.0);
  }
`;

const crystalFrag = /* glsl */ `
  ${LIGHT_U}
  ${NOISE}
  varying vec3 vP; varying vec3 vN; varying vec3 vL; varying float vCol; varying float vH; varying float vSeed; varying float vKind;
  void main() {
    vec3 N = normalize(vN);
    vec3 V = normalize(uCamL - vP);
    float ndv = abs(dot(N, V));
    vec3 cA = mix(vec3(0.62, 0.36, 1.0), vec3(0.31, 0.86, 1.0), vCol);
    vec3 cHot = mix(cA, vec3(1.0), 0.55);
    // internal cloudy structure with fake parallax
    float inner = fbm(vL * 1.3 - V * 0.9 + vec3(0.0, uTime * 0.05, 0.0)) * 0.5 + 0.5;
    float g = clamp(vH, 0.0, 1.0);
    float pulse = 0.85 + 0.15 * sin(uTime * 1.4 + vSeed * 6.283);
    vec3 col = cA * (0.2 + 1.3 * pow(g, 1.4)) * (0.6 + inner * 0.9);
    col += cA * pow(inner, 3.0) * 1.8 * g;
    col += cHot * pow(1.0 - ndv, 2.5) * (0.9 + 2.4 * g);
    // facet reflections of key and rim
    vec3 Rf = reflect(-V, N);
    col += vec3(0.9, 0.8, 1.0) * pow(max(dot(Rf, uKeyD), 0.0), 30.0) * 2.0;
    col += uRimC * pow(max(dot(Rf, uRimD), 0.0), 12.0) * 1.2;
    col *= pulse * mix(1.0, 1.5, vKind);
    col *= smoothstep(0.0, 0.12, g) * 0.85 + 0.15;
    float d = length(uCamL - vP);
    col = mix(col, vec3(0.012, 0.01, 0.03), 1.0 - exp(-d * 0.0035));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const grassVert = /* glsl */ `
  ${ISL_GLSL}
  uniform float uTime;
  attribute vec3 iPos; attribute vec4 iData;
  varying vec3 vP; varying float vY; varying float vSeed;
  void main() {
    float yaw = iData.y, h = iData.z, sd = iData.w;
    vec3 b = position;
    vec3 lp = vec3(b.x * 0.12 * (1.0 - b.y * 0.7), b.y * h, 0.0);
    float c = cos(yaw), s = sin(yaw);
    lp.xz = mat2(c, -s, s, c) * lp.xz;
    vec3 P = iPos;
    float w = sin(uTime * 1.2 + P.x * 0.35 + P.z * 0.25) * 0.6 + sin(uTime * 2.3 + sd * 6.283) * 0.25;
    vec2 lean = vec2(cos(sd * 40.0), sin(sd * 40.0)) * 0.22 + vec2(0.8, 0.3) * w * 0.25;
    lp.xz += lean * b.y * b.y * h;
    lp.y -= dot(lean, lean) * 0.3 * b.y * b.y * h;
    vec3 wp = islPos(P + lp, iData.x);
    vP = wp; vY = b.y; vSeed = sd;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(wp, 1.0);
  }
`;

const grassFrag = /* glsl */ `
  ${LIGHT_U}
  varying vec3 vP; varying float vY; varying float vSeed;
  void main() {
    vec3 V = normalize(uCamL - vP);
    vec3 base = vec3(0.025, 0.09, 0.05);
    vec3 tip = mix(vec3(0.07, 0.36, 0.17), vec3(0.24, 0.32, 0.1), step(0.82, vSeed));
    vec3 alb = mix(base, tip, smoothstep(0.0, 1.0, vY));
    vec3 N = vec3(0.0, 1.0, 0.0);
    float kd = (dot(N, uKeyD) + 0.4) / 1.4;
    vec3 lit = uKeyC * kd * 0.8 + vec3(0.04, 0.04, 0.08) + pointLights(vP, N, 0.6) * 0.8;
    vec3 col = alb * lit;
    // translucent backlight from the cyan rim and violet key
    float bt = pow(max(dot(-V, uRimD), 0.0), 3.0);
    col += uRimC * bt * vY * vY * 0.22;
    col += uKeyC * pow(max(dot(-V, uKeyD), 0.0), 4.0) * vY * 0.12;
    float d = length(uCamL - vP);
    col = mix(col, vec3(0.012, 0.01, 0.03), 1.0 - exp(-d * 0.0035));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const waterVert = /* glsl */ `
  ${ISL_GLSL}
  attribute float aIsl; attribute float aKind; attribute float aS;
  varying vec2 vUv; varying float vS; varying float vKind; varying vec3 vP;
  void main() {
    vUv = uv; vS = aS; vKind = aKind;
    vec3 w = islPos(position, aIsl);
    vP = w;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(w, 1.0);
  }
`;

const waterFrag = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCamL;
  ${NOISE}
  varying vec2 vUv; varying float vS; varying float vKind; varying vec3 vP;
  const vec3 VIO = vec3(0.62, 0.36, 1.0);
  const vec3 CY = vec3(0.31, 0.86, 1.0);
  void main() {
    vec3 col;
    float t = uTime;
    if (vKind < 0.5) {
      // waterfall sheet
      float x = vUv.x, y = vUv.y;
      float edge = smoothstep(0.0, 0.22, x) * smoothstep(1.0, 0.78, x);
      float s1 = noise(vec3(x * 9.0, vS * 0.16 - t * 1.4, 0.0)) * 0.5 + 0.5;
      float s2 = noise(vec3(x * 26.0, vS * 0.45 - t * 2.6, 3.0)) * 0.5 + 0.5;
      float s3 = noise(vec3(x * 60.0, vS * 1.2 - t * 4.0, 9.0)) * 0.5 + 0.5;
      float body = pow(s1, 2.0) * 0.7 + pow(s2, 3.0) * 0.9 + pow(s3, 5.0) * 0.8;
      float brk = noise(vec3(x * 5.0, vS * 0.22 - t * 1.1, 7.0)) * 0.45;
      float dis = smoothstep(0.25, 0.95, y + brk);
      float a = edge * (1.0 - dis) * (0.35 + body * 1.4);
      col = mix(vec3(0.75, 0.95, 1.05), CY * 1.1, smoothstep(0.05, 0.45, y));
      col = mix(col, VIO * 1.2, smoothstep(0.45, 0.95, y));
      col *= a;
      col += vec3(0.9, 1.0, 1.0) * smoothstep(0.17, 0.12, y) * smoothstep(0.08, 0.13, y) * edge * (0.6 + s3);
    } else if (vKind < 1.5) {
      // glowing stream on the island top
      float x = vUv.x;
      float edge = smoothstep(0.0, 0.3, x) * smoothstep(1.0, 0.7, x);
      float f1 = noise(vec3(x * 4.0, vS * 0.9 - t * 1.2, 1.0)) * 0.5 + 0.5;
      float f2 = noise(vec3(x * 12.0, vS * 2.5 - t * 2.2, 5.0)) * 0.5 + 0.5;
      float a = edge * (0.25 + pow(f1, 2.0) * 0.6 + pow(f2, 4.0) * 1.2);
      col = mix(CY * 0.8, vec3(0.8, 1.0, 1.0), pow(f2, 4.0)) * a * smoothstep(0.0, 0.06, vUv.y);
    } else {
      // rune circle on the shrine plinth
      vec2 q = vUv * 2.0 - 1.0;
      float r = length(q);
      float ang = atan(q.y, q.x);
      float ring1 = smoothstep(0.025, 0.0, abs(r - 0.92));
      float ring2 = smoothstep(0.018, 0.0, abs(r - 0.78));
      float ring3 = smoothstep(0.015, 0.0, abs(r - 0.42));
      float sect = ang * 12.0 / 6.2831853 + t * 0.05;
      float cell = floor(sect);
      float gl = step(0.35, fract(sin(cell * 91.7) * 4375.5)) * smoothstep(0.80, 0.83, r) * smoothstep(0.90, 0.87, r);
      float gx = fract(sect);
      gl *= step(0.15, gx) * step(gx, 0.85);
      float glyph = gl * step(0.5, fract(sin(floor(gx * 5.0) + cell * 13.1 + floor(r * 60.0) * 7.3) * 1913.7));
      float spokes = smoothstep(0.03, 0.0, abs(fract(ang * 6.0 / 6.2831853 - t * 0.02) - 0.5) - 0.47) * smoothstep(0.42, 0.45, r) * smoothstep(0.78, 0.75, r);
      float m = ring1 + ring2 * 0.8 + ring3 * 0.7 + glyph * 0.9 + spokes * 0.5;
      float pulse = 0.75 + 0.25 * sin(t * 1.3);
      col = mix(VIO, CY, smoothstep(0.3, 1.0, r)) * m * 1.3 * pulse * step(r, 1.0);
      col += VIO * 0.08 * smoothstep(1.0, 0.0, r);
    }
    float d = length(uCamL - vP);
    col *= exp(-d * 0.003);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const partVert = /* glsl */ `
  ${ISL_GLSL}
  uniform float uTime; uniform float uPR; uniform vec3 uCamL;
  attribute vec3 aVel; attribute vec4 aSeed; attribute float aIsl;
  varying float vA; varying float vType; varying vec3 vC; varying float vAge;
  void main() {
    float type = aSeed.w, life = aSeed.y;
    float age = fract(uTime / life + aSeed.x);
    float tt = age * life;
    vec3 p = position;
    float size = aSeed.z;
    float alpha;
    if (type < 1.5) {
      float k = 0.55;
      p += aVel * (1.0 - exp(-k * tt)) / k;
      p.y -= 0.35 * tt * tt * (type < 0.5 ? 0.25 : 0.12);
      p += vec3(sin(tt * 0.9 + aSeed.x * 40.0), 0.0, cos(tt * 0.7 + aSeed.x * 23.0)) * tt * 0.35;
      alpha = smoothstep(0.0, 0.08, age) * pow(1.0 - age, 1.4);
      size *= type < 0.5 ? (0.6 + age * 2.2) : (1.0 - age * 0.5);
      vC = type < 0.5 ? mix(vec3(0.6, 0.9, 1.0), vec3(0.62, 0.36, 1.0), age) : mix(vec3(0.31, 0.86, 1.0), vec3(0.75, 0.55, 1.0), fract(aSeed.x * 7.0));
    } else {
      p += vec3(sin(uTime * 0.07 + aSeed.x * 30.0) * 2.5, sin(uTime * 0.05 + aSeed.x * 17.0) * 1.5, cos(uTime * 0.06 + aSeed.x * 11.0) * 2.5);
      alpha = 0.6 + 0.4 * sin(uTime * (1.0 + aSeed.x * 2.0) + aSeed.x * 50.0);
      vC = aVel;
    }
    vec3 w = islPos(p, aIsl);
    vec4 mv = modelViewMatrix * vec4(w, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = -mv.z;
    gl_PointSize = clamp(size * uPR * 300.0 / max(dist, 1.0), 0.0, 90.0 * uPR);
    alpha *= smoothstep(1.0, 6.0, dist);
    // keep sub-pixel points from vanishing: trade size for alpha
    float px = gl_PointSize;
    if (px < 1.5) { alpha *= px / 1.5; gl_PointSize = 1.5; }
    vA = alpha; vType = type; vAge = age;
  }
`;

const partFrag = /* glsl */ `
  varying float vA; varying float vType; varying vec3 vC; varying float vAge;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(q, q);
    if (r2 > 1.0) discard;
    float m;
    vec3 col;
    if (vType < 0.5) { m = exp(-r2 * 3.5) * 0.09; col = vC; }
    else { m = exp(-r2 * 9.0) + exp(-r2 * 40.0) * 1.5; col = vC * 1.6; }
    gl_FragColor = vec4(col * m * vA, 1.0);
  }
`;

const cloudVert = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCamL;
  attribute vec3 aC; attribute vec3 aS;
  varying vec2 vUv; varying float vSeed; varying float vDist; varying float vBright;
  void main() {
    vec3 c = aC + vec3(sin(uTime * 0.03 + aS.z * 6.0) * 3.0, sin(uTime * 0.05 + aS.z * 3.0) * 0.6, cos(uTime * 0.025 + aS.z * 4.0) * 2.0);
    if (position.z < 0.0) c = aC - normalize(vec3(uCamL.x, 0.0, uCamL.z)) * 75.0;
    vec4 mv = modelViewMatrix * vec4(c, 1.0);
    mv.xy += position.xy * aS.xy;
    gl_Position = projectionMatrix * mv;
    vUv = position.xy; vSeed = aS.z; vDist = -mv.z; vBright = position.z;
  }
`;

const cloudFrag = /* glsl */ `
  uniform float uTime;
  ${NOISE}
  varying vec2 vUv; varying float vSeed; varying float vDist; varying float vBright;
  float fbm2(vec3 p) { return noise(p) * 0.62 + noise(p * 2.02) * 0.3 + noise(p * 4.1) * 0.12; }
  void main() {
    vec2 q = vUv;
    float r = length(q);
    if (r > 1.0) discard;
    if (vBright < 0.0) {
      // nebula glow behind the cluster
      vec3 p = vec3(q * 2.2, vSeed * 9.0 + uTime * 0.01);
      float n = noise(p) * 0.75 + noise(p * 2.3) * 0.25;
      float core = exp(-r * r * 3.2);
      vec3 col = mix(vec3(0.62, 0.36, 1.0), vec3(0.31, 0.86, 1.0), smoothstep(-0.3, 0.5, q.x * 0.5 - q.y * 0.4 + n * 0.8));
      col = mix(col, vec3(1.0, 0.55, 0.4), smoothstep(0.25, 0.6, n) * 0.35 * smoothstep(0.0, -0.6, q.y));
      gl_FragColor = vec4(col * (-vBright) * core * (0.3 + 1.4 * smoothstep(-0.2, 0.5, n)), 1.0);
      return;
    }
    vec3 p = vec3(q * vec2(1.4, 2.6) + vec2(uTime * 0.015, 0.0), vSeed * 17.0);
    float n = fbm2(p + vec3(noise(p * 1.7 + 3.0) * 0.8, 0.0, 0.0));
    float m = smoothstep(0.0, 0.45, n + 0.32 - r * 0.55) * smoothstep(1.0, 0.45, r);
    vec3 col = mix(vec3(0.62, 0.36, 1.0), vec3(0.31, 0.86, 1.0), smoothstep(-0.2, 0.4, q.x * 0.6 + n + fract(vSeed * 3.0) - 0.5));
    col = mix(col, vec3(1.0, 0.62, 0.42), step(0.85, fract(vSeed * 7.0)) * 0.5);
    float near = smoothstep(6.0, 22.0, vDist);
    gl_FragColor = vec4(col * m * vBright * near, 1.0);
  }
`;

/* ------------------------------------------------------------------ */
/*  build                                                              */
/* ------------------------------------------------------------------ */

export function build(q: Q): WorldObj {
  const mobile = q.mobile;
  const group = new THREE.Group();
  group.name = 'islands';
  const defs = mobile ? DEFS.slice(0, 6) : DEFS;
  const shapes = defs.map((d) => new Shape(d));
  const hero = shapes[0];

  /* ---- hero layout: shrine plaza + stream path ---- */
  const shrineC = new THREE.Vector2(-1.6, -1.8);
  hero.flat = { x: shrineC.x, z: shrineC.y, r: 4.6, h: hero.rawTop(shrineC.x, shrineC.y) + 0.1 };
  const fallTh = 1.28;
  {
    const re = hero.edgeR(fallTh);
    const end = new THREE.Vector2(Math.cos(fallTh) * re * 0.86, Math.sin(fallTh) * re * 0.86);
    const start = new THREE.Vector2(shrineC.x + 2.6, shrineC.y + 3.6);
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      const p = start.clone().lerp(end, u);
      const perp = new THREE.Vector2(-(end.y - start.y), end.x - start.x).normalize();
      p.addScaledVector(perp, Math.sin(u * PI * 2.2) * 0.9 * Math.sin(u * PI));
      pts.push(p);
    }
    hero.path = pts;
  }

  /* ---- rock: islands, roots, ruins ---- */
  const rockGeos: THREE.BufferGeometry[] = [];
  shapes.forEach((S, i) => {
    const det = Math.round(defs[i].det * (mobile ? 0.5 : 0.75));
    rockGeos.push(bodyGeo(S, det, i));
    const nSt = Math.round((i === 0 ? 11 : 4 + S.R * 0.6) * (mobile ? 0.6 : 1));
    for (let k = 0; k < nSt; k++) {
      const th = (k / nSt) * PI * 2 + rr(-0.3, 0.3);
      rockGeos.push(stalactite(S, th, rr(0.28, 0.62), i === 0 ? 1.0 : 0.85, i, mobile));
    }
  });
  shapes.forEach((S, i) => {
    const nb = Math.round((i === 0 ? 9 : 2 + S.R * 0.4) * (mobile ? 0.5 : 1));
    for (let k = 0; k < nb; k++) {
      const th = rr(0, PI * 2), a = rr(0.2, 0.82);
      const p = S.topPoint(th, a);
      if (i === 0 && (Math.hypot(p.x - shrineC.x, p.z - shrineC.y) < 5 || S.pathDist(p.x, p.z) < 1.4)) continue;
      rockGeos.push(boulder(p, rr(0.35, 1.0) * (i === 0 ? 1.2 : 0.8), i));
      if (R0() < 0.6) rockGeos.push(boulder(p.clone().add(new THREE.Vector3(rr(-1, 1), 0, rr(-1, 1))), rr(0.2, 0.45), i));
    }
  });
  const sh = shrine(hero, shrineC.x, shrineC.y, fallTh - 0.1, 0);
  rockGeos.push(...sh.geos);
  const rockGeo = mergeGeometries(rockGeos)!;
  rockGeos.forEach((g) => g.dispose());

  /* ---- shared uniforms ---- */
  const nIsl = defs.length;
  const islR = { value: Array.from({ length: 8 }, () => new THREE.Matrix3()) };
  const islP = { value: Array.from({ length: 8 }, () => new THREE.Vector3()) };
  const plP = { value: Array.from({ length: 8 }, () => new THREE.Vector3(0, -999, 0)) };
  const plC = { value: Array.from({ length: 8 }, () => new THREE.Vector3()) };
  const camL = { value: new THREE.Vector3(0, 10, 80) };
  const L = {
    uKeyD: { value: new THREE.Vector3(-0.62, 0.6, 0.55).normalize() },
    uKeyC: { value: VIOLET.clone().multiplyScalar(2.6).add(new THREE.Vector3(0.25, 0.2, 0.15)) },
    uRimD: { value: new THREE.Vector3(0.7, 0.3, -1).normalize() },
    uRimC: { value: CYAN.clone().multiplyScalar(1.8) },
    uBncD: { value: new THREE.Vector3(0.35, -1, 0.45).normalize() },
    uBncC: { value: new THREE.Vector3(1.0, 0.5, 0.3).multiplyScalar(1.5) },
  };
  const common = () => ({ uTime: { value: 0 }, uIslR: islR, uIslP: islP, uPLp: plP, uPLc: plC, uCamL: camL, ...L });

  const rockMat = new THREE.ShaderMaterial({ uniforms: common(), vertexShader: rockVert, fragmentShader: rockFrag });
  const rock = new THREE.Mesh(rockGeo, rockMat);
  rock.frustumCulled = false;
  group.add(rock);

  /* ---- crystals ---- */
  const lights: { isl: number; p: THREE.Vector3; c: THREE.Vector3 }[] = [];
  const cGeos: THREE.BufferGeometry[] = [];
  const addCluster = (isl: number, th: number, a: number, n: number, h: number, col: number, light = 0, sp = 1.4) => {
    const S = shapes[isl];
    if (!S) return;
    const p = S.topPoint(th, a);
    cGeos.push(...cluster({ isl, pos: p, n, h, spread: sp, col }, mobile));
    if (light > 0) lights.push({ isl, p: p.clone().add(new THREE.Vector3(0, h * 0.45, 0)), c: (col > 0.5 ? CYAN : VIOLET).clone().multiplyScalar(light) });
  };
  const addHanging = (isl: number, th: number, b: number, n: number, h: number, col: number, light = 0) => {
    const S = shapes[isl];
    if (!S) return;
    const o: MapOut = { x: 0, y: 0, z: 0, zone: 0, ao: 0 };
    S.map(th, HP + b * HP, o);
    const p = new THREE.Vector3(o.x * 0.9, o.y + 0.4, o.z * 0.9);
    cGeos.push(...cluster({ isl, pos: p, n, h, spread: 1.0, col, down: true }, mobile));
    if (light > 0) lights.push({ isl, p: p.clone().add(new THREE.Vector3(o.x * 0.1, -h * 0.5, o.z * 0.1)), c: (col > 0.5 ? CYAN : VIOLET).clone().multiplyScalar(light) });
  };
  // floating shrine crystal
  const fc = new THREE.Vector3(shrineC.x + Math.cos(fallTh - 0.1) * 2.1, sh.top + 2.4, shrineC.y + Math.sin(fallTh - 0.1) * 2.1);
  cGeos.push(...floatingCrystal(0, fc, 2.6));
  lights.push({ isl: 0, p: fc.clone(), c: VIOLET.clone().multiplyScalar(4.5) });
  addCluster(0, 2.6, 0.72, 7, 6.8, 0.2, 5.0, 1.8);
  addCluster(0, -0.75, 0.62, 5, 4.2, 0.85, 3.5);
  addCluster(0, 0.35, 0.5, 3, 2.2, 0.3, 0);
  addHanging(0, 0.9, 0.42, 5, 3.6, 0.9, 3.0);
  addHanging(0, 3.6, 0.5, 4, 2.8, 0.2, 0);
  addCluster(2, 2.1, 0.35, 5, 3.4, 0.15, 3.0);
  addHanging(2, 1.1, 0.5, 4, 2.6, 0.85, 2.2);
  addCluster(1, 0.6, 0.3, 4, 2.6, 0.9, 2.5);
  addCluster(3, 4.0, 0.2, 3, 2.0, 0.2, 0);
  addCluster(4, 1.5, 0.35, 4, 2.2, 0.85, 2.0);
  addHanging(4, 0.6, 0.45, 3, 1.8, 0.2, 0);
  addCluster(5, 0.0, 0.0, 1, 2.8, 0.6, 0);
  addCluster(6, 1.0, 0.2, 2, 1.4, 0.2, 0);
  const crystalGeoAll = mergeGeometries(cGeos)!;
  crystalGeoAll.computeVertexNormals();
  const crystalMat = new THREE.ShaderMaterial({ uniforms: common(), vertexShader: crystalVert, fragmentShader: crystalFrag });
  const crystals = new THREE.Mesh(crystalGeoAll, crystalMat);
  crystals.frustumCulled = false;
  group.add(crystals);

  /* ---- grass (instanced blades) ---- */
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.35, 0.55, 0, 0.35, 0.55, 0, 0, 1, 0], 3));
  blade.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  const gGeo = new THREE.InstancedBufferGeometry();
  gGeo.index = blade.index;
  gGeo.setAttribute('position', blade.attributes.position);
  const iPos: number[] = [], iData: number[] = [];
  const density = mobile ? 6 : 14;
  const avoid: { isl: number; x: number; z: number; r: number }[] = [{ isl: 0, x: shrineC.x, z: shrineC.y, r: 4.3 }];
  shapes.forEach((S, i) => {
    const count = Math.round(PI * S.R * S.R * density);
    for (let k = 0; k < count; k++) {
      const th = rr(0, PI * 2), a = Math.sqrt(R0()) * 0.88;
      const re = S.edgeR(th), x = re * a * Math.cos(th), z = re * a * Math.sin(th);
      if (avoid.some((v) => v.isl === i && Math.hypot(x - v.x, z - v.z) < v.r)) continue;
      if (S.path && S.pathDist(x, z) < 0.75) continue;
      // clumping: reject in noisy bald patches
      if (pn(x * 0.35 + i, 0.5, z * 0.35) > 0.28) continue;
      const kk = sstep(0.8, 1, a);
      const y = S.topH(x, z) - S.lip * kk * kk - 0.05;
      iPos.push(x, y, z);
      iData.push(i, rr(0, PI * 2), rr(0.22, 0.6) * (1 - 0.4 * kk) * (1 + Math.max(0, pn(x * 0.5, 1.7, z * 0.5)) * 1.2), R0());
    }
  });
  gGeo.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(iPos), 3));
  gGeo.setAttribute('iData', new THREE.InstancedBufferAttribute(new Float32Array(iData), 4));
  gGeo.instanceCount = iPos.length / 3;
  const grassMat = new THREE.ShaderMaterial({ uniforms: common(), vertexShader: grassVert, fragmentShader: grassFrag, side: THREE.DoubleSide });
  const grass = new THREE.Mesh(gGeo, grassMat);
  grass.frustumCulled = false;
  group.add(grass);

  /* ---- water: falls, stream, rune disc ---- */
  const falls: Fall[] = [
    makeFall(hero, 0, fallTh, 2.4, 22, 2.6, mobile),
    makeFall(hero, 0, -2.15, 1.6, 17, 2.0, mobile),
    makeFall(hero, 0, 0.12, 1.0, 12, 1.6, mobile),
    makeFall(shapes[2], 2, 0.95, 1.3, 13, 1.8, mobile),
    makeFall(shapes[1], 1, 0.85, 0.9, 10, 1.5, mobile),
  ];
  const wGeos: THREE.BufferGeometry[] = falls.map((f) => ribbonGeo(f, 0, mobile ? 4 : 8));
  // stream following the carved channel
  {
    const P = hero.path!;
    const pts: THREE.Vector3[] = [], wid: number[] = [];
    const n = 48;
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * (P.length - 1), k = Math.min(P.length - 2, Math.floor(u));
      const v = P[k].clone().lerp(P[k + 1], u - k);
      pts.push(new THREE.Vector3(v.x, hero.topH(v.x, v.y) + 0.14, v.y));
      wid.push(0.65 + 0.5 * (i / n));
    }
    // join the stream to the fall's lip run
    const f0 = falls[0];
    for (let i = 1; i <= f0.lipIdx; i++) { pts.push(f0.pts[i].clone()); wid.push(f0.wid[i] * 0.9); }
    const tan = pts.map((p, i) => pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize());
    const sideArr = tan.map((t) => new THREE.Vector3(-t.z, 0, t.x).normalize());
    // ribbonGeo uses a single side vector; build manually for a curved path
    const pos: number[] = [], uv: number[] = [], sA: number[] = [], idx: number[] = [];
    let acc = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) acc += pts[i].distanceTo(pts[i - 1]);
      for (let j = 0; j <= 2; j++) {
        const x = j / 2 - 0.5, p = pts[i].clone().addScaledVector(sideArr[i], x * wid[i]);
        if (j !== 1) p.y = Math.max(p.y, hero.topH(p.x, p.z) + 0.1);
        pos.push(p.x, p.y, p.z); uv.push(j / 2, i / (pts.length - 1)); sA.push(acc);
      }
    }
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 3; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aS', new THREE.Float32BufferAttribute(sA, 1));
    g.setIndex(idx);
    const c = pos.length / 3;
    g.setAttribute('aIsl', new THREE.BufferAttribute(new Float32Array(c).fill(0), 1));
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(c).fill(1), 1));
    wGeos.push(g);
  }
  {
    const g = new THREE.PlaneGeometry(6.0, 6.0);
    g.rotateX(-HP); g.translate(shrineC.x, sh.top + 0.03, shrineC.y);
    const c = g.attributes.position.count;
    g.deleteAttribute('normal');
    g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(c), 1));
    g.setAttribute('aIsl', new THREE.BufferAttribute(new Float32Array(c).fill(0), 1));
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(c).fill(2), 1));
    wGeos.push(g);
  }
  const waterMat = new THREE.ShaderMaterial({
    uniforms: common(), vertexShader: waterVert, fragmentShader: waterFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const water = new THREE.Mesh(mergeGeometries(wGeos)!, waterMat);
  water.frustumCulled = false; water.renderOrder = 2;
  group.add(water);

  /* ---- particles: waterfall mist + stardust, ambient motes ---- */
  {
    const P: number[] = [], Vv: number[] = [], S4: number[] = [], I: number[] = [];
    const perFall = mobile ? 260 : 650;
    falls.forEach((f, fi) => {
      const n = Math.round(perFall * (fi === 0 ? 1.6 : fi < 3 ? 0.9 : 0.7) * (f.wid[0] / 2));
      const N = f.pts.length;
      for (let k = 0; k < n; k++) {
        const type = R0() < 0.4 ? 0 : 1;
        // spawn along the lower part of the sheet, biased to the bottom
        const u = type === 0 ? 0.55 + 0.45 * Math.pow(R0(), 0.5) : 0.35 + 0.65 * Math.pow(R0(), 0.6);
        const fi2 = f.lipIdx + u * (N - 1 - f.lipIdx), i0 = Math.min(N - 2, Math.floor(fi2)), w = fi2 - i0;
        const p = f.pts[i0].clone().lerp(f.pts[i0 + 1], w);
        const wid = lerp(f.wid[i0], f.wid[i0 + 1], w);
        p.addScaledVector(f.side, rr(-0.5, 0.5) * wid);
        const tan = f.tan[i0];
        const sp = type === 0 ? rr(1.0, 2.5) : rr(2.0, 5.5);
        const v = tan.clone().multiplyScalar(sp).add(new THREE.Vector3(rr(-0.6, 0.6), rr(-0.3, 0.4), rr(-0.6, 0.6)));
        P.push(p.x, p.y, p.z); Vv.push(v.x, v.y, v.z); I.push(f.isl);
        S4.push(R0(), type === 0 ? rr(3.5, 6) : rr(4, 8), type === 0 ? rr(2.4, 4.5) : rr(0.05, 0.13), type);
      }
    });
    const nM = mobile ? 500 : 1400;
    const pal = [new THREE.Vector3(0.62, 0.36, 1.0), new THREE.Vector3(0.31, 0.86, 1.0), new THREE.Vector3(0.9, 0.85, 1.0), new THREE.Vector3(1.0, 0.6, 0.35)];
    for (let k = 0; k < nM; k++) {
      const r = 8 + Math.pow(R0(), 0.8) * 40, a = rr(0, PI * 2), y = rr(-22, 26);
      P.push(Math.cos(a) * r, y, Math.sin(a) * r);
      const c = pal[R0() < 0.08 ? 3 : Math.floor(R0() * 3)].clone().multiplyScalar(rr(0.5, 1.4));
      Vv.push(c.x, c.y, c.z); I.push(7);
      S4.push(R0(), 1, rr(0.05, 0.16), 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('aVel', new THREE.Float32BufferAttribute(Vv, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(S4, 4));
    g.setAttribute('aIsl', new THREE.Float32BufferAttribute(I, 1));
    const pm = new THREE.ShaderMaterial({
      uniforms: { ...common(), uPR: { value: q.pr } }, vertexShader: partVert, fragmentShader: partFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(g, pm);
    pts.frustumCulled = false; pts.renderOrder = 3;
    group.add(pts);
  }

  /* ---- cloud wisps ---- */
  {
    const n = mobile ? 8 : 14;
    const pos: number[] = [], C: number[] = [], Sz: number[] = [], idx: number[] = [];
    const quad = (cx: number, cy: number, cz: number, sx: number, sy: number, seed: number, br: number) => {
      const b = pos.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, br); C.push(cx, cy, cz); Sz.push(sx, sy, seed); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + rr(-0.3, 0.3), r = rr(14, 42);
      quad(Math.cos(a) * r, rr(-16, 12), Math.sin(a) * r, rr(14, 26), rr(3.5, 7), R0(), rr(0.09, 0.16));
    }
    // deep haze band far below, the void the waterfalls pour into
    quad(0, -34, 0, 70, 18, 0.37, 0.07);
    quad(10, -46, -10, 90, 22, 0.71, 0.05);
    quad(0, -2, 0, 95, 62, 0.53, -0.26);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 3));
    g.setAttribute('aS', new THREE.Float32BufferAttribute(Sz, 3));
    g.setIndex(idx);
    const cm = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCamL: camL }, vertexShader: cloudVert, fragmentShader: cloudFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const clouds = new THREE.Mesh(g, cm);
    clouds.frustumCulled = false; clouds.renderOrder = 1;
    group.add(clouds);
  }

  const mats = group.children.map((c) => (c as THREE.Mesh).material as THREE.ShaderMaterial);

  /* ---- per-frame island motion ---- */
  const e = new THREE.Euler(), m4 = new THREE.Matrix4(), tmp = new THREE.Vector3(), lp = new THREE.Vector3();
  const pose = (t: number) => {
    for (let i = 0; i < nIsl; i++) {
      const d = defs[i], ph = d.so * 1.7;
      const big = i === 0 ? 0.35 : 1;
      e.set(Math.sin(t * 0.21 + ph) * 0.025 * big, d.yaw + Math.sin(t * 0.05 + ph) * 0.06 * big + (i === 0 ? 0 : t * 0.004), Math.cos(t * 0.17 + ph) * 0.025 * big);
      m4.makeRotationFromEuler(e);
      islR.value[i].setFromMatrix4(m4);
      islP.value[i].set(d.pos[0], d.pos[1] + Math.sin(t * 0.35 + ph) * d.bob, d.pos[2]);
    }
    islR.value[7].identity(); islP.value[7].set(0, 0, 0);
    for (let k = 0; k < 8; k++) {
      const l = lights[k];
      if (!l) { plP.value[k].set(0, -999, 0); plC.value[k].set(0, 0, 0); continue; }
      lp.copy(l.p).applyMatrix3(islR.value[l.isl]).add(islP.value[l.isl]);
      plP.value[k].copy(lp);
      plC.value[k].copy(l.c).multiplyScalar(0.85 + 0.15 * Math.sin(t * 1.4 + k));
    }
  };
  pose(0);

  const update = (t: number, _dt: number, cam: THREE.Camera) => {
    pose(t);
    group.updateWorldMatrix(true, false);
    camL.value.copy(group.worldToLocal(cam.getWorldPosition(tmp)));
  };

  return { group, mats, update };
}
