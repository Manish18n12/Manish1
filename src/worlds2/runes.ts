import * as THREE from 'three';
import type { Q, WorldObj } from '../worlds';

/*
 * SKILLS world: a faceted crystal core inside six tilted, counter-rotating magic circles
 * (AI, Languages, Backend, Frontend, Data, Cloud). Runes are drawn procedurally in a
 * fragment shader on flat ring meshes (polar coordinates, analytic AA via fwidth).
 * setGroup(i) eases the active circle bright / thick / camera-facing over 0.6 s.
 */

export interface RunesObj extends WorldObj { setGroup: (i: number) => void }

const VIOLET = new THREE.Color('#9e5cff');
const CYAN = new THREE.Color('#4fdcff');
const GOLD = new THREE.Color('#ffc46b');
const EASE = 0.6;

// per circle: radius, tilt (x, y, z euler, ring plane starts in XY facing +Z), spin, style, colour order
const RINGS = [
  { r: 8.0, tilt: [0.95, 0.30, 0.2], spin: 0.16, style: 0, swap: false },
  { r: 11.6, tilt: [-0.45, 0.85, -0.4], spin: -0.11, style: 1, swap: true },
  { r: 15.2, tilt: [0.40, -0.62, 0.9], spin: 0.085, style: 2, swap: false },
  { r: 18.8, tilt: [-0.80, -0.22, 1.7], spin: -0.065, style: 0, swap: true },
  { r: 22.4, tilt: [0.62, 0.48, 2.4], spin: 0.05, style: 1, swap: false },
  { r: 26.0, tilt: [-0.28, -0.40, 3.1], spin: -0.04, style: 2, swap: true },
];

const v3 = (c: THREE.Color) => new THREE.Vector3(c.r, c.g, c.b);

/* ------------------------------------------------------------------ */
/*  Magic circle shader                                                */
/* ------------------------------------------------------------------ */

