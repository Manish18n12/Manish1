import * as THREE from 'three';
import { NOISE, FOG, LIGHT, U, rng, clamp, Layout } from '../shared';
import { fbm, vnoise } from '../noise';
import { Inscription, afterSync } from '../text';
import { Frame } from '../rig';
import { Slab } from './stone';
import { arrive, Tick, WorldModule } from './types';
import { LINES, TIMELINE, CHAPTERS } from '../content';

// Chapter I. An archipelago adrift over a sea of cloud, a ringed giant in the sky, water
// falling off the edges into nothing. The chapter is carved into a stele on the largest
// island; the milestones float past on rune stones.

const LAND_VERT = /* glsl */ `
attribute vec4 color4;
varying vec3 vN;
varying vec3 vW;
varying vec4 vC;
void main() {
  vC = color4;
  #ifdef USE_INSTANCING
    mat4 m = modelMatrix * instanceMatrix;
  #else
    mat4 m = modelMatrix;
  #endif
  vec4 w = m * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(m) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const LAND_FRAG = /* glsl */ `
uniform vec3 uCamPos;
uniform float uTime;
varying vec3 vN;
varying vec3 vW;
varying vec4 vC;
${NOISE}
${FOG}
#define RIM_K 0.5
${LIGHT}
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uCamPos - vW);
  vec3 alb = vC.rgb;
  float g = snoise(vW * 0.9) * 0.5 + 0.5;
  float f = snoise(vW * 3.7) * 0.5 + 0.5;
  alb *= 0.86 + 0.18 * g + 0.08 * f;
  // sunlit grass catches a warm sheen, as in a painted sky scene
  float top = smoothstep(0.55, 0.9, n.y) * step(0.5, vC.a);
  vec3 col = shadeAnime(alb, n, v, vC.a);
  col += uKeyColor * top * pow(max(dot(reflect(-uKeyDir, n), v), 0.0), 6.0) * 0.12;
  col = applyFog(col, length(uCamPos - vW));
  gl_FragColor = vec4(col, 1.0);
}`;

export function landMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: LAND_VERT, fragmentShader: LAND_FRAG,
    uniforms: { uCamPos: U.uCamPos, uTime: U.uTime, uFogColor: U.uFogColor, uFogDensity: U.uFogDensity, uKeyDir: U.uKeyDir, uKeyColor: U.uKeyColor, uRimColor: U.uRimColor, uSkyTop: U.uSkyTop, uSkyBottom: U.uSkyBottom },
  });
}

const C = (h: string) => new THREE.Color(h);
const GRASS = [C('#6cc58a'), C('#4fb09a'), C('#8fd47a'), C('#3f9c86')];
const ROCK_TOP = C('#9a8478'), ROCK_MID = C('#6e5a5e'), ROCK_LOW = C('#3a2f44');

/** a floating island: a domed meadow, a grassy lip over the cliff, a long lobed root below */
export function islandGeometry(R: number, H: number, seed: number, seg: number) {
  const rings: { y: number; r: number; kind: 0 | 1 | 2; ao: number }[] = [];
  const topRings = 9, lowRings = Math.round(seg * 0.45);
  for (let i = 0; i <= topRings; i++) {
    const t = i / topRings;
    rings.push({ y: 0.09 * R * (1 - t * t * t), r: t * 0.97, kind: 0, ao: 1 });
  }
  rings.push({ y: -0.05 * R, r: 1.0, kind: 1, ao: 0.9 }); // grass lip
  rings.push({ y: -0.13 * R, r: 0.97, kind: 1, ao: 0.75 });
  for (let i = 1; i <= lowRings; i++) {
    const t = i / lowRings;
    const prof = Math.pow(1 - t, 1.25) * 0.95;
    rings.push({ y: -0.13 * R - t * H, r: Math.max(0.0, prof), kind: 2, ao: 1 - t * 0.6 });
  }
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const radial = seg;
  const col4 = new THREE.Color();
  for (let ri = 0; ri < rings.length; ri++) {
    const g = rings[ri];
    for (let a = 0; a <= radial; a++) {
      const th = (a / radial) * Math.PI * 2;
      const cx = Math.cos(th), sz = Math.sin(th);
      const outline = 0.84 + 0.24 * fbm(cx * 1.2 + seed, sz * 1.2, seed * 0.7, 3);
      let r = g.r * R * outline;
      let y = g.y;
      if (g.kind === 2) {
        // lobes and ridges running down the root
        const lobe = fbm(cx * 3.1 + seed, g.y * 0.22, sz * 3.1, 4);
        r *= 1 + 0.32 * lobe;
        y += 0.07 * H * vnoise(cx * 3 + seed, sz * 3, g.y * 0.5);
      } else if (g.kind === 0) {
        y += 0.22 * fbm(cx * g.r * 2.2 + seed, sz * g.r * 2.2, 1.7, 3) * (0.25 + g.r);
      }
      pos.push(cx * r, y, sz * r);
      if (g.kind === 0) {
        const k = fbm(cx * g.r * 3 + seed, sz * g.r * 3, 4.1, 3) * 0.5 + 0.5;
        const i0 = Math.floor(k * 3.99);
        col4.copy(GRASS[i0]).lerp(GRASS[(i0 + 1) % 4], (k * 4) % 1);
        col.push(col4.r, col4.g, col4.b, 1.0);
      } else if (g.kind === 1) {
        col4.copy(GRASS[3]).multiplyScalar(0.8).lerp(ROCK_TOP, ri === topRings + 2 ? 0.7 : 0.2);
        col.push(col4.r, col4.g, col4.b, g.ao * 0.49 + 0.5);
      } else {
        const t = (-g.y - 0.13 * R) / H;
        const band = 0.86 + 0.14 * Math.sin(g.y * 2.1 + fbm(cx * 2, sz * 2, seed, 2) * 4);
        col4.copy(ROCK_TOP).lerp(ROCK_MID, Math.min(1, t * 1.7)).lerp(ROCK_LOW, Math.max(0, t * 1.5 - 0.5)).multiplyScalar(band);
        col.push(col4.r, col4.g, col4.b, Math.max(0.3, g.ao) * 0.49);
      }
    }
  }
  const row = radial + 1;
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let a = 0; a < radial; a++) {
      const i0 = ri * row + a, i1 = i0 + 1, j0 = i0 + row, j1 = j0 + 1;
      idx.push(i0, j0, i1, i1, j0, j1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color4', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** painted trees: a few soft clusters of foliage on a slim trunk */
function treeGeometry(seed: number) {
  const R = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.06, 0.11, 1.2, 7, 1);
  trunk.translate(0, 0.6, 0);
  paint(trunk, C('#5a4236'), 0.55);
  parts.push(trunk);
  const n = 4 + Math.floor(R() * 2);
  for (let i = 0; i < n; i++) {
    const r = 0.38 + R() * 0.26;
    const b = blob(r, 2, seed + i * 3.3, 0.82, 0.16);
    b.translate((R() - 0.5) * 0.75, 1.15 + R() * 0.55 + (i === 0 ? 0.35 : 0), (R() - 0.5) * 0.75);
    const g = GRASS[Math.floor(R() * 4)].clone().multiplyScalar(0.95);
    paint(b, g, 1.0, 0.18);
    parts.push(b);
  }
  return merge(parts);
}
export function paint(g: THREE.BufferGeometry, c: THREE.Color, ao: number, topLift = 0) {
  const n = g.getAttribute('position').count;
  const p = g.getAttribute('position');
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const lift = topLift ? 1 + topLift * Math.max(0, p.getY(i)) : 1;
    a[i * 4] = c.r * lift; a[i * 4 + 1] = c.g * lift; a[i * 4 + 2] = c.b * lift; a[i * 4 + 3] = ao;
  }
  g.setAttribute('color4', new THREE.BufferAttribute(a, 4));
}
/** merge indexed geometries, keeping smooth normals */
export function merge(list: THREE.BufferGeometry[]) {
  let total = 0, totalIdx = 0;
  for (const g of list) {
    if (!g.index) { const idx = Array.from({ length: g.getAttribute('position').count }, (_, i) => i); g.setIndex(idx); }
    g.computeVertexNormals();
    total += g.getAttribute('position').count; totalIdx += g.index!.count;
  }
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 4);
  const ind = new Uint32Array(totalIdx);
  let o = 0, oi = 0;
  for (const g of list) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color4');
    for (let i = 0; i < p.count; i++) {
      pos[(o + i) * 3] = p.getX(i); pos[(o + i) * 3 + 1] = p.getY(i); pos[(o + i) * 3 + 2] = p.getZ(i);
      nor[(o + i) * 3] = n.getX(i); nor[(o + i) * 3 + 1] = n.getY(i); nor[(o + i) * 3 + 2] = n.getZ(i);
      col[(o + i) * 4] = c.getX(i); col[(o + i) * 4 + 1] = c.getY(i); col[(o + i) * 4 + 2] = c.getZ(i); col[(o + i) * 4 + 3] = c.getW(i);
    }
    const gi = g.index!;
    for (let i = 0; i < gi.count; i++) ind[oi + i] = gi.getX(i) + o;
    o += p.count; oi += gi.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color4', new THREE.BufferAttribute(col, 4));
  out.setIndex(new THREE.BufferAttribute(ind, 1));
  return out;
}
/** smooth blob: an icosphere welded so normals are shared, then pushed around by noise */
function blob(r: number, detail: number, seed: number, squash = 1, amp = 0.18) {
  const g = mergeVerts(new THREE.IcosahedronGeometry(r, detail));
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    const d = 1 + amp * fbm(x * 1.8 / r + seed, y * 1.8 / r, z * 1.8 / r, 3);
    p.setXYZ(k, x * d, y * d * squash, z * d);
  }
  g.computeVertexNormals();
  return g;
}
function mergeVerts(g: THREE.BufferGeometry) {
  // weld duplicate vertices (Icosahedron is non-indexed)
  const p = g.getAttribute('position');
  const map = new Map<string, number>();
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    let j = map.get(key);
    if (j === undefined) { j = pos.length / 3; map.set(key, j); pos.push(p.getX(i), p.getY(i), p.getZ(i)); }
    idx.push(j);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  return out;
}

const FALL_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vW;
void main() {
  vUv = uv;
  vec3 p = position;
  // the sheet bows outward as it leaves the lip
  p.z += pow(1.0 - uv.y, 2.0) * 0.0 + (1.0 - uv.y) * 0.6;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FALL_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uCamPos;
varying vec2 vUv;
varying vec3 vW;
${NOISE}
${FOG}
void main() {
  float x = vUv.x, y = vUv.y;
  float streak = snoise(vec3(x * 14.0, y * 2.0 + uTime * 1.6, 0.0)) * 0.5 + 0.5;
  float streak2 = snoise(vec3(x * 34.0, y * 5.0 + uTime * 2.6, 3.0)) * 0.5 + 0.5;
  float edge = smoothstep(0.0, 0.18, x) * smoothstep(1.0, 0.82, x);
  float fadeDown = smoothstep(0.0, 0.55, y);
  float a = edge * fadeDown * (0.35 + 0.65 * streak) * (0.6 + 0.4 * streak2);
  vec3 c = mix(vec3(0.75, 0.9, 1.1), vec3(1.4, 1.5, 1.6), streak2);
  c = applyFog(c, length(uCamPos - vW));
  gl_FragColor = vec4(c, a * 0.85);
}`;

