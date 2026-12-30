import * as THREE from 'three';
import { NOISE, FOG, U, rng, clamp, Layout } from '../shared';
import { Inscription, afterSync } from '../text';
import { Frame } from '../rig';
import { Slab } from './stone';
import { arrive, Tick, WorldModule } from './types';
import { landMaterial, islandGeometry, paint, merge } from './islands';
import { LINES, EXPERIENCE, CHAPTERS } from '../content';

// Chapter III. Two gates stand in a sea of blue mist. Each one carries its name on the plaque
// between the beams, and what happened inside it is written on the portal. The camera reads
// it, then flies through the words into what came next.

const PORTAL_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vW;
uniform float uRipple;
uniform float uTime;
void main() {
  vUv = uv;
  vec3 p = position;
  float r = length(uv - 0.5);
  p.z += sin(r * 40.0 - uTime * 8.0) * 0.06 * uRipple * (1.0 - r);
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const PORTAL_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOn;
uniform float uFade;
uniform vec3 uA;
uniform vec3 uB;
uniform vec2 uAspect;
uniform float uRipple;
varying vec2 vUv;
varying vec3 vW;
${NOISE}
void main() {
  vec2 p = (vUv - 0.5) * uAspect;
  float r = length(p);
  float a = atan(p.y, p.x);
  // a slow vortex of light, brightest at the frame, calm and dark behind the words
  float sw = fbm3(vec3(cos(a) * r * 2.2 + uTime * 0.05, sin(a) * r * 2.2, r * 3.0 - uTime * 0.18));
  float sw2 = fbm3(vec3(p * 3.0 + vec2(uTime * 0.03, -uTime * 0.05), uTime * 0.07));
  vec2 e = min(vUv, 1.0 - vUv) * uAspect;
  float edge = min(e.x, e.y);
  float rim = exp(-edge * 9.0);
  // values are linear light: the middle must sit near black for the writing to read
  float swirl = smoothstep(-0.2, 0.9, sw) * smoothstep(-0.1, 0.9, sw2 + 0.3);
  vec3 col = uA;
  col += uB * swirl * (0.012 + 0.45 * smoothstep(0.14, 0.7, rim));
  col += uB * (rim * rim * 0.45 + pow(rim, 8.0) * 0.9);
  col += uB * uRipple * exp(-r * 3.0) * 1.2;
  float alpha = (0.9 + 0.1 * rim) * uOn * uFade;
  gl_FragColor = vec4(col * alpha, alpha);
}`;

const MIST_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;
${NOISE}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float n = fbm3(vec3(p * 1.4 + uSeed, uTime * 0.03 + uSeed));
  float m = smoothstep(1.0, 0.2, length(p)) * smoothstep(-0.2, 0.6, n);
  gl_FragColor = vec4(uColor * m * uAlpha, m * uAlpha);
}`;
const BASIC_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const GLOW_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float g = exp(-d * d * 5.0) + exp(-d * 14.0) * 1.5;
  gl_FragColor = vec4(uColor * g * uAlpha, 1.0);
}`;

const VERMILION = new THREE.Color(0.78, 0.16, 0.09);
const LACQUER_DARK = new THREE.Color(0.08, 0.06, 0.08);
const BASE_STONE = new THREE.Color(0.32, 0.3, 0.36);

/** a torii-like gate, in units where the opening is 1 wide and `ho` tall */
function toriiGeometry(ho: number, hp: number, overhang: number) {
  const parts: THREE.BufferGeometry[] = [];
  const pr = 0.055;
  const nukiY = ho + 0.03, nukiH = 0.08;
  const plaqueTop = nukiY + nukiH + hp;
  const shimakiH = 0.05, kasagiH = 0.075;
  const kasagiL = 1 + 2 * pr * 2 + overhang * 2;
  const top = plaqueTop + shimakiH + kasagiH;
  for (const sx of [-1, 1]) {
    const pil = new THREE.CylinderGeometry(pr * 0.92, pr, top - 0.02 + 0.12, 20, 6);
    pil.translate(sx * (0.5 + pr), (top - 0.02 - 0.12) / 2, 0);
    // a slight lean inward, as real gates have
    const pp = pil.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pp.count; i++) pp.setX(i, pp.getX(i) - sx * pp.getY(i) * 0.012);
    paint(pil, VERMILION, 1.0); parts.push(pil);
    const foot = new THREE.CylinderGeometry(pr * 1.35, pr * 1.5, 0.09, 20, 1);
    foot.translate(sx * (0.5 + pr), -0.075, 0);
    paint(foot, LACQUER_DARK, 0.7); parts.push(foot);
  }
  const nuki = new THREE.BoxGeometry(1 + 4 * pr + overhang * 0.9, nukiH, 0.075, 8, 1, 1);
  nuki.translate(0, nukiY + nukiH / 2, 0);
  paint(nuki, VERMILION, 0.9); parts.push(nuki);
  const shimaki = new THREE.BoxGeometry(kasagiL * 0.97, shimakiH, 0.1, 24, 1, 1);
  shimaki.translate(0, plaqueTop + shimakiH / 2, 0);
  paint(shimaki, VERMILION, 0.95); parts.push(shimaki);
  const kasagi = new THREE.BoxGeometry(kasagiL, kasagiH, 0.13, 32, 2, 2);
  kasagi.translate(0, plaqueTop + shimakiH + kasagiH / 2, 0);
  paint(kasagi, LACQUER_DARK, 1.0); parts.push(kasagi);
  // the beams sweep upward at the ends
  for (const g of [shimaki, kasagi]) {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i)) / (kasagiL / 2);
      p.setY(i, p.getY(i) + 0.07 * Math.pow(x, 3.2));
    }
  }
  // the post that holds the plaque
  const post = new THREE.BoxGeometry(0.05, hp, 0.05);
  post.translate(0, nukiY + nukiH + hp / 2, -0.03);
  paint(post, VERMILION, 0.8); parts.push(post);
  return { geo: merge(parts), top, plaqueY: nukiY + nukiH + hp / 2 };
}

interface Gate {
  g: THREE.Group;
  torii: THREE.Mesh;
  portal: THREE.Mesh;
  pu: Record<string, THREE.IUniform>;
  plaque: Slab;
  name: Inscription;
  role: Inscription;
  when: Inscription;
  pts: Inscription[];
  rock: THREE.Mesh;
  lanterns: THREE.Mesh[];
  beat: string;
  planeZ: number;
  normal: THREE.Vector3;
  center: THREE.Vector3;
}

export function buildGates(o: { layout: Layout }): WorldModule & { flash: number } {
  const ph = o.layout === 'ph';
  const group = new THREE.Group();
  const R = rng(33);
  const land = landMaterial();
  const glowGeo = new THREE.PlaneGeometry(1, 1);

  const gates: Gate[] = EXPERIENCE.map((e, i) => {
    const g = new THREE.Group();
    group.add(g);
    const torii = new THREE.Mesh(new THREE.BufferGeometry(), land);
    g.add(torii);
    const pu = {
      uTime: U.uTime, uOn: { value: 0 }, uFade: { value: 1 }, uRipple: { value: 0 },
      uA: { value: new THREE.Color(0.003, 0.011, 0.024) }, uB: { value: i === 0 ? new THREE.Color(0.25, 1.1, 1.5) : new THREE.Color(0.75, 0.5, 1.6) },
      uAspect: { value: new THREE.Vector2(1, 1) },
    };
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 24, 24), new THREE.ShaderMaterial({ vertexShader: PORTAL_VERT, fragmentShader: PORTAL_FRAG, uniforms: pu, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    portal.renderOrder = 7;
    g.add(portal);
    const plaque = new Slab(new THREE.Color(2.0, 1.4, 0.6), '#2a2128', 60 + i * 9, 0.12);
    g.add(plaque);
    const name = new Inscription({ text: e.org, style: 'plaque', size: 1, align: 'center', anchorY: 'middle' });
    const role = new Inscription({ text: e.role, style: 'title', size: 1, align: 'center', anchorY: 'top' });
    const when = new Inscription({ text: e.when, style: 'kicker', size: 1, align: 'center', anchorY: 'top' });
    const pts = e.points.map((t) => new Inscription({ text: `›  ${t}`, style: 'body', size: 1, align: 'left', anchorY: 'top' }));
    [name, role, when, ...pts].forEach((t) => group.add(t));
    const rock = new THREE.Mesh(islandGeometry(1, 1.4, 90 + i * 4, 40), land);
    group.add(rock);
    const lanterns = [0, 1].map(() => {
      const m = new THREE.Mesh(glowGeo, new THREE.ShaderMaterial({ vertexShader: BASIC_VERT, fragmentShader: GLOW_FRAG, uniforms: { uColor: { value: new THREE.Color(2.4, 1.3, 0.55) }, uAlpha: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.renderOrder = 12;
      group.add(m);
      return m;
    });
    return { g, torii, portal, pu, plaque, name, role, when, pts, rock, lanterns, beat: i === 0 ? 'gate1' : 'gate2', planeZ: 0, normal: new THREE.Vector3(), center: new THREE.Vector3() };
  });

  // the chapter's tablet: beside the first gate on a laptop, on its own stop before it on a phone
  const ch = CHAPTERS[3];
  const tablet = new Slab(new THREE.Color(0.5, 1.4, 2.0), '#3c4a66', 51, 0.6);
  group.add(tablet);
  const tk = new Inscription({ text: ch.numeral, style: 'kicker', size: 1, align: 'center', anchorY: 'top' });
  const tt = new Inscription({ text: ch.name, style: 'title', size: 1, align: 'center', anchorY: 'top' });
  const tb = new Inscription({ text: LINES.gates, style: 'body', size: 1, align: 'center', anchorY: 'top' });
  [tk, tt, tb].forEach((t) => group.add(t));
  const tabletRock = new THREE.Mesh(islandGeometry(1, 1.6, 120, 36), land);
  group.add(tabletRock);
  const tabletBeat = ph ? 'gates0' : 'gate1';

  // mist banks and drifting ruins
  const mists: THREE.Mesh[] = [];
  for (let i = 0; i < (ph ? 7 : 10); i++) {
    const mu = { uTime: U.uTime, uSeed: { value: R() * 40 }, uColor: { value: new THREE.Color().setHSL(0.53 + R() * 0.08, 0.6, 0.45) }, uAlpha: { value: 0.16 + R() * 0.12 } };
    const m = new THREE.Mesh(glowGeo, new THREE.ShaderMaterial({ vertexShader: BASIC_VERT, fragmentShader: MIST_FRAG, uniforms: mu, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    // mist lies behind the gates or off to the sides, never between a gate and the lens
    const zone = i % 3;
    if (zone === 0) m.position.set((R() - 0.5) * 70, -20 + R() * 24, -354 - R() * 36);
    else if (zone === 1) m.position.set((R() - 0.5) * 70, -18 + R() * 24, -430 - R() * 40);
    else m.position.set((R() < 0.5 ? -1 : 1) * (38 + R() * 30), -20 + R() * 26, -300 - R() * 170);
    m.scale.set(50 + R() * 60, 22 + R() * 20, 1);
    m.renderOrder = 3;
    mists.push(m);
    group.add(m);
  }
  const blockGeo = new THREE.BoxGeometry(1, 1, 1);
  paint(blockGeo, BASE_STONE, 0.6);
  const ruinsN = ph ? 26 : 40;
  const ruins = new THREE.InstancedMesh(blockGeo, land, ruinsN);
  const ruinData: { p: THREE.Vector3; s: THREE.Vector3; r: THREE.Euler; w: number }[] = [];
  for (let i = 0; i < ruinsN; i++) {
    const p = new THREE.Vector3((R() - 0.5) * 90, (R() - 0.5) * 40 - 6, -300 - R() * 140);
    if (Math.abs(p.x) < 9 && Math.abs(p.y + 7) < 8) p.x += Math.sign(p.x || 1) * 14;
    const big = R() < 0.25;
    ruinData.push({ p, s: new THREE.Vector3(big ? 1.2 : 0.4 + R() * 0.6, big ? 3 + R() * 3 : 0.4 + R() * 0.9, big ? 1.2 : 0.4 + R() * 0.6), r: new THREE.Euler(R() * 0.6, R() * 6, R() * 0.6), w: R() });
  }
  ruins.frustumCulled = false;
  group.add(ruins);

  const texts = [...gates.flatMap((g) => [g.name, g.role, g.when, ...g.pts]), tk, tt, tb];

  // ---------------------------------------------------------------- layout
  function layoutGate(gt: Gate, f: Frame, x: number, y: number, D: number, k: number) {
    const u = f.unit(D);
    const Wpx = ph ? Math.min(innerWidth * 0.74, 330) : 520 * k;
    const W = Wpx * u;
    const pad = (ph ? 18 : 30) * k * u;
    const inner = W - pad * 2;
    gt.role.fontSize = (ph ? 20 : 25) * k * u; gt.role.maxWidth = inner;
    gt.when.fontSize = (ph ? 9.5 : 10.5) * k * u; gt.when.maxWidth = inner;
    gt.pts.forEach((p) => { p.fontSize = (ph ? 13 : 14.5) * k * u; p.maxWidth = inner; p.lineHeight = 1.5; });
    gt.name.fontSize = (ph ? 22 : 28) * k * u;
    const list = [gt.role, gt.when, ...gt.pts, gt.name];
    let n = 0;
    const done = () => {
      if (++n < list.length) return;
      const h = (t: Inscription) => { const b = t.bounds(); return b[3] - b[1]; };
      const gap = 10 * k * u, pgap = 9 * k * u;
      const textH = h(gt.role) + gap * 0.6 + h(gt.when) + gap * 1.6 + gt.pts.reduce((a, p) => a + h(p), 0) + pgap * (gt.pts.length - 1);
      const Ho = (textH + pad * 2) / W; // opening height, in widths
      const nb = gt.name.bounds();
      const hp = Math.max(0.12, ((nb[3] - nb[1]) + 18 * k * u) / W);
      const wp = Math.max(0.3, ((nb[2] - nb[0]) + 40 * k * u) / W);
      const { geo, top, plaqueY } = toriiGeometry(Ho, hp, ph ? 0.1 : 0.14);
      gt.torii.geometry.dispose();
      gt.torii.geometry = geo;
      // the gate is placed by the centre of its opening
      const c = f.at(x, y, D);
      gt.center.copy(c);
      gt.g.position.copy(c).addScaledVector(f.up, -Ho * W / 2);
      gt.g.quaternion.copy(f.quat);
      gt.g.scale.setScalar(W);
      gt.portal.position.set(0, Ho / 2, 0);
      gt.portal.scale.set(1.0, Ho, 1);
      gt.pu.uAspect.value.set(1, Ho);
      gt.plaque.fit(wp, hp * 0.92);
      gt.plaque.position.set(0, plaqueY, 0.02);
      gt.normal.copy(f.fwd).negate();
      gt.planeZ = c.z;
      // words on the portal, top-down
      let yy = (Ho * W) / 2 - pad;
      const put = (t: Inscription, yv: number, xv = 0) => {
        t.position.copy(c).addScaledVector(f.up, yv).addScaledVector(f.right, xv).addScaledVector(f.fwd, -0.04);
        t.quaternion.copy(f.quat);
      };
      put(gt.role, yy); yy -= h(gt.role) + gap * 0.6;
      put(gt.when, yy); yy -= h(gt.when) + gap * 1.6;
      gt.pts.forEach((p) => { put(p, yy, -inner / 2); yy -= h(p) + pgap; });
      // the name on the plaque
      const pc = c.clone().addScaledVector(f.up, -Ho * W / 2 + plaqueY * W).addScaledVector(f.fwd, -(0.02 + 0.07) * W);
      gt.name.position.copy(pc); gt.name.quaternion.copy(f.quat);
      // a rock under the gate, and two lanterns
      gt.rock.scale.set(W * 0.95, W * 0.7, W * 0.55);
      gt.rock.position.copy(c).addScaledVector(f.up, -Ho * W / 2 - 0.13 * W).addScaledVector(f.fwd, 0.05 * W);
      gt.lanterns.forEach((l, i) => {
        const sx = i ? 1 : -1;
        l.position.copy(c).addScaledVector(f.right, sx * W * 0.78).addScaledVector(f.up, -Ho * W * 0.2).addScaledVector(f.fwd, -0.3);
        l.quaternion.copy(f.quat);
        l.scale.setScalar(W * 0.16);
        l.userData.base = l.position.clone();
      });
      gt.g.userData.top = top;
    };
    list.forEach((t) => { t.sync(); afterSync(t, done); });
  }
  function layout(frames: (id: string) => Frame) {
    const k = ph ? clamp(innerWidth / 400, 0.92, 1.12) : clamp(innerHeight / 900, 0.9, 1.3);
    const D = 22;
    layoutGate(gates[0], frames('gate1'), ph ? 0 : 0.2, ph ? -0.06 : -0.06, D, k);
    layoutGate(gates[1], frames('gate2'), 0, -0.06, D, k);
    // tablet
    const f = frames(tabletBeat);
    const Dt = ph ? 18 : 20;
    const u = f.unit(Dt);
    const W = (ph ? Math.min(innerWidth * 0.76, 330) : 300 * k) * u;
    tk.fontSize = 10.5 * k * u; tk.maxWidth = W * 0.86;
    tt.fontSize = (ph ? 32 : 34) * k * u; tt.maxWidth = W * 0.86;
    tb.fontSize = (ph ? 14 : 14) * k * u; tb.maxWidth = W * 0.84;
    let n = 0;
    const done = () => {
      if (++n < 3) return;
      const h = (t: Inscription) => { const b = t.bounds(); return b[3] - b[1]; };
      const pad = 26 * k * u, gap = 12 * k * u;
      const H = pad * 2 + h(tk) + gap * 0.7 + h(tt) + gap + h(tb);
      tablet.fit(W, H);
      const c = f.at(ph ? 0 : -0.66, ph ? 0.08 : 0.0, Dt);
      tablet.position.copy(c).addScaledVector(f.fwd, 0.31);
      tablet.quaternion.copy(f.quat).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ph ? 0 : 0.14, 0)));
      const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(tablet.quaternion);
      const fw = new THREE.Vector3(0, 0, -1).applyQuaternion(tablet.quaternion);
      let y = H / 2 - pad;
      const put = (t: Inscription, yv: number) => { t.position.copy(c).addScaledVector(upv, yv).addScaledVector(fw, -0.02); t.quaternion.copy(tablet.quaternion); };
      put(tk, y); y -= h(tk) + gap * 0.7;
      put(tt, y); y -= h(tt) + gap;
      put(tb, y);
      tabletRock.scale.set(W * 0.5, W * 0.2, W * 0.3);
      tabletRock.position.copy(c).addScaledVector(upv, -H / 2 - 0.05);
    };
    [tk, tt, tb].forEach((t) => { t.sync(); afterSync(t, done); });
  }

  // ---------------------------------------------------------------- per frame
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v4 = new THREE.Vector3(), e4 = new THREE.Euler();
  const mod = {
    group, texts, clickables: [], layout, flash: 0,
    update(t: Tick) {
      const z = t.cam.position.z;
      const near = z < -250 && z > -500;
      group.visible = near;
      mod.flash = 0;
      if (!near) return;
      for (const gt of gates) {
        const rv = arrive(t.rel(gt.beat));
        gt.pu.uOn.value = clamp(rv * 1.4, 0, 1);
        gt.plaque.runes = rv;
        gt.name.reveal = clamp(rv * 1.3, 0, 1);
        gt.role.reveal = clamp((rv - 0.15) / 0.6, 0, 1);
        gt.when.reveal = clamp((rv - 0.22) / 0.6, 0, 1);
        gt.pts.forEach((p, i) => { p.reveal = clamp((rv - 0.3 - i * 0.1) / 0.6, 0, 1); });
        // crossing the portal: ripple, a swell of light, then the words and the membrane let go
        const dz = z - gt.planeZ; // positive in front of the gate
        const cross = Math.exp(-dz * dz / 9);
        mod.flash = Math.max(mod.flash, cross * gt.pu.uOn.value);
        gt.pu.uRipple.value = cross;
        const behind = clamp(-dz / 1.5, 0, 1);
        const fade = clamp(dz / 3.2, 0, 1);
        gt.pu.uFade.value = 1 - behind;
        [gt.role, gt.when, ...gt.pts].forEach((p) => { p.fade = fade; });
        gt.lanterns.forEach((l, i) => {
          if (!l.userData.base) return;
          l.position.copy(l.userData.base);
          l.position.y += Math.sin(t.time * 0.9 + i * 2.1) * 0.12;
          (l.material as THREE.ShaderMaterial).uniforms.uAlpha.value = 0.4 + 0.6 * rv;
        });
      }
      const rt = arrive(t.rel(tabletBeat));
      tablet.runes = rt;
      tk.reveal = rt; tt.reveal = clamp((rt - 0.08) / 0.8, 0, 1); tb.reveal = clamp((rt - 0.16) / 0.8, 0, 1);
      ruinData.forEach((d, i) => {
        e4.set(d.r.x + t.time * 0.03 * d.w, d.r.y + t.time * 0.02, d.r.z);
        q4.setFromEuler(e4);
        v4.copy(d.p); v4.y += Math.sin(t.time * 0.2 + d.w * 9) * 0.5;
        m4.compose(v4, q4, d.s);
        ruins.setMatrixAt(i, m4);
      });
      ruins.instanceMatrix.needsUpdate = true;
      for (const m of mists) m.quaternion.copy(t.cam.quaternion);
    },
  };
  return mod;
}
