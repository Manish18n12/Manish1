import * as THREE from 'three';
import { NOISE, U, rng, clamp, smooth, Layout } from '../shared';
import { Inscription, afterSync } from '../text';
import { Frame } from '../rig';
import type { Clickable } from '../input';
import type { Tick, WorldModule } from './types';
import { PROFILE } from '../content';

// Prologue. A tear in the dark. Outside it, an empty sky; through it, the universe of the
// film. The crack lies across the screen on a laptop and stands upright on a phone, so it
// is centred and symmetric on both. The camera dives through it into chapter one.

const VEIL_VERT = /* glsl */ `
varying vec3 vWorld;
varying vec2 vP;
void main() {
  vP = position.xy;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const CRACK = /* glsl */ `
uniform float uOpen;
uniform float uLen;
uniform float uAxis;
uniform float uSeed;
float vn1(float x) { float i = floor(x), f = fract(x); float a = hash11(i + uSeed), b = hash11(i + 1.0 + uSeed); f = f * f * (3.0 - 2.0 * f); return mix(a, b, f) * 2.0 - 1.0; }
// distance of point p (x along the crack, y across) to the crack: < 0 inside the opening
vec2 crack(vec2 p) {
  float L = uLen;
  float ax = abs(p.x) / max(L, 1e-3);
  float env = ax < 1.0 ? pow(1.0 - ax * ax, 0.7) : 0.0;
  float c = 0.55 * vn1(p.x * 0.16) + 0.22 * vn1(p.x * 0.6 + 4.0) + 0.06 * vn1(p.x * 2.9 + 1.0);
  // zig-zag edges: sharp, crystalline, different above and below
  float jt = 0.5 * vn1(p.x * 1.9 + 11.0) + 0.3 * vn1(p.x * 5.3 + 2.0) + 0.14 * vn1(p.x * 13.0 + 7.0);
  float jb = 0.5 * vn1(p.x * 2.1 + 31.0) + 0.3 * vn1(p.x * 4.7 + 9.0) + 0.14 * vn1(p.x * 12.0 + 3.0);
  float w = (0.62 + 0.38 * vn1(p.x * 0.33 + 5.0)) * env * uOpen;
  float top = c + w * (1.0 + 0.55 * jt);
  float bot = c - w * (1.0 + 0.55 * jb);
  float d = max(p.y - top, bot - p.y); // < 0 inside
  return vec2(d, c);
}`;

const VEIL_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uCamPos;
uniform float uGlow;
uniform float uAlpha;
varying vec3 vWorld;
varying vec2 vP;
${NOISE}
${CRACK}
vec3 hash33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float stars(vec3 dir, float scale, float density) {
  vec3 g = dir * scale;
  vec3 id = floor(g);
  vec3 f = fract(g) - 0.5;
  vec3 h = hash33(id);
  if (h.x > density) return 0.0;
  vec3 o = (h - 0.5) * 0.6;
  float d = length(f - o);
  float px = length(fwidth(g)) * 0.7 + 1e-4;
  float b = pow(h.y, 6.0) * 2.5 + 0.25;
  return b * smoothstep(px * 1.6, 0.0, d);
}
void main() {
  vec2 p = uAxis > 0.5 ? vec2(vP.y, -vP.x) : vP;
  vec2 cr = crack(p);
  float d = cr.x;
  if (d < 0.0) discard;
  // outer sky: an almost empty dark, a few cold stars
  vec3 dir = normalize(vWorld - uCamPos);
  vec3 col = vec3(0.004, 0.004, 0.012) + vec3(0.012, 0.01, 0.03) * smoothstep(-0.3, 0.6, fbm3(dir * 3.0 + 2.0));
  col += vec3(0.75, 0.82, 1.0) * stars(dir, 160.0, 0.18) * 0.9;
  col += vec3(0.9, 0.85, 1.0) * stars(dir, 70.0, 0.06) * 1.4;
  // the rim of the opening burns white, then cyan, then violet
  vec3 rim = vec3(1.9, 2.0, 2.3) * exp(-d * 16.0) + vec3(0.18, 0.75, 1.35) * exp(-d * 4.2) + vec3(0.36, 0.16, 0.95) * exp(-d * 1.2) * 0.45;
  float flick = 0.82 + 0.18 * snoise(vec3(p.x * 0.4, uTime * 1.7, 1.0));
  float alongEnv = 1.0 - smoothstep(uLen * 0.7, uLen * 1.08, abs(p.x));
  col += rim * flick * uGlow * alongEnv;
  // light pouring out of the tear: soft rays standing off its lips
  float dist = abs(p.y - cr.y);
  float ang = p.x / (1.0 + dist * 0.35);
  float rays = smoothstep(0.15, 0.85, fbm3(vec3(ang * 0.32, sign(p.y - cr.y) * 3.0, uTime * 0.04)) * 0.5 + 0.5);
  rays *= exp(-dist * 0.28) * (1.0 - exp(-dist * 2.5)) * smoothstep(uLen * 1.05, uLen * 0.3, abs(p.x));
  col += vec3(0.3, 0.38, 0.95) * rays * rays * uGlow * 0.32;
  // a few hairline fractures, only right at the lips
  float fz = 1.0 - abs(snoise(vec3(p * vec2(0.5, 0.9), 3.0 + uSeed)));
  float frac = smoothstep(0.988, 0.998, fz) * exp(-dist * 0.9) * smoothstep(uLen * 0.95, uLen * 0.35, abs(p.x));
  col += vec3(0.45, 0.95, 1.7) * frac * uGlow * 0.6;
  gl_FragColor = vec4(col, uAlpha);
}`;