const CLOUD_VERT = /* glsl */ `
varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const CLOUD_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uCamPos;
uniform float uAlpha;
uniform vec3 uLit;
uniform vec3 uShade;
varying vec3 vW;
${NOISE}
${FOG}
void main() {
  vec2 p = vW.xz * 0.012 + vec2(uTime * 0.004, uTime * 0.002);
  float n = fbm3(vec3(p, 0.0)) * 0.5 + 0.5;
  float n2 = fbm3(vec3(p * 3.1 + 7.0, uTime * 0.01)) * 0.5 + 0.5;
  float dens = smoothstep(0.3, 0.75, n * 0.75 + n2 * 0.35);
  // tops catch the light, valleys sink into violet shade
  vec3 c = mix(uShade, uLit, smoothstep(0.35, 0.95, n2 * 0.6 + n * 0.5));
  float dist = length(uCamPos - vW);
  c = applyFog(c, dist * 0.6);
  float a = dens * uAlpha * smoothstep(1400.0, 300.0, dist);
  gl_FragColor = vec4(c, a);
}`;

const CRYSTAL_FRAG = /* glsl */ `
uniform vec3 uCamPos;
uniform float uTime;
varying vec3 vN;
varying vec3 vW;
varying vec4 vC;
${FOG}
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uCamPos - vW);
  float fr = pow(1.0 - abs(dot(n, v)), 2.0);
  float pulse = 0.8 + 0.2 * sin(uTime * 1.3 + vW.x * 0.7 + vW.y);
  vec3 c = vC.rgb * (0.55 + 1.6 * fr) * pulse;
  c = applyFog(c, length(uCamPos - vW) * 0.85);
  gl_FragColor = vec4(c, 1.0);
}`;