const ringVert = /* glsl */ `
  varying vec2 vP;
  void main() {
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ringFrag = (mobile: boolean) => /* glsl */ `
  #define TAU 6.28318530718
  ${mobile ? '#define MOBILE' : ''}
  uniform float uTime, uActive, uR, uW, uSeed, uScroll, uStyle, uDir, uSweep;
  uniform vec3 uColA, uColB, uGold;
  varying vec2 vP;

  float hsh(float n) { return fract(sin(n * 91.345 + uSeed * 17.13) * 47453.5453); }
  float sdSeg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
  }
  // box-filtered coverage of a line of half width hw at distance d; px = pixel footprint
  float cov(float d, float hw, float px) {
    float w = max(hw, px * 0.5);
    return clamp((w - abs(d)) / px + 0.5, 0.0, 1.0) * min(1.0, hw / (px * 0.5));
  }

  void main() {
    float r = length(vP);
    float ang = atan(vP.y, vP.x) / TAU;            // -0.5 .. 0.5
    float px = max(length(fwidth(vP)) * 0.75, 1e-4);
    float act = uActive;
    float wm = mix(1.0, 1.5, act);                 // active circle lines thicken

    float L = 0.0;   // main colour lines
    float H = 0.0;   // hot rune strokes
    float G = 0.0;   // gold accents

    // ---- concentric structure ----
    float rO1 = uR + uW * 0.96, rO2 = uR + uW * 0.74;
    float rI1 = uR - uW * 0.46, rI2 = uR - uW * 0.90;
    float rB = (rO2 + rI1) * 0.5, hG = (rO2 - rI1) * 0.5 * 0.74;
    L += cov(r - rO1, 0.028 * wm, px) * 0.8;
    L += cov(r - rO2, 0.06 * wm, px);
    L += cov(r - rI1, 0.05 * wm, px);
    // dashed innermost line
    float nd = floor(TAU * rI2 / 0.55);
    float dash = step(0.35, fract(ang * nd));
    L += cov(r - rI2, 0.03 * wm, px) * dash * 0.7;

    // ---- ticks between the two outer lines ----
    float nt = floor(TAU * rO2 / 0.32 / 5.0) * 5.0;
    float tu = ang * nt;
    float tid = floor(tu);
    float td = (fract(tu) - 0.5) * TAU * r / nt;
    float major = step(0.5, 1.0 - step(0.5, mod(tid, 5.0)));  // every 5th tick
    float tIn = smoothstep(rO2 - px, rO2 + px, r) * (1.0 - smoothstep(mix(rO1 - uW * 0.08, rO1 + uW * 0.16, major) - px, mix(rO1 - uW * 0.08, rO1 + uW * 0.16, major) + px, r));
    float tick = cov(td, mix(0.018, 0.035, major) * wm, px) * tIn;
    L += tick * mix(0.55, 0.9, major);
    G += tick * major * 0.25 * act;

    // ---- rune band ----
    float N = floor(TAU * rB / (hG * 1.9));
    float u = fract(ang + uScroll) * N;
    float id = mod(floor(u), N);
    float cl = TAU * rB / N;
    vec2 q = vec2((fract(u) - 0.5) * cl * (r / rB), r - rB);
    if (abs(q.y) < hG + 0.2) {
      float seal = step(0.5, 1.0 - step(0.5, mod(id, floor(N / 6.0))));
      float dm = 1e5;
      if (seal > 0.5) {
        // seal node: circle, inner dot, crossbar (gold accent)
        float c = abs(length(q) - hG * 0.95);
        float c2 = length(q) - hG * 0.22;
        float sd = min(c, max(c2, 0.0));
        G += cov(sd, 0.045 * wm, px) * 1.1 * act;
        L += cov(sd, 0.045 * wm, px) * (0.75 - 0.45 * act);
      } else {
        vec2 gs = vec2(cl * 0.27, hG * 0.92);
        float b = id * 23.0;
        #define S(k, ax, ay, bx, by, pr) if (hsh(b + k) < pr) dm = min(dm, sdSeg(q, vec2(ax, ay) * gs, vec2(bx, by) * gs));
        // stave (most runes have one)
        S(0.0, 0.0, -1.0, 0.0, 1.0, 0.72)
        S(1.0, -1.0, -1.0, -1.0, 1.0, 0.28)
        S(2.0, 1.0, -1.0, 1.0, 1.0, 0.28)
        S(3.0, -1.0, 1.0, 0.0, 1.0, 0.30)
        S(4.0, 0.0, 1.0, 1.0, 1.0, 0.30)
        S(5.0, -1.0, 0.0, 0.0, 0.0, 0.26)
        S(6.0, 0.0, 0.0, 1.0, 0.0, 0.26)
        S(7.0, -1.0, -1.0, 0.0, -1.0, 0.22)
        S(8.0, 0.0, -1.0, 1.0, -1.0, 0.22)
        S(9.0, 0.0, 1.0, 1.0, 0.0, 0.30)
        S(10.0, 0.0, 0.0, 1.0, -1.0, 0.26)
        S(11.0, -1.0, 1.0, 0.0, 0.0, 0.24)
        #ifndef MOBILE
        S(12.0, 0.0, 0.0, -1.0, -1.0, 0.24)
        S(13.0, -1.0, 0.0, 0.0, 1.0, 0.18)
        S(14.0, 0.0, -1.0, 1.0, 0.0, 0.18)
        S(15.0, -1.0, 0.0, 0.0, -1.0, 0.16)
        S(16.0, -1.0, -1.0, -1.0, 0.0, 0.14)
        S(17.0, 1.0, 0.0, 1.0, 1.0, 0.14)
        if (hsh(b + 18.0) < 0.12) dm = min(dm, abs(length(q - vec2(0.0, 0.45) * gs) - gs.x * 0.55));
        #endif
        float blink = 0.75 + 0.25 * sin(uTime * (1.5 + 2.0 * act) + id * 1.7);
        // ignition sweep: runes light up cell by cell while the circle activates
        float ign = smoothstep(0.0, 0.08, uSweep * 1.1 - id / N);
        H += cov(dm, 0.042 * wm, px) * blink * mix(0.3, 1.0, ign) * (1.0 + 1.5 * ign * (1.0 - uSweep));
      }
    }

    // ---- inner geometric band (style dependent) ----
    float bh = (rI1 - rI2) * 0.5, bc = (rI1 + rI2) * 0.5;
    if (abs(r - bc) < bh + 0.15) {
      float nz = floor(TAU * bc / (bh * (uStyle > 1.5 ? 4.6 : uStyle > 0.5 ? 2.6 : 4.2)));
      float zu = fract(ang * uDir + uScroll * 0.5) * nz;
      float zl = TAU * bc / nz;
      vec2 z = vec2((fract(zu) - 0.5) * zl * (r / bc), r - bc);
      float dz;
      if (uStyle < 0.5) {
        // crown zigzag
        dz = min(sdSeg(z, vec2(-0.5 * zl, -bh * 0.8), vec2(0.0, bh * 0.8)), sdSeg(z, vec2(0.0, bh * 0.8), vec2(0.5 * zl, -bh * 0.8)));
      } else if (uStyle < 1.5) {
        // chain of interlocking circles
        dz = abs(length(z) - bh * 0.78);
        dz = min(dz, abs(length(z - vec2(0.5 * zl, 0.0)) - bh * 0.78));
      } else {
        // diamond lattice (two zigzags in counter phase)
        float d1 = min(sdSeg(z, vec2(-0.5 * zl, -bh * 0.8), vec2(0.0, bh * 0.8)), sdSeg(z, vec2(0.0, bh * 0.8), vec2(0.5 * zl, -bh * 0.8)));
        float d2 = min(sdSeg(z, vec2(-0.5 * zl, bh * 0.8), vec2(0.0, -bh * 0.8)), sdSeg(z, vec2(0.0, -bh * 0.8), vec2(0.5 * zl, bh * 0.8)));
        dz = min(d1, d2);
        dz = min(dz, length(z - vec2(0.5 * zl, 0.0)) - 0.06);
      }
      L += cov(dz, 0.026 * wm, px) * 0.55;
    }

    // ---- energy pulse travelling around the active circle ----
    float pa = fract(ang - uTime * 0.07 * uDir);
    float pulse = pow(0.5 + 0.5 * cos(TAU * pa), 30.0);
    float pulse2 = pow(0.5 + 0.5 * cos(TAU * (pa + 0.5)), 30.0);
    float pp = (pulse + pulse2) * act;

    vec3 base = mix(uColA, uColB, smoothstep(uR - uW, uR + uW, r));
    float I = mix(0.25, 1.0, act);
    vec3 col = base * L * 1.55 * (1.0 + 1.6 * pp);
    col += mix(base, vec3(0.9, 0.85, 1.0), 0.25 + 0.35 * act) * H * 1.9 * (1.0 + 1.3 * pp);
    col += uGold * G * 1.6;
    col *= I;
    // faint light haze hugging the circle
    float haze = exp(-pow((r - uR) / (uW * 0.9), 2.0));
    col += base * haze * (0.012 + 0.05 * act + 0.12 * pp);
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ------------------------------------------------------------------ */
/*  Crystal shader: flat facets, fresnel, dispersive fake refraction   */
/* ------------------------------------------------------------------ */

const crystalVert = /* glsl */ `
  attribute vec3 aBary;
  varying vec3 vWp, vWn, vBary, vCen;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWp = wp.xyz;
    vWn = normalize(mat3(modelMatrix) * normal);
    vBary = aBary;
    vCen = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const crystalFrag = (mobile: boolean) => /* glsl */ `
  ${mobile ? '#define MOBILE' : ''}
  #define ND 14
  uniform float uTime, uPulse;
  uniform vec3 uViolet, uCyan, uGold;
  uniform mat3 uObj;          // world -> crystal object rotation
  uniform vec3 uDirs[ND];     // virtual back-facet normals (object space)
  varying vec3 vWp, vWn, vBary, vCen;

  vec3 env(vec3 d) {
    // dark studio: violet/cyan gradient, two sharp softboxes, a coloured band (the circles' light)
    vec3 c = mix(uViolet * 0.04, uCyan * 0.05, smoothstep(-0.7, 0.7, d.y));
    c += vec3(1.0, 0.96, 1.0) * smoothstep(0.975, 0.99, dot(d, normalize(vec3(0.55, 0.75, 0.45)))) * 2.6;
    c += uCyan * smoothstep(0.955, 0.985, dot(d, normalize(vec3(-0.7, 0.25, 0.6)))) * 1.4;
    c += uViolet * exp(-d.y * d.y * 30.0) * 0.35;
    return c;
  }

  // distance from a ray (origin o relative to centre = -oc, dir T) to the crystal centre
  float coreGlow(vec3 T, vec3 oc) {
    float t = max(dot(oc, T), 0.0);
    float d = length(oc - T * t);
    return exp(-d * d * 2.2) * 1.6 + exp(-d * 1.8) * 0.18;
  }

  void main() {
    vec3 N = normalize(vWn);
    vec3 V = normalize(cameraPosition - vWp);
    if (dot(N, V) < 0.0) N = -N;
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float F = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
    vec3 R = reflect(-V, N);
    vec3 oc = vCen - vWp;
    float pulse = 0.85 + 0.15 * sin(uTime * 1.7) + uPulse;

    // strong (gem-like) bending so every facet sees a different part of the core
    vec3 T = normalize(refract(-V, N, 1.0 / 1.9) - N * 0.35);
    #ifdef MOBILE
      vec3 glow = vec3(coreGlow(T, oc));
    #else
      vec3 Tr = normalize(refract(-V, N, 1.0 / 1.84) - N * 0.33);
      vec3 Tb = normalize(refract(-V, N, 1.0 / 1.97) - N * 0.38);
      vec3 glow = vec3(coreGlow(Tr, oc), coreGlow(T, oc), coreGlow(Tb, oc));
    #endif

    // back facets seen through the gem: nearest of ND normals to the refracted ray
    vec3 To = uObj * T;
    float b1 = -2.0, b2 = -2.0; float id = 0.0;
    #ifdef MOBILE
    for (int i = 0; i < 8; i++) {
    #else
    for (int i = 0; i < ND; i++) {
    #endif
      float d = dot(To, uDirs[i]);
      if (d > b1) { b2 = b1; b1 = d; id = float(i); } else if (d > b2) { b2 = d; }
    }
    float hs = fract(sin(id * 12.9898 + 4.1) * 43758.5453);
    float ie = b1 - b2;
    float innerEdge = 1.0 - smoothstep(0.0, max(fwidth(ie) * 2.2, 0.006), ie);
    float hs2 = fract(hs * 7.31 + 0.17);
    vec3 cellCol = hs < 0.45 ? mix(vec3(0.16, 0.10, 0.55), uViolet, hs / 0.45) : mix(uViolet, uCyan, (hs - 0.45) / 0.55);
    float cellLit = hs2 * hs2;

    vec3 coreCol = mix(uViolet, vec3(1.0, 0.92, 1.0), 0.5);
    vec3 body = cellCol * (0.04 + 0.2 * cellLit);
    body += glow * mix(coreCol, cellCol, 0.45) * (0.3 + 1.4 * cellLit) * pulse;
    body += mix(uCyan, vec3(1.0), 0.6) * innerEdge * (0.18 + 0.9 * glow.g);
    body += env(T) * 0.3;

    vec3 refl = env(R);
    float spec = pow(max(dot(R, normalize(vec3(0.55, 0.75, 0.45))), 0.0), 700.0) * 9.0
               + pow(max(dot(R, normalize(vec3(-0.6, -0.2, 0.7))), 0.0), 180.0) * 1.4;

    // outer facet edges: thin chamfer glints, strongest at grazing angles
    float e = min(min(vBary.x, vBary.y), vBary.z);
    float ew = fwidth(e);
    float edge = 1.0 - smoothstep(0.0, ew * 1.3, e);

    vec3 col = body * (1.0 - F) + refl * F + vec3(1.0, 0.95, 1.0) * spec;
    col += mix(uCyan, vec3(1.0), 0.5) * edge * (0.08 + 1.2 * F + 0.4 * glow.g);
    // rim: the circles' light wrapping the silhouette
    float rim = pow(1.0 - ndv, 2.5);
    col += mix(uCyan, uViolet, 0.5 + 0.5 * N.y) * rim * 0.35;
    gl_FragColor = vec4(col, 1.0);
  }
`;

// jittered fibonacci sphere: normals of the virtual back facets
function backDirs(rr: () => number) {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < 14; i++) {
    const y = 1 - ((i + 0.5) / 14) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996 + rr() * 0.5;
    out.push(new THREE.Vector3(Math.cos(a) * r * 0.8, y + (rr() - 0.5) * 0.2, Math.sin(a) * r * 0.8).normalize());
  }
  return out;
}

function crystalGeometry(scale: number) {
  // layered column: tip, crown ring, girdle rings, pavilion ring, tip (irregular heptagonal)
  const sides = 7;
  const layers: [number, number, number][] = [ // [radius, y, angle offset (fraction of side)]
    [0, 5.2, 0], [1.35, 3.0, 0.5], [2.25, 1.3, 0], [2.15, -1.2, 0.08], [1.25, -3.0, 0.55], [0, -4.6, 0],
  ];
  let s = 11;
  const rr = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const pts: THREE.Vector3[][] = layers.map(([r, y, off]) => {
    const ring: THREE.Vector3[] = [];
    for (let k = 0; k < sides; k++) {
      const a = ((k + off + (rr() - 0.5) * 0.35) / sides) * Math.PI * 2;
      const rj = r * (0.82 + rr() * 0.3);
      ring.push(new THREE.Vector3(Math.cos(a) * rj, y + (r ? (rr() - 0.5) * 0.5 : 0), Math.sin(a) * rj).multiplyScalar(scale));
    }
    return ring;
  });
  const pos: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let l = 0; l < layers.length - 1; l++) {
    const A = pts[l], B = pts[l + 1];
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      if (layers[l][0] === 0) tri(A[0], B[k1], B[k]);
      else if (layers[l + 1][0] === 0) tri(A[k], A[k1], B[0]);
      else { tri(A[k], A[k1], B[k]); tri(A[k1], B[k1], B[k]); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const n = pos.length / 3;
  const bary = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) bary[i * 3 + (i % 3)] = 1;
  g.setAttribute('aBary', new THREE.BufferAttribute(bary, 3));
  g.computeVertexNormals(); // non-indexed: flat facet normals
  return g;
}

/* ------------------------------------------------------------------ */
/*  Core glow sprite, light beams, motes                               */
/* ------------------------------------------------------------------ */

const glowVert = /* glsl */ `
  uniform float uSize;
  varying vec2 vUv;
  void main() {
    vUv = position.xy;
    vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mv.xy += position.xy * uSize;
    gl_Position = projectionMatrix * mv;
  }
`;
const glowFrag = /* glsl */ `
  uniform float uTime, uPulse;
  uniform vec3 uViolet, uCyan;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0;
    float d = length(p);
    float g = exp(-d * d * 14.0) * 0.28 + exp(-d * 4.5) * 0.14;
    float streak = exp(-abs(p.y) * 70.0) * exp(-abs(p.x) * 2.2) * 0.35;
    float fl = 0.9 + 0.1 * sin(uTime * 1.7) + uPulse;
    vec3 c = (mix(uViolet, vec3(1.0, 0.9, 1.0), exp(-d * 6.0)) * g + uCyan * streak) * fl;
    c *= smoothstep(1.0, 0.7, d);
    gl_FragColor = vec4(c, 1.0);
  }
`;

const beamVert = /* glsl */ `
  attribute vec3 aDir;
  attribute vec2 aCorner;   // x: along 0..1, y: side -1..1
  attribute vec3 aParam;    // length, width, phase
  varying vec2 vC;
  varying float vPhase;
  void main() {
    vec3 dir = normalize(aDir);
    vec3 pw = (modelMatrix * vec4(dir * aCorner.x * aParam.x, 1.0)).xyz;
    vec3 dw = normalize(mat3(modelMatrix) * dir);
    vec3 sd = cross(dw, normalize(cameraPosition - pw));
    float l = length(sd);
    sd = l > 1e-4 ? sd / l : vec3(1.0, 0.0, 0.0);
    pw += sd * aCorner.y * aParam.y * mix(0.25, 1.0, aCorner.x);
    vC = aCorner;
    vPhase = aParam.z;
    gl_Position = projectionMatrix * viewMatrix * vec4(pw, 1.0);
  }
`;
const beamFrag = /* glsl */ `
  uniform float uTime, uGain;
  uniform vec3 uViolet, uCyan;
  varying vec2 vC;
  varying float vPhase;
  void main() {
    float across = exp(-vC.y * vC.y * 5.0);
    float along = smoothstep(0.0, 0.08, vC.x) * pow(1.0 - vC.x, 1.6);
    float fl = 0.65 + 0.35 * sin(uTime * 0.9 + vPhase * 6.28);
    vec3 c = mix(uViolet, uCyan, fract(vPhase * 3.7)) * across * along * fl * uGain;
    gl_FragColor = vec4(c, 1.0);
  }
`;

const moteVert = /* glsl */ `
  uniform float uTime, uPR, uSize;
  attribute vec3 aE1, aE2;
  attribute vec4 aOrb;      // radius, angle0, angular speed, size
  attribute vec3 aCol;
  varying vec3 vCol;
  varying float vA;
  void main() {
    float th = aOrb.y + uTime * aOrb.z;
    vec3 n = cross(aE1, aE2);
    vec3 p = (aE1 * cos(th) + aE2 * sin(th)) * aOrb.x + n * sin(uTime * 0.6 + aOrb.y * 3.0) * 0.6;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = -mv.z;
    gl_PointSize = clamp(uSize * aOrb.w * uPR * (60.0 / max(dist, 0.1)), 1.0, 24.0 * uPR);
    vCol = aCol;
    vA = (0.6 + 0.4 * sin(uTime * (1.0 + aOrb.w) + aOrb.y * 17.0)) * smoothstep(1.0, 6.0, dist);
  }
`;
const moteFrag = /* glsl */ `
  varying vec3 vCol;
  varying float vA;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    if (d > 1.0) discard;
    float a = exp(-d * d * 12.0) * 2.2 + exp(-d * d * 3.0) * 0.2;
    gl_FragColor = vec4(vCol * a * vA, 1.0);
  }
