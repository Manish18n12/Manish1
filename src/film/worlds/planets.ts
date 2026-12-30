import * as THREE from 'three';
import { NOISE, U, rng, clamp, Layout } from '../shared';
import { Inscription, afterSync } from '../text';
import { Frame } from '../rig';
import { arrive, Tick, WorldModule } from './types';
import { Clickable } from '../input';
import { HoloPanel, Pill } from './holo';
import { landMaterial, paint } from './islands';
import { vnoise } from '../noise';
import { LINES, PROJECTS, CHAPTERS } from '../content';

// Chapter IV. A young star system: every planet is a product. The camera visits them one by
// one; beside each, a glass panel says what it is, what it is made of, and where to see it.

const PLANET_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const PLANET_FRAG = /* glsl */ `
uniform sampler2D tCol;
uniform sampler2D tAux; // r: glow, g: height, b: clouds
uniform vec3 uLight;
uniform vec3 uCamPos;
uniform vec3 uAtmo;
uniform vec3 uEmisColor;
uniform float uEmis;
uniform float uCloud;
uniform float uSea;     // > 0: water below this height shines
uniform float uBump;
uniform float uTime;
uniform float uHover;
uniform float uSpin;
varying vec3 vN;
varying vec3 vW;
varying vec2 vUv;
vec3 bump(vec3 n, float h) {
  vec3 dpx = dFdx(vW), dpy = dFdy(vW);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (dhx * r1 + dhy * r2);
  return normalize(abs(det) * n - g * uBump);
}
void main() {
  vec2 uv = vec2(vUv.x + uSpin, vUv.y);
  vec3 alb = texture2D(tCol, uv).rgb;
  vec3 aux = texture2D(tAux, uv).rgb;
  vec3 n0 = normalize(vN);
  vec3 n = bump(n0, aux.g);
  vec3 v = normalize(uCamPos - vW);
  vec3 L = normalize(uLight);
  float ndl = dot(n, L);
  float ndl0 = dot(n0, L);
  float lit = smoothstep(-0.08, 0.55, ndl);
  float day = smoothstep(-0.2, 0.25, ndl0);
  vec3 col = alb * (0.012 + 1.25 * lit);
  // water catches the sun
  if (uSea > 0.0) {
    float water = 1.0 - smoothstep(uSea * 0.5, uSea, aux.g);
    float sp = pow(max(dot(reflect(-L, n0), v), 0.0), 60.0);
    col += vec3(1.4, 1.25, 1.0) * sp * water * day * 0.9;
    col += vec3(0.05, 0.12, 0.2) * water * day * pow(1.0 - max(dot(n0, v), 0.0), 2.0);
  }
  // clouds drift a little faster than the ground
  if (uCloud > 0.0) {
    float cl = texture2D(tAux, vec2(vUv.x + uSpin * 1.35 + uTime * 0.0015, vUv.y)).b;
    float c = smoothstep(0.5, 0.95, cl) * uCloud;
    col = mix(col, vec3(0.92, 0.94, 1.0) * (0.015 + 1.15 * smoothstep(-0.1, 0.5, ndl0)), c);
  }
  // what glows: lava seams, circuit light. Brightest on the night side.
  col += uEmisColor * aux.r * uEmis * (0.25 + 0.75 * (1.0 - day));
  // atmosphere: a thin lit rim, warm where the sun is
  float fr = pow(1.0 - max(dot(n0, v), 0.0), 3.0);
  col += uAtmo * fr * (0.15 + 1.4 * smoothstep(-0.35, 0.6, ndl0)) * (1.0 + uHover * 0.8);
  gl_FragColor = vec4(col, 1.0);
}`;
const HALO_FRAG = /* glsl */ `
uniform vec3 uLight;
uniform vec3 uCamPos;
uniform vec3 uAtmo;
uniform float uHover;
varying vec3 vN;
varying vec3 vW;
void main() {
  // drawn on the inside of a slightly larger shell: brightest against the limb, fading outward
  vec3 n = normalize(vN);
  vec3 v = normalize(uCamPos - vW);
  float x = clamp(-dot(n, v), 0.0, 1.0);
  float g = pow(smoothstep(0.0, 0.34, x), 1.8);
  float sun = smoothstep(-0.5, 0.6, dot(n, normalize(uLight)));
  vec3 c = uAtmo * g * (0.08 + 0.9 * sun) * (1.0 + uHover * 0.8);
  gl_FragColor = vec4(c, 1.0);
}`;
const RING_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vW;
void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const RING_FRAG = /* glsl */ `
uniform vec3 uLight;
uniform vec3 uCenter;
uniform float uR;
varying vec2 vUv;
varying vec3 vW;
${NOISE}
void main() {
  float r = vUv.x;
  float bands = 0.5 + 0.5 * sin(r * 110.0 + snoise(vec3(r * 40.0, 0.0, 0.0)) * 2.5);
  float gaps = smoothstep(0.06, 0.1, abs(r - 0.38)) * smoothstep(0.015, 0.035, abs(r - 0.72));
  float a = (0.2 + 0.6 * bands) * gaps * smoothstep(0.0, 0.06, r) * smoothstep(1.0, 0.86, r);
  // the planet's shadow falls across the rings
  vec3 L = normalize(uLight);
  vec3 p = vW - uCenter;
  float along = dot(p, -L);
  float perp = length(p + L * along);
  float shadow = (along > 0.0 && perp < uR) ? 0.15 : 1.0;
  vec3 c = mix(vec3(0.8, 0.7, 0.9), vec3(1.0, 0.9, 0.8), bands) * 0.9 * shadow;
  gl_FragColor = vec4(c * a, a);
}`;