const GIANT_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
varying vec2 vUv;
void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
const GIANT_FRAG = /* glsl */ `
uniform sampler2D tMap;
uniform vec3 uLightDir;
uniform vec3 uCamPos;
uniform vec3 uAtmo;
uniform float uHaze;
uniform float uVis;
varying vec3 vN;
varying vec3 vW;
varying vec2 vUv;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uCamPos - vW);
  vec3 alb = texture2D(tMap, vUv).rgb;
  alb = mix(vec3(0.62, 0.52, 0.66), alb, 0.62) * vec3(1.04, 0.96, 0.98);
  float ndl = dot(n, uLightDir);
  float lit = smoothstep(-0.15, 0.6, ndl);
  vec3 c = alb * (0.04 + 1.15 * lit);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 2.5);
  c += uAtmo * rim * (0.25 + 0.9 * smoothstep(-0.3, 0.5, ndl));
  c = mix(c, uAtmo * 0.35, uHaze);
  gl_FragColor = vec4(c, uVis);
}`;
const RING_FRAG = /* glsl */ `
uniform vec3 uLightDir;
uniform float uHaze;
uniform vec3 uAtmo;
uniform float uVis;
varying vec2 vUv;
varying vec3 vW;
varying vec3 vN;
${NOISE}
void main() {
  float r = vUv.x; // 0 inner .. 1 outer (set by geometry)
  float bands = 0.5 + 0.5 * sin(r * 90.0 + snoise(vec3(r * 30.0, 0.0, 0.0)) * 2.0);
  float gaps = smoothstep(0.08, 0.12, abs(r - 0.42)) * smoothstep(0.02, 0.05, abs(r - 0.7));
  float a = (0.25 + 0.55 * bands) * gaps * smoothstep(0.0, 0.08, r) * smoothstep(1.0, 0.85, r);
  vec3 c = mix(vec3(0.75, 0.68, 0.9), vec3(1.0, 0.92, 0.85), bands) * (0.5 + 0.6 * abs(dot(normalize(vN), uLightDir)));
  c = mix(c, uAtmo * 0.4, uHaze);
  gl_FragColor = vec4(c * 0.9, a * 0.8 * uVis);
}`;