`;

/* ------------------------------------------------------------------ */
/*  Build                                                              */
/* ------------------------------------------------------------------ */

export function build(q: Q): RunesObj {
  const group = new THREE.Group();
  const mats: THREE.ShaderMaterial[] = [];
  const add = (m: THREE.ShaderMaterial) => (mats.push(m), m);
  let s = 1234;
  const rr = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };

  /* ---- crystal core ---- */
  const core = new THREE.Group();
  group.add(core);
  const crystalMat = add(new THREE.ShaderMaterial({
    vertexShader: crystalVert,
    fragmentShader: crystalFrag(q.mobile),
    uniforms: {
      uTime: { value: 0 }, uPulse: { value: 0 },
      uViolet: { value: v3(VIOLET) }, uCyan: { value: v3(CYAN) }, uGold: { value: v3(GOLD) },
      uObj: { value: new THREE.Matrix3() }, uDirs: { value: backDirs(rr) },
    },
  }));
  const crystal = new THREE.Mesh(crystalGeometry(0.98), crystalMat);
  core.add(crystal);

  const glowMat = add(new THREE.ShaderMaterial({
    vertexShader: glowVert, fragmentShader: glowFrag,
    uniforms: { uTime: { value: 0 }, uPulse: { value: 0 }, uSize: { value: 14 }, uViolet: { value: v3(VIOLET) }, uCyan: { value: v3(CYAN) } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat);
  glow.frustumCulled = false;
  glow.renderOrder = 2;
  group.add(glow);

  /* ---- light beams: vertical pillar + rays leaking from the facets ---- */
  {
    const beams: { dir: THREE.Vector3; len: number; w: number }[] = [
      { dir: new THREE.Vector3(0, 1, 0), len: 46, w: 1.4 },
      { dir: new THREE.Vector3(0, -1, 0), len: 40, w: 1.2 },
    ];
    const nRays = q.mobile ? 6 : 12;
    for (let i = 0; i < nRays; i++) {
      const a = rr() * Math.PI * 2, y = (rr() - 0.5) * 1.4;
      beams.push({ dir: new THREE.Vector3(Math.cos(a), y, Math.sin(a)).normalize(), len: 14 + rr() * 22, w: 0.25 + rr() * 0.7 });
    }
    const dir: number[] = [], cor: number[] = [], par: number[] = [], idx: number[] = [];
    beams.forEach((b, i) => {
      const ph = rr();
      for (const [x, y] of [[0, -1], [0, 1], [1, -1], [1, 1]]) {
        dir.push(b.dir.x, b.dir.y, b.dir.z); cor.push(x, y); par.push(b.len, b.w, ph);
      }
      const o = i * 4;
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(dir.length).fill(0), 3));
    g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3));
    g.setAttribute('aCorner', new THREE.Float32BufferAttribute(cor, 2));
    g.setAttribute('aParam', new THREE.Float32BufferAttribute(par, 3));
    g.setIndex(idx);
    const m = add(new THREE.ShaderMaterial({
      vertexShader: beamVert, fragmentShader: beamFrag,
      uniforms: { uTime: { value: 0 }, uGain: { value: 0.3 }, uViolet: { value: v3(VIOLET) }, uCyan: { value: v3(CYAN) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    core.add(mesh);
  }

  /* ---- magic circles ---- */
  const segs = q.mobile ? 160 : 256;
  const tiltNodes: THREE.Object3D[] = [], spinNodes: THREE.Object3D[] = [];
  const baseQ: THREE.Quaternion[] = [], baseN: THREE.Vector3[] = [];
  const ringMats: THREE.ShaderMaterial[] = [];
  RINGS.forEach((cfg, i) => {
    const W = 0.95 + cfg.r * 0.034;
    const m = add(new THREE.ShaderMaterial({
      vertexShader: ringVert, fragmentShader: ringFrag(q.mobile),
      uniforms: {
        uTime: { value: 0 }, uActive: { value: 0 }, uSweep: { value: 1 }, uR: { value: cfg.r }, uW: { value: W },
        uSeed: { value: 3.7 + i * 5.13 }, uScroll: { value: rr() }, uStyle: { value: cfg.style }, uDir: { value: Math.sign(cfg.spin) },
        uColA: { value: v3(cfg.swap ? CYAN : VIOLET) }, uColB: { value: v3(cfg.swap ? VIOLET : CYAN) }, uGold: { value: v3(GOLD) },
      },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    ringMats.push(m);
    const tilt = new THREE.Object3D();
    tilt.rotation.set(cfg.tilt[0], cfg.tilt[1], 0);
    tilt.updateMatrix();
    baseQ.push(tilt.quaternion.clone());
    baseN.push(new THREE.Vector3(0, 0, 1).applyQuaternion(tilt.quaternion));
    const spin = new THREE.Object3D();
    spin.rotation.z = cfg.tilt[2];
    const mesh = new THREE.Mesh(new THREE.RingGeometry(cfg.r - W * 1.06, cfg.r + W * 1.06, segs, 1), m);
    mesh.renderOrder = 1;
    spin.add(mesh);
    tilt.add(spin);
    group.add(tilt);
    tiltNodes.push(tilt); spinNodes.push(spin);
  });

  /* ---- orbiting motes ---- */
  {
    const n = q.mobile ? 260 : 900;
    const e1 = new Float32Array(n * 3), e2 = new Float32Array(n * 3), orb = new Float32Array(n * 4), col = new Float32Array(n * 3);
    const tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler();
    for (let i = 0; i < n; i++) {
      const k = Math.floor(rr() * RINGS.length);
      const cfg = RINGS[k];
      tmpE.set(cfg.tilt[0] + (rr() - 0.5) * 0.5, cfg.tilt[1] + (rr() - 0.5) * 0.5, 0);
      tmpQ.setFromEuler(tmpE);
      const a = new THREE.Vector3(1, 0, 0).applyQuaternion(tmpQ), b = new THREE.Vector3(0, 1, 0).applyQuaternion(tmpQ);
      e1.set([a.x, a.y, a.z], i * 3); e2.set([b.x, b.y, b.z], i * 3);
      const r = cfg.r + (rr() - 0.5) * 3.2 + (rr() < 0.15 ? -3 : 0);
      const sp = Math.sign(cfg.spin) * (0.6 + rr()) * 1.2 / r;
      orb.set([Math.max(3.5, r), rr() * Math.PI * 2, sp, 0.5 + Math.pow(rr(), 3) * 2.2], i * 4);
      const g = rr();
      const c = g < 0.06 ? GOLD : g < 0.5 ? VIOLET : CYAN;
      const br = 0.8 + rr() * 0.8;
      col.set([c.r * br, c.g * br, c.b * br], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aE1', new THREE.BufferAttribute(e1, 3));
    g.setAttribute('aE2', new THREE.BufferAttribute(e2, 3));
    g.setAttribute('aOrb', new THREE.BufferAttribute(orb, 4));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    const m = add(new THREE.ShaderMaterial({
      vertexShader: moteVert, fragmentShader: moteFrag,
      uniforms: { uTime: { value: 0 }, uPR: { value: q.pr }, uSize: { value: q.mobile ? 3.4 : 2.8 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.renderOrder = 3;
    group.add(pts);
  }

  /* ---- active group state (eased over 0.6 s) ---- */
  const val = RINGS.map(() => 0), from = RINGS.map(() => 0), to = RINGS.map(() => 0);
  let t0 = 0, now = -1, pulse = 0;
  const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const setGroup = (gi: number) => {
    const valid = gi >= 0 && gi < RINGS.length;
    for (let i = 0; i < RINGS.length; i++) {
      from[i] = val[i];
      to[i] = valid ? (i === gi ? 1 : 0) : 0.45;
      if (now < 0) val[i] = from[i] = to[i];
    }
    t0 = now;
    if (now >= 0) pulse = 0.6;
  };

  const camL = new THREE.Vector3(), qFace = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), tq = new THREE.Quaternion();
  const update = (t: number, dt: number, cam: THREE.Camera) => {
    if (now < 0) t0 = t;
    now = t;
    const p = Math.min(1, Math.max(0, (t - t0) / EASE));
    const e = ease(p);
    pulse *= Math.exp(-dt * 3);
    camL.copy(cam.position);
    group.worldToLocal(camL).normalize();
    for (let i = 0; i < RINGS.length; i++) {
      val[i] = from[i] + (to[i] - from[i]) * e;
      const v = val[i];
      const m = ringMats[i];
      m.uniforms.uActive.value = v;
      m.uniforms.uSweep.value = to[i] > from[i] && to[i] === 1 ? e : 1;
      m.uniforms.uScroll.value += dt * v * 0.012 * Math.sign(RINGS[i].spin);
      // lean the active circle towards the camera
      const dir = camL.dot(baseN[i]) < 0 ? camL.clone().negate() : camL;
      qFace.setFromUnitVectors(Z, dir);
      tq.copy(baseQ[i]).slerp(qFace, 0.55 * Math.min(1, v));
      tiltNodes[i].quaternion.copy(tq);
      tiltNodes[i].scale.setScalar(1 + 0.025 * v);
      spinNodes[i].rotation.z = RINGS[i].tilt[2] + t * RINGS[i].spin;
    }
    core.rotation.y = t * 0.22;
    core.rotation.z = Math.sin(t * 0.31) * 0.08;
    core.position.y = Math.sin(t * 0.7) * 0.25;
    crystal.updateWorldMatrix(true, false);
    (crystalMat.uniforms.uObj.value as THREE.Matrix3).setFromMatrix4(crystal.matrixWorld).invert();
    glow.position.copy(core.position);
    crystalMat.uniforms.uPulse.value = pulse;
    glowMat.uniforms.uPulse.value = pulse;
  };

  setGroup(0);
  if (typeof location !== 'undefined') {
    const g = new URLSearchParams(location.search).get('g');
    if (g !== null && g !== '') setGroup(Number(g));
  }

  return { group, mats, update, setGroup };
}
