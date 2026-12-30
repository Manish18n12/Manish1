import * as THREE from 'three';
import { NOISE, U, rng, clamp, Layout } from '../shared';
import { Inscription, afterSync } from '../text';
import { Frame } from '../rig';
import { arrive, Tick, WorldModule } from './types';
import { Clickable } from '../input';
import { LINES, SKILL_GROUPS, CHAPTERS } from '../content';

// Chapter II. An arcane array hanging in the violet dark: a master circle carries the chapter,
// six circles of skill turn around it. Each circle draws itself on as the camera arrives,
// ring by ring, and the words are written inside it.

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const CIRCLE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uReveal;
uniform float uSpin;
uniform float uSides;
uniform float uSeed;
uniform vec3 uColor;
uniform vec3 uColor2;
uniform float uHover;
uniform float uInner; // where the decoration stops, toward the centre
uniform float uAlpha;
uniform float uCells;
varying vec2 vUv;
${NOISE}
float line(float d, float w) { float aa = fwidth(d) * 1.2; return 1.0 - smoothstep(w - aa, w + aa, abs(d)); }
float glowAt(float d, float w) { return exp(-d * d / (w * w)); }
float poly(vec2 p, float n, float R, float rot) {
  float a = atan(p.y, p.x) + rot;
  float seg = 6.2831853 / n;
  float k = mod(a, seg) - seg * 0.5;
  return length(p) * cos(k) - R * cos(seg * 0.5);
}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.04) discard;
  float a = atan(p.y, p.x);
  float aa = a / 6.2831853 + 0.5;
  // draw-on: a sweep that starts at the top and runs clockwise, with a hot leading edge
  float sweep = fract(0.25 - aa + 1.0);
  float vis = 1.0 - smoothstep(uReveal - 0.012, uReveal, sweep);
  float head = exp(-pow((sweep - uReveal) / 0.014, 2.0)) * (1.0 - smoothstep(0.96, 1.0, uReveal)) * step(0.001, uReveal);
  float t1 = uSpin * 0.5, t2 = -uSpin * 0.8, t3 = uSpin * 1.3;
  float L = 0.0, G = 0.0, F = 0.0;
  // outer rings with a tick crown
  L += line(r - 0.985, 0.0055);
  L += line(r - 0.952, 0.0022) * 0.8;
  float ta = fract((aa + t1) * 120.0);
  float major = step(0.9, fract((aa + t1) * 12.0 + 0.04));
  float tick = step(ta, 0.14) * step(0.955, r) * step(r, 0.982 - (1.0 - major) * 0.012);
  L += tick * (0.55 + major * 0.45);
  G += glowAt(r - 0.985, 0.03) * 0.6;
  // a band of runes turning the other way
  float cells = uCells;
  float cu = fract((aa + t2) * cells);
  float ci = floor((aa + t2) * cells);
  float cv = (r - 0.808) / 0.112;
  float inBand = step(0.0, cv) * step(cv, 1.0);
  vec2 g = vec2(cu, cv);
  float h1 = fract(sin((ci + uSeed * 13.0) * 12.9898) * 43758.5453);
  float h2 = fract(sin((ci + uSeed * 7.0) * 78.233) * 12345.678);
  float h3 = fract(sin((ci + uSeed * 3.0) * 39.425) * 5432.1);
  float sw = 0.075;
  float rune = 0.0;
  rune = max(rune, step(abs(g.x - (h1 < 0.5 ? 0.32 : 0.68)), sw) * step(0.18, g.y) * step(g.y, 0.82));
  rune = max(rune, step(abs(g.y - (h2 < 0.33 ? 0.3 : h2 < 0.66 ? 0.5 : 0.7)), sw * 0.9) * step(0.2, g.x) * step(g.x, 0.8));
  rune = max(rune, step(h3, 0.5) * step(abs(length(g - vec2(0.5, 0.5)) - 0.22), sw * 0.8));
  rune = max(rune, step(0.7, h3) * step(abs((g.x - 0.2) - (g.y - 0.2)), sw) * step(0.2, g.x) * step(g.x, 0.8));
  L += rune * inBand * 0.85;
  L += line(r - 0.8, 0.0022) * 0.9;
  L += line(r - 0.926, 0.0018) * 0.6;
  // a dashed ring and the figure: two polygons make a star
  float dash = step(0.45, fract((aa + t3) * 90.0));
  L += line(r - 0.775, 0.0016) * dash * 0.75;
  float fig = line(poly(p, uSides, 0.765, uSpin * 0.25), 0.0028) + line(poly(p, uSides, 0.765, uSpin * 0.25 + 3.14159265 / uSides), 0.0028);
  F += fig * step(uInner, r);
  // nodes at the star's points
  for (int i = 0; i < 8; i++) {
    if (float(i) >= uSides) break;
    float ang = float(i) / uSides * 6.2831853 - uSpin * 0.25;
    vec2 q = vec2(cos(ang), sin(ang)) * 0.765;
    float d = length(p - q);
    L += line(d - 0.022, 0.0025) * 0.9;
    G += glowAt(d, 0.03) * 0.5;
  }
  // inner ring hugging the words
  L += line(r - uInner, 0.0018) * 0.55;
  float sh = 0.85 + 0.15 * sin(uTime * 1.7 + uSeed * 3.0);
  vec3 col = uColor * (L * 1.25 + F * 0.38) * sh + uColor2 * G * 0.5;
  col *= vis * (1.0 + uHover * 0.7);
  col += uColor2 * head * smoothstep(0.75, 1.0, r) * 2.2;
  // a faint wash of colour inside, so the circle reads as one object
  col += uColor * 0.035 * smoothstep(1.0, 0.0, r) * smoothstep(0.3, 1.0, uReveal);
  gl_FragColor = vec4(col * uAlpha, 1.0);
}`;

const BACK_FRAG = /* glsl */ `
uniform float uAlpha;
uniform vec3 uTint;
varying vec2 vUv;
void main() {
  float r = length(vUv * 2.0 - 1.0);
  float a = smoothstep(1.0, 0.55, r) * 0.86 * uAlpha;
  gl_FragColor = vec4(mix(vec3(0.012, 0.01, 0.03), uTint * 0.05, 0.5), a);
}`;

const SPARK_VERT = /* glsl */ `
attribute vec3 aSeed;
attribute vec3 aColor;
uniform float uTime;
uniform float uScale;
uniform float uAlpha;
uniform vec3 uBox;
uniform vec3 uCenter;
varying vec3 vC;
varying float vA;
void main() {
  vec3 p = aSeed * uBox;
  p.y = mod(p.y + uTime * (0.6 + fract(aSeed.x * 17.0) * 1.2) + uBox.y, uBox.y * 2.0) - uBox.y;
  p.x += sin(uTime * 0.7 + aSeed.z * 9.0) * 0.6;
  vec4 mv = modelViewMatrix * vec4(p + uCenter, 1.0);
  gl_Position = projectionMatrix * mv;
  float life = 1.0 - abs(p.y / uBox.y);
  vA = life * uAlpha * (0.4 + 0.6 * fract(aSeed.y * 31.0));
  vC = aColor;
  gl_PointSize = uScale * (1.2 + 2.2 * fract(aSeed.z * 7.0)) * (30.0 / -mv.z);
}`;
const SPARK_FRAG = /* glsl */ `
varying vec3 vC;
varying float vA;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = exp(-d * d * 22.0) * vA;
  gl_FragColor = vec4(vC * a, 1.0);
}`;

const PALETTE: [THREE.Color, THREE.Color, number][] = [
  [new THREE.Color(1.1, 0.55, 2.1), new THREE.Color(1.9, 0.9, 2.6), 6], // AI: violet
  [new THREE.Color(0.35, 1.5, 2.1), new THREE.Color(0.7, 2.0, 2.6), 3], // languages: cyan
  [new THREE.Color(2.0, 1.25, 0.45), new THREE.Color(2.6, 1.8, 0.8), 4], // backend: gold
  [new THREE.Color(0.4, 1.8, 1.25), new THREE.Color(0.8, 2.4, 1.7), 5], // frontend: teal
  [new THREE.Color(0.55, 0.85, 2.3), new THREE.Color(0.9, 1.3, 2.8), 7], // data: blue
  [new THREE.Color(2.1, 0.7, 0.8), new THREE.Color(2.7, 1.2, 1.2), 8], // devops: rose
];

interface Circ {
  g: THREE.Group;
  ring: THREE.Mesh;
  back: THREE.Mesh;
  u: Record<string, THREE.IUniform>;
  bu: Record<string, THREE.IUniform>;
  texts: Inscription[];
  beat: string;
  delay: number;
  hover: number;
  hoverT: number;
  bob: number;
  spin: number;
  base: THREE.Vector3;
  q: THREE.Quaternion;
}

export function buildCircles(o: { layout: Layout }): WorldModule {
  const ph = o.layout === 'ph';
  const group = new THREE.Group();
  const R = rng(77);
  const plane = new THREE.PlaneGeometry(2, 2);
  const circles: Circ[] = [];
  const clickables: Clickable[] = [];

  function makeCircle(color: THREE.Color, color2: THREE.Color, sides: number, inner: number, seed: number, beat: string, delay: number): Circ {
    const u = {
      uTime: U.uTime, uReveal: { value: 0 }, uSpin: { value: R() * 6 }, uSides: { value: sides }, uSeed: { value: seed },
      uColor: { value: color }, uColor2: { value: color2 }, uHover: { value: 0 }, uInner: { value: inner }, uAlpha: { value: 1 }, uCells: { value: 36 },
    };
    const ring = new THREE.Mesh(plane, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: CIRCLE_FRAG, uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const bu = { uAlpha: { value: 0 }, uTint: { value: color } };
    const back = new THREE.Mesh(plane, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BACK_FRAG, uniforms: bu, transparent: true, depthWrite: false }));
    back.renderOrder = 8; ring.renderOrder = 9;
    const g = new THREE.Group();
    g.add(back, ring);
    group.add(g);
    const c: Circ = { g, ring, back, u, bu, texts: [], beat, delay, hover: 0, hoverT: 0, bob: R() * 6, spin: 0.05 + R() * 0.05, base: new THREE.Vector3(), q: new THREE.Quaternion() };
    circles.push(c);
    return c;
  }

  // the master circle: the chapter itself
  const ch = CHAPTERS[2];
  const master = makeCircle(new THREE.Color(0.85, 0.8, 1.9), new THREE.Color(1.3, 1.2, 2.6), 12, 0.74, 1.0, 'craft', 0);
  const mk = new Inscription({ text: ch.numeral, style: 'kicker', size: 1, align: 'center', anchorY: 'top' });
  const mt = new Inscription({ text: ch.name, style: 'title', size: 1, align: 'center', anchorY: 'top' });
  const mb = new Inscription({ text: LINES.craft, style: 'body', size: 1, align: 'center', anchorY: 'top' });
  master.texts.push(mk, mt, mb);
  [mk, mt, mb].forEach((t) => group.add(t));

  // six circles of skill
  const phoneBeat = ['craft2', 'craft2', 'craft3', 'craft3', 'craft4', 'craft4'];
  const skills = SKILL_GROUPS.map((sg, i) => {
    const [c1, c2, sides] = PALETTE[i];
    const c = makeCircle(c1, c2, sides, 0.7, 2 + i, ph ? phoneBeat[i] : 'craft', ph ? (i % 2) * 0.08 : 0.1 + i * 0.06);
    const name = new Inscription({ text: sg.name, style: 'carve', size: 1, align: 'center', anchorY: 'top', color: c2.clone().multiplyScalar(0.62) });
    const list = new Inscription({ text: sg.items.map((x) => x.replace(' (BM25 + embeddings)', '')).join('  ·  '), style: 'label', size: 1, align: 'center', anchorY: 'top' });
    c.texts.push(name, list);
    group.add(name, list);
    clickables.push({
      mesh: c.ring, label: `${sg.name}: ${sg.items.join(', ')}`,
      hover: (on) => { c.hoverT = on ? 1 : 0; },
      action: () => { c.hoverT = 1; c.u.uSpin.value += 0.8; window.setTimeout(() => { c.hoverT = 0; }, 900); },
    });
    return c;
  });

  // a great faint circle behind the array, and a second, tilted, far below
  const bg = makeCircle(new THREE.Color(0.35, 0.3, 0.9), new THREE.Color(0.5, 0.45, 1.2), 6, 0.3, 9, 'craft', 0.0);
  bg.ring.renderOrder = 2; bg.back.visible = false; bg.u.uCells.value = 120;
  const floor = makeCircle(new THREE.Color(0.55, 0.4, 1.4), new THREE.Color(0.8, 0.6, 1.8), 8, 0.25, 11, 'craft', 0.0);
  floor.ring.renderOrder = 2; floor.back.visible = false; floor.u.uCells.value = 96;

  // rising sparks of every colour
  const SN = ph ? 260 : 420;
  const seeds = new Float32Array(SN * 3), cols = new Float32Array(SN * 3);
  for (let i = 0; i < SN; i++) {
    seeds.set([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1], i * 3);
    const c = PALETTE[Math.floor(R() * 6)][1];
    cols.set([c.r * 0.6, c.g * 0.6, c.b * 0.6], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SN * 3), 3));
  sg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  sg.setAttribute('aColor', new THREE.BufferAttribute(cols, 3));
  const su = { uTime: U.uTime, uScale: { value: 1 }, uAlpha: { value: 1 }, uBox: { value: new THREE.Vector3(30, 18, 10) }, uCenter: { value: new THREE.Vector3() } };
  const sparks = new THREE.Points(sg, new THREE.ShaderMaterial({ vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, uniforms: su, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sparks.frustumCulled = false;
  sparks.renderOrder = 10;
  group.add(sparks);

  const texts = circles.flatMap((c) => c.texts);

  // ---------------------------------------------------------------- layout
  function placeCircle(c: Circ, f: Frame, x: number, y: number, D: number, rad: number, yaw: number) {
    c.base.copy(f.at(x, y, D));
    c.q.copy(f.quat).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)));
    c.g.position.copy(c.base);
    c.g.quaternion.copy(c.q);
    c.ring.scale.setScalar(rad * 1.0);
    c.back.scale.setScalar(rad * 0.86);
    c.g.userData.rad = rad;
  }
  function layout(frames: (id: string) => Frame) {
    const f = frames('craft');
    const D = ph ? 24 : 24;
    const u = f.unit(D);
    const k = ph ? clamp(innerWidth / 400, 0.92, 1.15) : clamp(innerHeight / 900, 0.92, 1.3);
    if (!ph) {
      // a hexagon of skills around the master circle
      const px = (v: number) => (v * k) / (f.hpx / 2); // px from centre to NDC (y)
      const pxX = (v: number) => (v * k) / ((f.hpx * f.aspect) / 2);
      const Rm = 172, Rs = 128;
      placeCircle(master, f, 0, px(-6), D, Rm * k * u, 0);
      const pos: [number, number][] = [[-218, 242], [218, 242], [372, -6], [218, -254], [-218, -254], [-372, -6]];
      skills.forEach((c, i) => {
        const [x, y] = pos[i];
        placeCircle(c, f, pxX(x), px(y), D, Rs * k * u, -Math.sign(x) * 0.16);
      });
      fillMaster(Rm * k * u, k * u, 228 * k * u);
      skills.forEach((c, i) => fillSkill(c, i, Rs * k * u, k * u, 160 * k * u));
      placeCircle(bg, f, 0, 0, D + 26, 620 * k * u * ((D + 26) / D), 0);
      placeCircle(floor, f, 0, -1.9, D + 4, 900 * k * u, 0);
      floor.q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.06, 0, 0)));
      floor.g.quaternion.copy(floor.q);
      su.uCenter.value.copy(f.at(0, 0, D + 2));
      su.uBox.value.set(34, 16, 8);
    } else {
      const W = innerWidth;
      const fm = f;
      const Rm = Math.min(W * 0.46, 190) ;
      placeCircle(master, fm, 0, 0.02, D, Rm * k * u, 0);
      fillMaster(Rm * k * u, k * u, Rm * 1.34 * u);
      const ids = ['craft2', 'craft2', 'craft3', 'craft3', 'craft4', 'craft4'];
      skills.forEach((c, i) => {
        const g = frames(ids[i]);
        const ug = g.unit(D);
        const Rs = Math.min(W * 0.4, 168);
        placeCircle(c, g, (i % 2 ? 0.08 : -0.08), i % 2 ? -0.42 : 0.42, D, Rs * ug, (i % 2 ? -0.1 : 0.1));
        fillSkill(c, i, Rs * ug, ug, Rs * 1.22 * ug);
      });
      const mid = frames('craft3');
      placeCircle(bg, mid, 0, 0, D + 30, 1400 * u, 0);
      placeCircle(floor, f, 0, 1.6, D + 10, 700 * u, 0);
      floor.q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.1, 0, 0)));
      floor.g.quaternion.copy(floor.q);
      su.uCenter.value.copy(frames('craft3').at(0, 0, D + 2));
      su.uBox.value.set(14, 52, 8);
      su.uScale.value = 1.1;
    }
  }
  function stack(c: Circ, list: Inscription[], gaps: number[]) {
    let n = 0;
    const place = () => {
      if (++n < list.length) return;
      const hs = list.map((t) => { const b = t.bounds(); return b[3] - b[1]; });
      const total = hs.reduce((a, b) => a + b, 0) + gaps.reduce((a, b) => a + b, 0);
      let y = total / 2;
      list.forEach((t, i) => { t.userData.y = y; y -= hs[i] + (gaps[i] || 0); });
      c.g.userData.ready = true;
    };
    list.forEach((t) => { t.sync(); afterSync(t, place); });
  }
  function fillMaster(rad: number, px: number, w: number) {
    mk.fontSize = (ph ? 10 : 10.5) * px; mk.maxWidth = w;
    mt.fontSize = (ph ? 34 : 40) * px; mt.maxWidth = w;
    mb.fontSize = (ph ? 13.5 : 13) * px; mb.maxWidth = w;
    stack(master, [mk, mt, mb], [10 * px, 12 * px]);
    void rad;
  }
  function fillSkill(c: Circ, i: number, rad: number, px: number, w: number) {
    const [name, list] = c.texts;
    const n = SKILL_GROUPS[i].items.length;
    name.fontSize = (ph ? 19 : 18) * px; name.maxWidth = w;
    list.fontSize = (n > 9 ? 11 : 12) * (ph ? 1.08 : 1) * px; list.maxWidth = w;
    list.lineHeight = 1.5;
    stack(c, [name, list], [9 * px]);
    void rad;
  }

  // ---------------------------------------------------------------- per frame
  const tmp = new THREE.Vector3(), up = new THREE.Vector3(), fw = new THREE.Vector3();
  return {
    group, texts, clickables, layout,
    update(t: Tick) {
      const z = t.cam.position.z;
      const near = z < -110 && z > -330;
      group.visible = near;
      if (!near) return;
      const dt = t.dt;
      for (const c of circles) {
        const rv = arrive(t.rel(c.beat), c.delay);
        // rings draw on a little ahead of the words
        c.u.uReveal.value = clamp(rv * 1.15, 0, 1);
        c.bu.uAlpha.value = rv;
        c.ring.userData.alpha = rv;
        c.hover += (c.hoverT - c.hover) * (1 - Math.exp(-dt * 8));
        c.u.uHover.value = c.hover;
        c.u.uSpin.value += dt * (c.spin + c.hover * 0.6);
        const bob = Math.sin(t.time * 0.55 + c.bob) * 0.18;
        up.set(0, 1, 0).applyQuaternion(c.q);
        fw.set(0, 0, 1).applyQuaternion(c.q);
        c.g.position.copy(c.base).addScaledVector(up, bob);
        const s = 1 + c.hover * 0.035;
        c.g.scale.setScalar(s);
        if (c.texts.length && c.g.userData.ready) {
          c.texts.forEach((tx, i) => {
            tmp.copy(c.g.position).addScaledVector(up, tx.userData.y * s).addScaledVector(fw, 0.05);
            tx.position.copy(tmp);
            tx.quaternion.copy(c.q);
            tx.scale.setScalar(s);
            tx.reveal = clamp((rv - 0.25 - i * 0.12) / 0.6, 0, 1);
          });
        }
      }
      bg.u.uAlpha.value = 0.24; floor.u.uAlpha.value = 0.4;
      su.uAlpha.value = arrive(t.rel('craft'), 0) * 0.9;
    },
  };
}