export function buildIslands(o: { layout: Layout; tex: (u: string) => THREE.Texture }): WorldModule {
  const ph = o.layout === 'ph';
  const group = new THREE.Group();
  const R = rng(2023);
  const land = landMaterial();
  const seg = ph ? 40 : 56;

  // ---------------------------------------------------------------- the archipelago
  // positions are around the path the camera takes (z -50 .. -130)
  interface Isle { x: number; y: number; z: number; r: number; h: number; trees: number; fall?: boolean; crystals?: number }
  const isles: Isle[] = [
    { x: -7, y: -7.5, z: -84, r: 11, h: 15, trees: 9, fall: true, crystals: 6 }, // hero, under the stele
    { x: 30, y: -13, z: -134, r: 7.5, h: 10, trees: 5, crystals: 4 },
    { x: 30, y: 2, z: -96, r: 5, h: 8, trees: 4, fall: true },
    { x: -26, y: 5, z: -120, r: 6.5, h: 9, trees: 5, crystals: 3 },
    { x: -16, y: -3, z: -150, r: 9, h: 13, trees: 7, fall: true, crystals: 4 },
    { x: -40, y: -10, z: -70, r: 6, h: 9, trees: 4 },
    { x: 46, y: -12, z: -140, r: 10, h: 14, trees: 6, crystals: 5 },
    { x: 22, y: 16, z: -170, r: 4, h: 6, trees: 3 },
    { x: -14, y: 18, z: -190, r: 5.5, h: 8, trees: 4 },
    { x: 60, y: 8, z: -90, r: 3.5, h: 5, trees: 2 },
    { x: -60, y: 2, z: -150, r: 8, h: 11, trees: 5, crystals: 3 },
    { x: 2, y: -16, z: -128, r: 3.2, h: 4.5, trees: 2 },
  ];
  if (ph) {
    // on a tall screen, stack more land above and below the path, less to the sides
    isles[2].x = 18; isles[2].y = 12; isles[5].x = -16; isles[5].y = -22; isles[9].x = 12; isles[9].y = -20;
  }
  const treeGeo = treeGeometry(5);
  const treeMats: THREE.Matrix4[] = [];
  const crystalMats: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  const falls: THREE.Mesh[] = [];
  const fallMat = new THREE.ShaderMaterial({
    vertexShader: FALL_VERT, fragmentShader: FALL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: U.uTime, uCamPos: U.uCamPos, uFogColor: U.uFogColor, uFogDensity: U.uFogDensity },
  });
  const heroTop = new THREE.Vector3();
  isles.forEach((s, i) => {
    const g = islandGeometry(s.r, s.h, i * 3.7 + 1, i === 0 ? seg + 16 : seg);
    const m = new THREE.Mesh(g, land);
    m.position.set(s.x, s.y, s.z);
    m.rotation.y = R() * Math.PI * 2;
    m.userData.bob = R() * Math.PI * 2;
    group.add(m);
    if (i === 0) heroTop.set(s.x, s.y + 0.2, s.z);
    // trees around the meadow, keeping the middle of the hero island clear for the stele
    for (let k = 0; k < s.trees; k++) {
      const a = i === 0 ? Math.PI * (1.05 + R() * 0.9) : R() * Math.PI * 2;
      const rr = s.r * (i === 0 ? 0.35 + R() * 0.5 : 0.15 + R() * 0.6);
      const sc = (0.5 + R() * 0.45) * (s.r > 6 ? 1.1 : 0.85);
      const mm = new THREE.Matrix4().compose(new THREE.Vector3(s.x + Math.cos(a) * rr, s.y + 0.1, s.z + Math.sin(a) * rr), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * 6, 0)), new THREE.Vector3(sc, sc, sc));
      treeMats.push(mm);
    }
    // glowing crystals pushing out of the rock
    for (let k = 0; k < (s.crystals || 0); k++) {
      const a = R() * Math.PI * 2, t = 0.15 + R() * 0.5;
      const rr = s.r * Math.pow(1 - t, 1.35) * 0.95;
      const p = new THREE.Vector3(s.x + Math.cos(a) * rr, s.y - t * s.h, s.z + Math.sin(a) * rr);
      const dir = new THREE.Vector3(Math.cos(a), -0.4 - R() * 0.6, Math.sin(a)).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const sc = 0.5 + R() * 1.1;
      crystalMats.push({ m: new THREE.Matrix4().compose(p, q, new THREE.Vector3(sc * 0.5, sc * 2.2, sc * 0.5)), c: R() < 0.6 ? new THREE.Color(0.35, 1.6, 2.2) : new THREE.Color(1.5, 0.7, 2.4) });
    }
    if (s.fall) {
      const w = s.r * 0.35, h = s.h * 2.6;
      const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 1, 24), fallMat);
      const a = R() * Math.PI * 2;
      f.position.set(s.x + Math.cos(a) * s.r * 0.86, s.y - h / 2 + 0.2, s.z + Math.sin(a) * s.r * 0.86);
      f.lookAt(new THREE.Vector3(s.x + Math.cos(a) * s.r * 3, s.y - h / 2, s.z + Math.sin(a) * s.r * 3));
      f.renderOrder = 6;
      falls.push(f);
      group.add(f);
    }
  });
  const trees = new THREE.InstancedMesh(treeGeo, land, treeMats.length);
  treeMats.forEach((m, i) => trees.setMatrixAt(i, m));
  trees.frustumCulled = false;
  group.add(trees);
  const crystalGeo = new THREE.OctahedronGeometry(1, 0);
  paint(crystalGeo, new THREE.Color(1, 1, 1), 1);
  const crystalMat = new THREE.ShaderMaterial({ vertexShader: LAND_VERT, fragmentShader: CRYSTAL_FRAG, uniforms: { uCamPos: U.uCamPos, uTime: U.uTime, uFogColor: U.uFogColor, uFogDensity: U.uFogDensity } });
  const crystals = new THREE.InstancedMesh(crystalGeo, crystalMat, Math.max(1, crystalMats.length));
  crystalMats.forEach((c, i) => { crystals.setMatrixAt(i, c.m); crystals.setColorAt(i, c.c); });
  // per-instance colour rides in color4 through a tiny patch: use instanceColor
  crystalMat.onBeforeCompile = () => {};
  crystalMat.vertexShader = LAND_VERT.replace('vC = color4;', '#ifdef USE_INSTANCING_COLOR\n vC = vec4(instanceColor, 1.0);\n #else\n vC = color4;\n #endif');
  crystals.frustumCulled = false;
  group.add(crystals);

  // floating debris: small rocks drifting between the islands
  const debrisGeo = new THREE.IcosahedronGeometry(1, 1);
  const dp = debrisGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < dp.count; k++) { const x = dp.getX(k), y = dp.getY(k), z = dp.getZ(k); const d = 1 + 0.3 * vnoise(x * 2, y * 2, z * 2); dp.setXYZ(k, x * d, y * d * 0.8, z * d); }
  debrisGeo.computeVertexNormals();
  paint(debrisGeo, ROCK_MID.clone(), 0.42);
  const debrisN = ph ? 50 : 90;
  const debris = new THREE.InstancedMesh(debrisGeo, land, debrisN);
  const debrisBase: { p: THREE.Vector3; s: number; r: THREE.Euler; w: number }[] = [];
  for (let k = 0; k < debrisN; k++) {
    const p = new THREE.Vector3((R() - 0.5) * 140, (R() - 0.5) * 50, -50 - R() * 140);
    if (Math.abs(p.x) < 6 && Math.abs(p.y) < 6) p.x += 12; // keep the flight path clear
    debrisBase.push({ p, s: 0.15 + Math.pow(R(), 2) * 1.2, r: new THREE.Euler(R() * 6, R() * 6, R() * 6), w: R() });
  }
  debris.frustumCulled = false;
  group.add(debris);

  // the sea of cloud beneath everything
  const cloudMat = new THREE.ShaderMaterial({
    vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, transparent: true, depthWrite: false,
    uniforms: { uTime: U.uTime, uCamPos: U.uCamPos, uFogColor: U.uFogColor, uFogDensity: U.uFogDensity, uAlpha: { value: 1 }, uLit: { value: new THREE.Color(0.86, 0.66, 0.84) }, uShade: { value: new THREE.Color(0.16, 0.11, 0.34) } },
  });
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000, 1, 1), cloudMat);
  clouds.rotation.x = -Math.PI / 2;
  clouds.position.set(0, -46, -200);
  clouds.renderOrder = 1;
  group.add(clouds);

  // a ringed giant hanging in the sky
  const giantTex = o.tex(`/film/planets/giant_${ph ? 'ph' : 'pc'}.webp`);
  const gU = { uVis: { value: 1 }, tMap: { value: giantTex }, uLightDir: { value: new THREE.Vector3(-0.6, 0.45, 0.65).normalize() }, uCamPos: U.uCamPos, uAtmo: { value: new THREE.Color(0.7, 0.55, 1.2) }, uHaze: { value: 0.32 } };
  const giant = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({ vertexShader: GIANT_VERT, fragmentShader: GIANT_FRAG, uniforms: gU, transparent: true }));
  const ringGeo = new THREE.RingGeometry(1.35, 2.5, 160, 1);
  { const uv = ringGeo.getAttribute('uv') as THREE.BufferAttribute, p = ringGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) { const r = Math.hypot(p.getX(k), p.getY(k)); uv.setXY(k, (r - 1.35) / (2.5 - 1.35), 0); } }
  const ring = new THREE.Mesh(ringGeo, new THREE.ShaderMaterial({ vertexShader: GIANT_VERT, fragmentShader: RING_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: gU }));
  ring.rotation.x = -Math.PI / 2 + 0.32;
  const giantG = new THREE.Group();
  giantG.add(giant, ring);
  giantG.rotation.z = 0.28;
  group.add(giantG);

  // ---------------------------------------------------------------- the stele
  const stele = new Slab(new THREE.Color(1.6, 1.15, 0.6), '#4f4a68', 3, 0.7);
  group.add(stele);
  const avatarTex = o.tex('/avatar.webp');
  const medal = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({ map: avatarTex, transparent: true, toneMapped: false, depthWrite: false }));
  const ringM = new THREE.Mesh(new THREE.RingGeometry(1.02, 1.12, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.3, 0.7), transparent: true, toneMapped: false, depthWrite: false }));
  const ringM2 = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.21, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.4, 2.0), transparent: true, toneMapped: false, depthWrite: false, opacity: 0.8 }));
  face.renderOrder = ringM.renderOrder = ringM2.renderOrder = 11;
  medal.add(face, ringM, ringM2);
  group.add(medal);
  const ch = CHAPTERS[1];
  const S = {
    kicker: new Inscription({ text: `${ch.numeral}  ·  ${ch.world}`, style: 'kicker', size: 1, align: 'center', anchorY: 'top' }),
    title: new Inscription({ text: ch.name, style: 'title', size: 1, align: 'center', anchorY: 'top' }),
    body: new Inscription({ text: LINES.islands, style: 'body', size: 1, align: 'center', anchorY: 'top' }),
  };
  Object.values(S).forEach((t) => group.add(t));

  // ---------------------------------------------------------------- rune stones: milestones
  const events = TIMELINE.filter((t) => !/^Sep 2025/.test(t.when));
  const isletGeo = [0, 1, 2, 3].map((k) => islandGeometry(1, 1.5, 40 + k * 5.1, 30));
  const stones = events.map((e, i) => {
    const slab = new Slab(new THREE.Color(0.5, 1.4, 2.0), '#55506e', 10 + i * 7, 0.5);
    const islet = new THREE.Mesh(isletGeo[i % 4], land);
    group.add(islet);
    slab.userData.islet = islet;
    slab.userData.tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler((R() - 0.5) * 0.06, (i - 1.5) * -0.09 + (R() - 0.5) * 0.08, (R() - 0.5) * 0.05));
    const when = new Inscription({ text: e.when, style: 'carve', size: 1, align: 'center', anchorY: 'top' });
    const what = new Inscription({ text: e.what, style: 'label', size: 1, align: 'center', anchorY: 'top' });
    const where = new Inscription({ text: e.where, style: 'small', size: 1, align: 'center', anchorY: 'top' });
    group.add(slab, when, what, where);
    return { slab, when, what, where, bob: R() * 6 };
  });
  const texts: Inscription[] = [...Object.values(S), ...stones.flatMap((s) => [s.when, s.what, s.where])];

  // ---------------------------------------------------------------- layout, per screen
  let steleBase = new THREE.Vector3();
  const steleQ = new THREE.Quaternion();
  function layout(frames: (id: string) => Frame) {
    const f = frames('stele');
    const D = ph ? 17 : 17.5;
    const u = f.unit(D);
    const k = ph ? clamp(innerWidth / 400, 0.9, 1.15) : clamp(innerHeight / 860, 0.85, 1.3);
    const cx = ph ? 0 : -0.42, cy = ph ? 0.04 : -0.02;
    const W = (ph ? Math.min(innerWidth * 0.74, 340) : 430 * k) * u;
    S.kicker.fontSize = (ph ? 10 : 11) * k * u; S.kicker.maxWidth = W;
    S.title.fontSize = (ph ? 34 : 44) * k * u; S.title.maxWidth = W;
    S.body.fontSize = (ph ? 14.5 : 16) * k * u; S.body.maxWidth = W;
    const medalR = (ph ? 34 : 42) * k * u;
    const gap = (ph ? 12 : 16) * k * u;
    let done = 0;
    const place = () => {
      if (++done < 3) return;
      const hk = S.kicker.bounds(), ht = S.title.bounds(), hb = S.body.bounds();
      const hK = hk[3] - hk[1], hT = ht[3] - ht[1], hB = hb[3] - hb[1];
      const pad = (ph ? 24 : 34) * k * u;
      const total = medalR * 2 + gap * 1.4 + hK + gap * 0.8 + hT + gap + hB;
      const sw = W + pad * 2, sh = total + pad * 2;
      stele.fit(sw, sh);
      const c = f.at(cx, cy, D);
      stele.position.copy(c).addScaledVector(f.fwd, 0.36);
      stele.quaternion.copy(f.quat);
      steleQ.copy(f.quat);
      // stack top-down on the face
      let y = sh / 2 - pad;
      const put = (t: THREE.Object3D, yy: number) => { t.position.copy(c).addScaledVector(f.up, yy).addScaledVector(f.fwd, -0.02); t.quaternion.copy(f.quat); };
      put(medal, y - medalR); medal.scale.setScalar(medalR);
      y -= medalR * 2 + gap * 1.4;
      put(S.kicker, y); y -= hK + gap * 0.8;
      put(S.title, y); y -= hT + gap;
      put(S.body, y);
      // the hero island sits under the stele
      steleBase.copy(c).addScaledVector(f.up, -sh / 2);
      const hero = group.children[0] as THREE.Mesh;
      const back = new THREE.Vector3(f.fwd.x, 0, f.fwd.z).normalize();
      hero.position.copy(steleBase).addScaledVector(back, isles[0].r * 0.78);
      hero.position.y = steleBase.y - 0.35;
      hero.userData.y0 = hero.position.y;
      stele.userData.sh = sh;
    };
    Object.values(S).forEach((t) => { t.sync(); afterSync(t, place); });

    // rune stones
    const g = frames('timeline');
    const Dt = ph ? 15 : 14;
    const ut = g.unit(Dt);
    const sw = (ph ? Math.min(innerWidth * 0.62, 280) : 220 * k) * ut;
    const xs = ph ? [0, 0, 0, 0] : [-0.69, -0.23, 0.23, 0.69];
    const ys = ph ? [0.6, 0.2, -0.2, -0.6] : [0.06, -0.06, 0.08, -0.04];
    stones.forEach((s, i) => {
      s.when.fontSize = (ph ? 20 : 24) * k * ut; s.when.maxWidth = sw * 0.86;
      s.what.fontSize = (ph ? 12.5 : 13.5) * k * ut; s.what.maxWidth = sw * 0.86;
      s.where.fontSize = (ph ? 8.5 : 9.5) * k * ut; s.where.maxWidth = sw * 0.86;
      let n = 0;
      const placeStone = () => {
        if (++n < 3) return;
        const a = s.when.bounds(), b = s.what.bounds(), c2 = s.where.bounds();
        const hA = a[3] - a[1], hB = b[3] - b[1], hC = c2[3] - c2[1];
        const pad = (ph ? 16 : 20) * k * ut, gp = 8 * k * ut;
        const sh = pad * 2 + hA + gp + hB + gp + hC;
        s.slab.fit(sw, sh);
        const c = g.at(xs[i], ys[i], Dt);
        const q = g.quat.clone().multiply(s.slab.userData.tilt);
        s.slab.userData.c = c.clone(); s.slab.userData.q = q;
        s.slab.userData.up = new THREE.Vector3(0, 1, 0).applyQuaternion(q); s.slab.userData.fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
        s.slab.userData.layout = { top: sh / 2 - pad, hA, hB, gp, sh };
        const isl = s.slab.userData.islet as THREE.Mesh;
        if (ph) isl.scale.set(sw * 0.5, sw * 0.1, sw * 0.5); else isl.scale.set(sw * 0.62, sw * 0.62, sw * 0.62);
        isl.userData.drop = sh / 2 + sw * 0.02;
      };
      [s.when, s.what, s.where].forEach((t) => { t.sync(); afterSync(t, placeStone); });
    });

    // the giant, high in the sky of both beats
    const gp = f.at(ph ? 0.4 : 0.74, ph ? 0.66 : 0.56, 420);
    giantG.position.copy(gp);
    giantG.scale.setScalar(ph ? 40 : 50);
  }

  // ---------------------------------------------------------------- per frame
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3();
  const dir4 = new THREE.Vector3();
  return {
    group, texts, clickables: [], layout,
    update(t: Tick) {
      const near = t.cam.position.z < 20 && t.cam.position.z > -330;
      group.visible = near;
      if (!near) return;
      // islands breathe up and down a little
      for (let i = 0; i < isles.length; i++) {
        const m = group.children[i] as THREE.Mesh;
        if (i === 0) continue;
        m.position.y = isles[i].y + Math.sin(t.time * 0.25 + m.userData.bob) * 0.25;
      }
      // debris tumbles
      debrisBase.forEach((d, i) => {
        q4.setFromEuler(new THREE.Euler(d.r.x + t.time * 0.1 * d.w, d.r.y + t.time * 0.07, d.r.z));
        v4.copy(d.p); v4.y += Math.sin(t.time * 0.3 + d.w * 10) * 0.4;
        m4.compose(v4, q4, s4.setScalar(d.s));
        debris.setMatrixAt(i, m4);
      });
      debris.instanceMatrix.needsUpdate = true;
      // the stele's words write themselves as the camera arrives
      const r1 = t.rel('stele');
      const a = arrive(r1);
      stele.runes = a;
      (face.material as THREE.MeshBasicMaterial).opacity = arrive(r1, 0.0);
      (ringM.material as THREE.MeshBasicMaterial).opacity = arrive(r1, 0.0);
      (ringM2.material as THREE.MeshBasicMaterial).opacity = arrive(r1, 0.05) * 0.8;
      medal.rotation.z = 0;
      ringM2.rotation.z = t.time * 0.2;
      S.kicker.reveal = arrive(r1, 0.05);
      S.title.reveal = arrive(r1, 0.12);
      S.body.reveal = arrive(r1, 0.2);
      // rune stones bob gently and write their dates as we come close
      const r2 = t.rel('timeline');
      stones.forEach((s, i) => {
        const L = s.slab.userData.layout;
        if (!L) return;
        const c: THREE.Vector3 = s.slab.userData.c, up: THREE.Vector3 = s.slab.userData.up, fw: THREE.Vector3 = s.slab.userData.fwd;
        const bob = Math.sin(t.time * 0.6 + s.bob) * 0.12;
        const base = v4.copy(c).addScaledVector(up, bob);
        const isl = s.slab.userData.islet as THREE.Mesh;
        isl.position.copy(base).addScaledVector(up, -isl.userData.drop).addScaledVector(fw, 0.26);
        s.slab.position.copy(base).addScaledVector(fw, 0.26);
        s.slab.quaternion.copy(s.slab.userData.q);
        const put = (o: THREE.Object3D, y: number) => { o.position.copy(base).addScaledVector(up, y).addScaledVector(fw, -0.02); o.quaternion.copy(s.slab.userData.q); };
        let y = L.top;
        put(s.when, y); y -= L.hA + L.gp;
        put(s.what, y); y -= L.hB + L.gp;
        put(s.where, y);
        const ai = arrive(r2, i * 0.07);
        s.slab.runes = ai;
        s.when.reveal = ai; s.what.reveal = arrive(r2, i * 0.07 + 0.05); s.where.reveal = arrive(r2, i * 0.07 + 0.1);
      });
      // the cloud sea fades away once we have left the islands
      cloudMat.uniforms.uAlpha.value = clamp(1 - (-t.cam.position.z - 170) / 120, 0, 1);
      giantG.rotation.y = t.time * 0.01;
      const gv = clamp((t.cam.position.z + 185) / 35, 0, 1);
      gU.uVis.value = gv;
      giantG.visible = gv > 0.002;
      void dir4; void steleBase; void steleQ; void heroTop;
    },
  };
}