// glow that spills over the opening, so the light reaches into the universe beyond
const HALO_FRAG = /* glsl */ `
uniform float uTime;
uniform float uGlow;
varying vec3 vWorld;
varying vec2 vP;
${NOISE}
${CRACK}
void main() {
  vec2 p = uAxis > 0.5 ? vec2(vP.y, -vP.x) : vP;
  vec2 cr = crack(p);
  float d = abs(cr.x);
  float along = 1.0 - smoothstep(uLen * 0.6, uLen * 1.1, abs(p.x));
  vec3 c = vec3(0.45, 0.8, 1.5) * exp(-d * 2.2) * 0.28 + vec3(0.45, 0.22, 1.1) * exp(-abs(p.y - cr.y) * 0.5) * 0.05;
  c *= along * uGlow * (0.85 + 0.15 * snoise(vec3(p * 0.2, uTime * 0.6)));
  gl_FragColor = vec4(c, 1.0);
}`;

const SPARK_VERT = /* glsl */ `
attribute vec4 aS; // x along crack (-1..1), side (+1/-1), speed, phase
uniform float uTime;
uniform float uLen;
uniform float uOpen;
uniform float uAxis;
uniform float uScale;
varying float vA;
varying vec3 vC;
void main() {
  float life = fract(uTime * aS.z * 0.12 + aS.w);
  float x = aS.x * uLen * 0.92;
  float env = pow(max(1.0 - aS.x * aS.x, 0.0), 0.7);
  float y = aS.y * (env * uOpen * 0.8 + life * life * 4.5 * aS.z);
  vec3 p = vec3(x + sin(life * 6.0 + aS.w * 20.0) * 0.4, y, 0.3 + life * 1.5);
  if (uAxis > 0.5) p.xy = vec2(-p.y, p.x);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vA = sin(life * 3.14159) * (0.4 + 0.6 * env);
  vC = mix(vec3(0.6, 1.4, 2.4), vec3(1.6, 0.8, 2.6), fract(aS.w * 7.0));
  gl_PointSize = uScale * (1.5 + 2.5 * aS.z) * (40.0 / -mv.z);
}`;
const SPARK_FRAG = /* glsl */ `
varying float vA;
varying vec3 vC;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float a = exp(-dot(q, q) * 4.0) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vC * a, 1.0);
}`;

export interface RiftOpts { layout: Layout; dpr: number }