const LOOKS = {
  forming: { atmo: new THREE.Color(1.3, 0.55, 0.28), emis: new THREE.Color(2.6, 0.85, 0.25), emisK: 1.0, cloud: 0, sea: 0, bump: 0.035 },
  ocean: { atmo: new THREE.Color(0.35, 0.75, 1.6), emis: new THREE.Color(0, 0, 0), emisK: 0, cloud: 0.62, sea: 0.04, bump: 0.02 },
  forge: { atmo: new THREE.Color(0.45, 1.1, 1.6), emis: new THREE.Color(0.35, 1.7, 2.4), emisK: 1.0, cloud: 0, sea: 0, bump: 0.03 },
  desert: { atmo: new THREE.Color(1.35, 0.85, 0.5), emis: new THREE.Color(0, 0, 0), emisK: 0, cloud: 0.35, sea: 0, bump: 0.04 },
  giant: { atmo: new THREE.Color(0.85, 0.65, 1.5), emis: new THREE.Color(0, 0, 0), emisK: 0, cloud: 0, sea: 0, bump: 0.0 },
};
const KINDS = ['forming', 'ocean', 'forge', 'desert', 'giant'] as const;
const STAR = new THREE.Vector3(-200, 60, -400);

interface World {
  g: THREE.Group;
  body: THREE.Mesh;
  halo: THREE.Mesh;
  u: Record<string, THREE.IUniform>;
  hu: Record<string, THREE.IUniform>;
  panel: HoloPanel;
  pill: Pill;
  kicker: Inscription;
  title: Inscription;
  body2: Inscription;
  stack: Inscription;
  link: Inscription;
  beat: string;
  hoverT: number;
  hover: number;
  spin: number;
  rad: number;
}