export function buildRift(o: RiftOpts): WorldModule & { uniforms: Record<string, { value: number }>; lensInfo: (cam: THREE.PerspectiveCamera, out: { center: THREE.Vector2; axis: number; half: number; strength: number }) => void; tearIn: () => void; pull: (v: number) => void } {
  const vertical = o.layout === 'ph';
  const group = new THREE.Group();
  const L = vertical ? 9.2 : 15.5; // half-length of the crack
  const shared = {
    uOpen: { value: 1.0 }, uLen: { value: 0.001 }, uAxis: { value: vertical ? 1 : 0 }, uSeed: { value: vertical ? 3.0 : 17.0 },
    uGlow: { value: 1.0 }, uAlpha: { value: 1.0 },
  };
  const veilMat = new THREE.ShaderMaterial({
    vertexShader: VEIL_VERT, fragmentShader: VEIL_FRAG, transparent: true, depthWrite: true,
    uniforms: { ...shared, uTime: U.uTime, uCamPos: U.uCamPos },
    extensions: { derivatives: true } as unknown as THREE.ShaderMaterial['extensions'],
  });
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1), veilMat);
  veil.renderOrder = 2;
  group.add(veil);

  const haloMat = new THREE.ShaderMaterial({
    vertexShader: VEIL_VERT, fragmentShader: HALO_FRAG, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    uniforms: { ...shared, uTime: U.uTime },
  });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(vertical ? 30 : 50, vertical ? 50 : 30), haloMat);
  halo.position.z = 0.05;
  halo.renderOrder = 3;
  group.add(halo);

  // sparks along both lips of the crack
  const R = rng(9);
  const n = vertical ? 260 : 520;
  const s = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { s[i * 4] = R() * 2 - 1; s[i * 4 + 1] = R() < 0.5 ? -1 : 1; s[i * 4 + 2] = 0.3 + R() * 1.2; s[i * 4 + 3] = R(); }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  sg.setAttribute('aS', new THREE.BufferAttribute(s, 4));
  const sparkMat = new THREE.ShaderMaterial({
    vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: U.uTime, uLen: shared.uLen, uOpen: shared.uOpen, uAxis: shared.uAxis, uScale: { value: o.dpr } },
  });
  const sparks = new THREE.Points(sg, sparkMat);
  sparks.frustumCulled = false;
  sparks.renderOrder = 4;
  group.add(sparks);

  // ---------------------------------------------------------------- the title page, in the world
  const T = {
    name1: new Inscription({ text: vertical ? PROFILE.first : `${PROFILE.first} ${PROFILE.last}`, style: 'hero', size: 1, align: 'center', anchorY: 'middle' }),
    name2: vertical ? new Inscription({ text: PROFILE.last, style: 'hero', size: 1, align: 'center', anchorY: 'middle' }) : null,
    role: new Inscription({ text: 'AI engineer  ·  Full-stack developer', style: 'kicker', size: 1, align: 'center', anchorY: 'middle' }),
    tag: new Inscription({ text: 'Every journey starts with a crack in the dark. Step through, and I’ll show you mine.', style: 'body', size: 1, align: 'center', anchorY: 'top', font: '/fonts/manrope-latin-500-normal.woff' }),
    status: new Inscription({ text: PROFILE.status, style: 'small', size: 1, align: 'center', anchorY: 'middle', color: new THREE.Color(0.55, 1.2, 1.5) }),
    live: new Inscription({ text: 'LIVE   SR Stores · retail platform, 1,000+ tests  ›', style: 'label', size: 1, align: 'center', anchorY: 'middle' }),
    hint: new Inscription({ text: o.layout === 'ph' ? 'Swipe up to enter' : 'Scroll to enter', style: 'small', size: 1, align: 'center', anchorY: 'middle' }),
  };
  const texts = Object.values(T).filter(Boolean) as Inscription[];
  texts.forEach((t) => group.add(t));
  // a glowing status dot and a frame around the live link, both in the world
  const dot = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.2, 2.6), transparent: true, toneMapped: false, depthWrite: false }));
  group.add(dot);
  const chipMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uSize: { value: new THREE.Vector2(1, 1) }, uHover: { value: 0 }, uAlpha: { value: 1 }, uTime: U.uTime },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */ `
      uniform vec2 uSize; uniform float uHover; uniform float uAlpha; uniform float uTime; varying vec2 vUv;
      float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      void main() {
        vec2 p = (vUv - 0.5) * uSize;
        float r = uSize.y * 0.5;
        float d = box(p, uSize * 0.5 - 0.02, r);
        float edge = 1.0 - smoothstep(0.0, 0.03, abs(d));
        float fill = 1.0 - smoothstep(-0.02, 0.0, d);
        float sx = (vUv.x - fract(uTime * 0.18) * 1.6 + 0.3) * 6.0; float sweep = exp(-sx * sx);
        vec3 c = vec3(0.04, 0.03, 0.1) * fill * 0.85 + vec3(0.45, 1.0, 1.6) * edge * (0.7 + uHover * 0.9 + sweep * 0.6);
        float a = max(fill * 0.7, edge) * uAlpha;
        gl_FragColor = vec4(c, a);
      }`,
  });
  const chip = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), chipMat);
  chip.renderOrder = 9;
  group.add(chip);
  // the hint gets a little chevron that breathes
  const chev = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uAlpha: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: /* glsl */ `uniform float uTime; uniform float uAlpha; varying vec2 vUv;
      void main(){ vec2 p = vUv * 2.0 - 1.0; float t = fract(uTime * 0.6);
        p.y += 0.5 - t * 0.9;
        float d = abs(abs(p.x) * 0.9 + p.y - 0.1) ; float line = (1.0 - smoothstep(0.04, 0.12, d)) * step(abs(p.x), 0.6);
        float a = line * sin(t * 3.14159) * uAlpha; gl_FragColor = vec4(vec3(0.7, 1.3, 1.8) * a, a); }`,
  }));
  chev.renderOrder = 9;
  group.add(chev);

  const clickables: Clickable[] = [
    { mesh: chip, label: 'SR Stores, live retail platform', href: 'https://sr-stores-150a5.web.app', hover: (on) => { chipMat.uniforms.uHover.value = on ? 1 : 0; } },
  ];

  let beatFrame: Frame | null = null;
  function layout(frames: (id: string) => Frame) {
    const f = frames('rift');
    beatFrame = f;
    const d = f.pos.z; // the title sits just in front of the rift plane
    const D = d - 1.2;
    const u = f.unit(D);
    const k = vertical ? clamp(innerWidth / 400, 0.88, 1.18) : clamp(innerHeight / 860, 0.85, 1.35);
    const put = (t: THREE.Object3D, x: number, y: number) => { f.at(x, y, D, t.position); t.quaternion.copy(f.quat); };
    if (!vertical) {
      T.name1.fontSize = Math.min(78 * k, innerWidth * 0.062) * u;
      put(T.name1, 0, 0.56);
      T.role.fontSize = 12.5 * k * u; put(T.role, 0, 0.4);
      T.tag.fontSize = 17 * k * u; T.tag.maxWidth = Math.min(560 * k, innerWidth * 0.6) * u; put(T.tag, 0, -0.33);
      T.status.fontSize = 10.5 * k * u; put(T.status, 0.012, -0.55);
      T.live.fontSize = 13 * k * u; put(T.live, 0, -0.68);
      T.hint.fontSize = 10 * k * u; put(T.hint, 0, -0.86);
    } else {
      const big = Math.min(54 * k, innerWidth * 0.14) * u;
      T.name1.fontSize = big; put(T.name1, 0, 0.7);
      T.name2!.fontSize = big; put(T.name2!, 0, 0.58);
      T.role.fontSize = 10.5 * k * u; T.role.letterSpacing = 0.24; put(T.role, 0, 0.47);
      T.tag.fontSize = 15 * k * u; T.tag.maxWidth = innerWidth * 0.8 * u; put(T.tag, 0, -0.42);
      T.status.fontSize = 9 * k * u; T.status.letterSpacing = 0.1; put(T.status, 0.02, -0.6);
      T.live.fontSize = 12 * k * u; T.live.text = 'LIVE   SR Stores · 1,000+ tests  ›'; put(T.live, 0, -0.7);
      T.hint.fontSize = 9.5 * k * u; put(T.hint, 0, -0.86);
    }
    texts.forEach((t) => t.sync());
    // status dot sits left of the status line, chip wraps the live link
    afterSync(T.status, () => {
      const b = T.status.bounds();
      const r = T.status.fontSize * 0.32;
      dot.scale.setScalar(r);
      dot.position.copy(T.status.position).addScaledVector(f.right, b[0] - r * 3.2);
      dot.quaternion.copy(f.quat);
    });
    afterSync(T.live, () => {
      const b = T.live.bounds();
      const w = (b[2] - b[0]) + T.live.fontSize * 2.6, h = T.live.fontSize * 2.6;
      chip.scale.set(w, h, 1);
      chipMat.uniforms.uSize.value.set(w, h);
      chip.position.copy(T.live.position).addScaledVector(f.fwd, 0.02);
      chip.quaternion.copy(f.quat);
    });
    const ch = T.hint.fontSize * 1.6;
    chev.scale.set(ch, ch, 1);
    put(chev, 0, -0.93);
    // the crack itself
    group.position.set(0, 0, 0);
  }

  // tear-in on load, a pull when the viewer drags, a widening as the camera dives
  let tear = 0, tearing = false, pullV = 0, pullT = 0;
  const lens = { worldA: new THREE.Vector3(), worldB: new THREE.Vector3(), c: new THREE.Vector3() };
  return {
    group, texts, clickables, layout, uniforms: shared,
    tearIn() { tearing = true; tear = 0; },
    pull(v: number) { pullT = v; },
    update(t: Tick) {
      if (tearing) { tear = Math.min(1, tear + t.dt / 1.5); if (tear >= 1) tearing = false; }
      const tearE = 1 - Math.pow(1 - tear, 3);
      pullV += (pullT - pullV) * (1 - Math.exp(-t.dt * 6));
      // dive: how far into the first leg we are
      const dive = t.legProgress(0);
      const dv = smooth(0, 1, dive);
      shared.uLen.value = L * tearE * (1 + dv * 0.6);
      shared.uOpen.value = (1.0 + pullV * 1.4 + Math.sin(t.time * 0.8) * 0.04) * (1 + dv * dv * 9.0);
      shared.uGlow.value = (0.9 + tear * 0.1 + dv * 1.2) * (1 - smooth(0.82, 1.0, dive) * 0.6);
      // the veil fades once we are through
      const through = t.cam.position.z < -0.5;
      veil.visible = !through || t.cam.position.z > -60;
      shared.uAlpha.value = through ? 1 - smooth(-1, -14, t.cam.position.z) : 1;
      halo.visible = !through;
      sparks.visible = dive < 0.9;
      // title page fades as the dive starts
      const pageA = 1 - smooth(0.02, 0.32, dive);
      const rv = clamp((t.time - 0.6) / 2.2, 0, 1);
      const order = [T.name1, T.name2, T.role, T.tag, T.status, T.live, T.hint];
      order.forEach((txt, i) => { if (!txt) return; txt.reveal = clamp(rv * 1.6 - i * 0.12, 0, 1); txt.fade = pageA; });
      dot.visible = pageA > 0.01; (dot.material as THREE.MeshBasicMaterial).opacity = pageA * clamp(rv * 1.6 - 0.5, 0, 1) * (0.75 + 0.25 * Math.sin(t.time * 3));
      chipMat.uniforms.uAlpha.value = pageA * clamp(rv * 1.6 - 0.62, 0, 1);
      chip.userData.alpha = chipMat.uniforms.uAlpha.value;
      (chev.material as THREE.ShaderMaterial).uniforms.uAlpha.value = pageA * clamp(rv * 1.6 - 0.8, 0, 1);
      void beatFrame;
    },
    lensInfo(cam, out) {
      // project the crack's two ends to find its centre, axis and length on screen
      const a = vertical ? lens.worldA.set(0, -L, 0) : lens.worldA.set(-L, 0, 0);
      const b = vertical ? lens.worldB.set(0, L, 0) : lens.worldB.set(L, 0, 0);
      const pa = a.clone().project(cam), pb = b.clone().project(cam);
      const behind = cam.position.z < 0.3;
      out.center.set((pa.x + pb.x) * 0.25 + 0.5, (pa.y + pb.y) * 0.25 + 0.5);
      const asp = cam.aspect;
      const dx = (pb.x - pa.x) * 0.5 * asp, dy = (pb.y - pa.y) * 0.5;
      out.axis = Math.atan2(dy, dx);
      out.half = Math.hypot(dx, dy) * 0.5;
      out.strength = behind ? 0 : shared.uGlow.value * 0.9 * clamp(1.2 - Math.abs(pa.z) * 0, 0, 1);
    },
  };
}