export function buildPlanets(o: { layout: Layout; tex: (u: string, srgb?: boolean) => THREE.Texture; fly: (beat: string) => void }): WorldModule {
  const ph = o.layout === 'ph';
  const group = new THREE.Group();
  const R = rng(404);
  const sphere = new THREE.SphereGeometry(1, ph ? 72 : 112, ph ? 48 : 72);
  const blank = new THREE.DataTexture(new Uint8Array([40, 40, 50, 255]), 1, 1);
  blank.needsUpdate = true;
  const clickables: Clickable[] = [];
  const v = ph ? 'ph' : 'pc';

  const worlds: World[] = PROJECTS.map((p, i) => {
    const kind = KINDS[i];
    const look = LOOKS[kind];
    const u = {
      tCol: { value: blank as THREE.Texture }, tAux: { value: blank as THREE.Texture }, uLight: { value: new THREE.Vector3(0, 0, 1) }, uCamPos: U.uCamPos,
      uAtmo: { value: look.atmo }, uEmisColor: { value: look.emis }, uEmis: { value: look.emisK }, uCloud: { value: look.cloud }, uSea: { value: look.sea },
      uBump: { value: look.bump }, uTime: U.uTime, uHover: { value: 0 }, uSpin: { value: R() },
    };
    const body = new THREE.Mesh(sphere, new THREE.ShaderMaterial({ vertexShader: PLANET_VERT, fragmentShader: PLANET_FRAG, uniforms: u }));
    const hu = { uLight: u.uLight, uCamPos: U.uCamPos, uAtmo: { value: look.atmo }, uHover: u.uHover };
    const halo = new THREE.Mesh(sphere, new THREE.ShaderMaterial({ vertexShader: PLANET_VERT, fragmentShader: HALO_FRAG, uniforms: hu, transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(1.07);
    const g = new THREE.Group();
    g.add(body, halo);
    g.rotation.z = (R() - 0.5) * 0.5;
    group.add(g);
    if (kind === 'giant') {
      const rg = new THREE.RingGeometry(1.35, 2.4, 180, 1);
      const uv = rg.getAttribute('uv') as THREE.BufferAttribute, pp = rg.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < pp.count; k++) { const rr = Math.hypot(pp.getX(k), pp.getY(k)); uv.setXY(k, (rr - 1.35) / (2.4 - 1.35), 0); }
      const ru = { uLight: u.uLight, uCenter: { value: new THREE.Vector3() }, uR: { value: 1 } };
      const ring = new THREE.Mesh(rg, new THREE.ShaderMaterial({ vertexShader: RING_VERT, fragmentShader: RING_FRAG, uniforms: ru, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
      ring.rotation.x = -Math.PI / 2 + 0.38;
      g.add(ring);
      g.userData.ring = ru;
    }
    const panel = new HoloPanel(look.atmo.clone().multiplyScalar(0.9));
    const pill = new Pill(look.atmo.clone().multiplyScalar(1.1));
    const kicker = new Inscription({ text: (p as { team?: string }).team ? `${p.world}  ·  ${(p as { team?: string }).team}` : p.world, style: 'kicker', size: 1, align: 'left', anchorY: 'top' });
    const title = new Inscription({ text: p.title, style: 'title', size: 1, align: 'left', anchorY: 'top' });
    const body2 = new Inscription({ text: p.line, style: 'body', size: 1, align: 'left', anchorY: 'top' });
    const stack = new Inscription({ text: p.stack.join('  ·  '), style: 'small', size: 1, align: 'left', anchorY: 'top' });
    const label = p.label || (p.link.includes('github.com') ? 'Code on GitHub' : 'Open');
    const link = new Inscription({ text: `${label}  ›`, style: 'kicker', size: 1, align: 'center', anchorY: 'middle' });
    group.add(panel, pill, kicker, title, body2, stack, link);
    const w: World = { g, body, halo, u, hu, panel, pill, kicker, title, body2, stack, link, beat: `p${i}`, hoverT: 0, hover: 0, spin: 0.004 + R() * 0.004, rad: 1 };
    clickables.push({ mesh: pill, label: `${label}: ${p.title}`, href: p.link, hover: (on) => { pill.hoverT = on ? 1 : 0; } });
    clickables.push({ mesh: body, label: `Fly to ${p.title}`, action: () => o.fly(w.beat), hover: (on) => { w.hoverT = on ? 1 : 0; } });
    return w;
  });

  // the chapter's own panel, at the overview
  const ch = CHAPTERS[4];
  const cPanel = new HoloPanel(new THREE.Color(1.2, 0.8, 0.5));
  const ck = new Inscription({ text: ch.numeral, style: 'kicker', size: 1, align: 'left', anchorY: 'top' });
  const ct = new Inscription({ text: ch.name, style: 'title', size: 1, align: 'left', anchorY: 'top' });
  const cb = new Inscription({ text: LINES.worlds, style: 'body', size: 1, align: 'left', anchorY: 'top' });
  const chint = new Inscription({ text: ph ? 'Tap a planet to fly to it' : 'Click a planet to fly to it', style: 'small', size: 1, align: 'left', anchorY: 'top' });
  group.add(cPanel, ck, ct, cb, chint);

  // asteroids drifting through the system
  const rockGeo = new THREE.IcosahedronGeometry(1, 2);
  const rp = rockGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let k = 0; k < rp.count; k++) { const x = rp.getX(k), y = rp.getY(k), z = rp.getZ(k); const d = 1 + 0.35 * vnoise(x * 1.7, y * 1.7, z * 1.7); rp.setXYZ(k, x * d, y * d * 0.8, z * d); }
  rockGeo.computeVertexNormals();
  paint(rockGeo, new THREE.Color(0.42, 0.36, 0.34), 0.5);
  const AN = ph ? 120 : 220;
  const rocks = new THREE.InstancedMesh(rockGeo, landMaterial(), AN);
  const rockData: { p: THREE.Vector3; s: number; r: THREE.Euler; w: number }[] = [];
  for (let k = 0; k < AN; k++) {
    // a belt below the eye line and a thinner one above, never in front of a lens
    const t = R();
    const above = R() < 0.3;
    const p = new THREE.Vector3(-70 + t * 150 + (R() - 0.5) * 30, above ? 20 + R() * 8 : -19 + (R() - 0.5) * 9, -490 - t * 200 + (R() - 0.5) * 40);
    rockData.push({ p, s: 0.08 + Math.pow(R(), 3) * 0.8, r: new THREE.Euler(R() * 6, R() * 6, R() * 6), w: R() });
  }
  rocks.frustumCulled = false;
  group.add(rocks);

  const texts = [...worlds.flatMap((w) => [w.kicker, w.title, w.body2, w.stack, w.link]), ck, ct, cb, chint];

  // ---------------------------------------------------------------- layout
  function fillPanel(panel: HoloPanel, f: Frame, x: number, y: number, D: number, widthPx: number, k: number, list: Inscription[], gaps: number[], pill?: { p: Pill; t: Inscription }, yaw = 0) {
    const u = f.unit(D);
    const W = widthPx * u;
    const pad = (ph ? 20 : 28) * k * u;
    const inner = W - pad * 2;
    list.forEach((t) => { t.maxWidth = inner; });
    const all = pill ? [...list, pill.t] : list;
    let n = 0;
    const done = () => {
      if (++n < all.length) return;
      const h = (t: Inscription) => { const b = t.bounds(); return b[3] - b[1]; };
      let H = pad * 2 + list.reduce((a, t) => a + h(t), 0) + gaps.reduce((a, b) => a + b, 0);
      let ph2 = 0, pw = 0;
      if (pill) {
        const b = pill.t.bounds();
        ph2 = (ph ? 40 : 40) * k * u; pw = (b[2] - b[0]) + 44 * k * u;
        H += ph2 + 16 * k * u;
      }
      panel.fit(W, H);
      const c = f.at(x, y, D);
      const q = f.quat.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)));
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), fw = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      panel.position.copy(c); panel.quaternion.copy(q);
      let yy = H / 2 - pad;
      list.forEach((t, i) => {
        t.position.copy(c).addScaledVector(up, yy).addScaledVector(right, -inner / 2).addScaledVector(fw, -0.03);
        t.quaternion.copy(q);
        yy -= h(t) + (gaps[i] || 0);
      });
      if (pill) {
        yy -= 16 * k * u - (gaps[list.length - 1] || 0);
        const pc = c.clone().addScaledVector(up, yy - ph2 / 2).addScaledVector(right, -inner / 2 + pw / 2).addScaledVector(fw, -0.04);
        pill.p.fit(pw, ph2); pill.p.position.copy(pc); pill.p.quaternion.copy(q);
        pill.t.position.copy(pc).addScaledVector(fw, -0.02); pill.t.quaternion.copy(q);
      }
    };
    all.forEach((t) => { t.sync(); afterSync(t, done); });
  }
  function layout(frames: (id: string) => Frame) {
    const k = ph ? clamp(innerWidth / 400, 0.92, 1.12) : clamp(innerHeight / 900, 0.9, 1.3);
    worlds.forEach((w, i) => {
      const f = frames(w.beat);
      const Dp = 32;
      const big = i === 4;
      const c = ph ? f.at(0, 0.44, Dp) : f.at(0.36, 0.02, Dp);
      const rad = ph ? f.halfW(Dp) * (big ? 0.5 : 0.66) : (Dp * f.tanY) * (big ? 0.36 : 0.5);
      w.g.position.copy(c);
      w.g.scale.setScalar(rad);
      w.rad = rad;
      w.u.uLight.value.copy(STAR).sub(c).normalize();
      if (w.g.userData.ring) { w.g.userData.ring.uCenter.value.copy(c); w.g.userData.ring.uR.value = rad; }
      const D = 16;
      const u = f.unit(D);
      w.kicker.fontSize = 10.5 * k * u;
      w.title.fontSize = (ph ? 30 : 38) * k * u;
      w.body2.fontSize = (ph ? 14 : 15) * k * u;
      w.stack.fontSize = (ph ? 9.5 : 10) * k * u; w.stack.lineHeight = 1.6;
      w.link.fontSize = 10.5 * k * u;
      fillPanel(w.panel, f, ph ? 0 : -0.5, ph ? -0.42 : 0.0, D, ph ? Math.min(innerWidth * 0.86, 360) : 400 * k, k, [w.kicker, w.title, w.body2, w.stack], [10 * k * u, 12 * k * u, 14 * k * u, 0], { p: w.pill, t: w.link }, ph ? 0 : 0.12);
    });
    const f = frames('system');
    const D = 16, u = f.unit(D);
    ck.fontSize = 10.5 * k * u; ct.fontSize = (ph ? 32 : 40) * k * u; cb.fontSize = (ph ? 14 : 15) * k * u; chint.fontSize = 9.5 * k * u;
    fillPanel(cPanel, f, ph ? 0 : -0.56, ph ? -0.5 : -0.06, D, ph ? Math.min(innerWidth * 0.86, 360) : 380 * k, k, [ck, ct, cb, chint], [10 * k * u, 12 * k * u, 14 * k * u, 0], undefined, ph ? 0 : 0.14);
  }

  let warmed = false;
  function warm() {
    if (warmed) return;
    warmed = true;
    worlds.forEach((w, i) => {
      const kind = KINDS[i];
      const a = o.tex(`/film/planets/${kind}_${v}.webp`), b = o.tex(`/film/planets/${kind}_aux_${v}.webp`, false);
      // the maps wrap around the globe; spinning moves u past 1
      for (const t of [a, b]) { t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; }
      w.u.tCol.value = a; w.u.tAux.value = b;
    });
  }

  // ---------------------------------------------------------------- per frame
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v4 = new THREE.Vector3(), e4 = new THREE.Euler(), s4 = new THREE.Vector3();
  return {
    group, texts, clickables, layout, warm,
    update(t: Tick) {
      const z = t.cam.position.z;
      const near = z < -400 && z > -820;
      group.visible = near;
      if (z < -300) warm();
      if (!near) return;
      const rs = arrive(t.rel('system'));
      cPanel.on = rs;
      ck.reveal = clamp(rs * 1.3 - 0.1, 0, 1); ct.reveal = clamp(rs * 1.3 - 0.2, 0, 1); cb.reveal = clamp(rs * 1.3 - 0.3, 0, 1); chint.reveal = clamp(rs * 1.3 - 0.4, 0, 1);
      worlds.forEach((w, i) => {
        w.u.uSpin.value += t.dt * w.spin * 0.25;
        w.hover += (w.hoverT - w.hover) * (1 - Math.exp(-t.dt * 8));
        w.u.uHover.value = w.hover;
        const r = arrive(t.rel(w.beat));
        w.panel.on = r;
        w.kicker.reveal = clamp(r * 1.4 - 0.15, 0, 1);
        w.title.reveal = clamp(r * 1.4 - 0.25, 0, 1);
        w.body2.reveal = clamp(r * 1.4 - 0.35, 0, 1);
        w.stack.reveal = clamp(r * 1.4 - 0.45, 0, 1);
        w.link.reveal = clamp(r * 1.4 - 0.5, 0, 1);
        w.pill.on = clamp(r * 1.4 - 0.45, 0, 1);
        w.pill.tick(t.dt);
        w.body.userData.alpha = 1;
        void i;
      });
      rockData.forEach((d, i) => {
        e4.set(d.r.x + t.time * 0.05 * d.w, d.r.y + t.time * 0.03, d.r.z);
        q4.setFromEuler(e4);
        v4.copy(d.p);
        m4.compose(v4, q4, s4.setScalar(d.s));
        rocks.setMatrixAt(i, m4);
      });
      rocks.instanceMatrix.needsUpdate = true;
    },
  };
}
