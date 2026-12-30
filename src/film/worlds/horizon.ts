import * as THREE from 'three';
import { NOISE, U, clamp, Layout } from '../shared';
import { Inscription, afterSync } from '../text';
import { Frame } from '../rig';
import { arrive, Tick, WorldModule } from './types';
import { Clickable } from '../input';
import { HoloPanel, Pill } from './holo';
import { LINES, PROFILE, CHAPTERS } from '../content';

// Epilogue. A black hole with a burning disk: the light of the far side of the disk is bent
// up over the shadow and down beneath it. Each pixel traces a bent ray; the stars behind are
// bent by the final composite. Below it, the last panel: how to reach me.

const BH_VERT = /* glsl */ `
varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BH_FRAG = /* glsl */ `
uniform vec3 uCamPos;
uniform vec3 uCenter;
uniform mat3 uRot;      // world -> hole frame (disk in the xz plane)
uniform float uRs;      // Schwarzschild radius in world units
uniform float uTime;
uniform float uOn;
varying vec3 vW;
${NOISE}
#ifndef STEPS
#define STEPS 64
#endif
const float R_IN = 3.0;
const float R_OUT = 11.5;
const float R_BOUND = 14.0;
vec3 diskColor(float t) {
  // t: 0 hot inner edge .. 1 cool outer edge
  vec3 hot = vec3(1.0, 0.92, 0.78), warm = vec3(1.0, 0.56, 0.2), cool = vec3(0.7, 0.16, 0.05);
  return t < 0.4 ? mix(hot, warm, t / 0.4) : mix(warm, cool, (t - 0.4) / 0.6);
}
void main() {
  vec3 ro = uRot * (uCamPos - uCenter) / uRs;
  vec3 rd = normalize(uRot * normalize(vW - uCamPos));
  // straight-line tests first: most of the quad needs no bending at all
  float b0 = length(cross(ro, rd));
  float tp = -ro.y / rd.y;
  vec3 hp = ro + rd * tp;
  bool nearDisk = tp > 0.0 && length(hp.xz) < R_OUT * 1.25;
  if (b0 > 7.0 && !nearDisk) discard;
  // enter the bounding sphere
  float bq = dot(ro, rd);
  float cq = dot(ro, ro) - R_BOUND * R_BOUND;
  float disc = bq * bq - cq;
  if (disc < 0.0) discard;
  float t0 = max(-bq - sqrt(disc), 0.0);
  vec3 p = ro + rd * t0;
  vec3 v = rd;
  vec3 hv = cross(p, v);
  float h2 = dot(hv, hv);
  vec3 col = vec3(0.0);
  float a = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float r = length(p);
    float dt = clamp(0.085 * r, 0.03, 1.0);
    vec3 prev = p;
    v += -1.5 * h2 * p / pow(r, 5.0) * dt;
    p += v * dt;
    if (prev.y * p.y < 0.0) {
      float k = prev.y / (prev.y - p.y);
      vec3 q = mix(prev, p, k);
      float rq = length(q.xz);
      if (rq > R_IN * 0.92 && rq < R_OUT) {
        float t = clamp((rq - R_IN) / (R_OUT - R_IN), 0.0, 1.0);
        float ang = atan(q.z, q.x);
        float spin = uTime * 1.6 * pow(rq, -1.5) * 3.0;
        float n1 = snoise(vec3(rq * 1.1, cos(ang + spin) * 2.2, sin(ang + spin) * 2.2));
        float n2 = snoise(vec3(rq * 3.4, cos(ang * 2.0 + spin * 1.3) * 3.0, sin(ang * 2.0 + spin * 1.3) * 3.0));
        float bands = 0.55 + 0.45 * (0.65 * n1 + 0.35 * n2);
        // light from the side turning toward us is brighter and bluer
        vec3 vel = normalize(vec3(-q.z, 0.0, q.x));
        float beta = sqrt(0.5 / rq);
        float dop = 1.0 / (1.0 - beta * dot(vel, -normalize(v)));
        float boost = clamp(pow(dop, 3.0), 0.2, 2.6);
        float I = pow(R_IN / rq, 2.0) * bands * boost;
        vec3 c = diskColor(clamp(t - (dop - 1.0) * 0.5, 0.0, 1.0)) * I * 2.4;
        float edge = smoothstep(R_IN * 0.92, R_IN * 1.12, rq) * (1.0 - smoothstep(R_OUT * 0.7, R_OUT, rq));
        float al = clamp(edge * (0.55 + 0.45 * bands), 0.0, 1.0);
        col += (1.0 - a) * c * al;
        a += (1.0 - a) * al;
      }
    }
    if (r < 1.0) { a = 1.0; break; }
    if (r > R_BOUND + 0.5 && dot(p, v) > 0.0) break;
    if (a > 0.995) break;
  }
  // a thin glow hugging the shadow (the photon ring, softened)
  float bb = length(cross(ro, rd));
  col += vec3(1.0, 0.75, 0.45) * exp(-pow((bb - 2.62) / 0.12, 2.0)) * 0.35 * (1.0 - a);
  gl_FragColor = vec4(col * uOn, a * uOn);
}`;

export function buildHorizon(o: { layout: Layout }): WorldModule & { lens: (cam: THREE.PerspectiveCamera, out: THREE.Vector4) => void } {
  const ph = o.layout === 'ph';
  const group = new THREE.Group();
  const center = new THREE.Vector3(0, 0, -900);
  const rs = ph ? 1.5 : 2.2;
  const rot = new THREE.Matrix3();
  {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.16, 0, ph ? 0.06 : 0.1));
    const m = new THREE.Matrix4().makeRotationFromQuaternion(q).invert();
    rot.setFromMatrix4(m);
  }
  const bu = { uCamPos: U.uCamPos, uCenter: { value: center }, uRot: { value: rot }, uRs: { value: rs }, uTime: U.uTime, uOn: { value: 1 } };
  const bhMat = new THREE.ShaderMaterial({
    vertexShader: BH_VERT, fragmentShader: BH_FRAG, uniforms: bu, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    defines: { STEPS: ph ? 46 : 68 },
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), bhMat);
  quad.position.copy(center);
  quad.scale.setScalar(rs * 15 * 2);
  quad.renderOrder = 5;
  quad.frustumCulled = false;
  group.add(quad);

  // the last panel
  const ch = CHAPTERS[5];
  const panel = new HoloPanel(new THREE.Color(1.3, 0.75, 0.45));
  const kick = new Inscription({ text: ch.numeral, style: 'kicker', size: 1, align: 'center', anchorY: 'top' });
  const title = new Inscription({ text: ch.name, style: 'hero', size: 1, align: 'center', anchorY: 'top' });
  const body = new Inscription({ text: LINES.horizon, style: 'body', size: 1, align: 'center', anchorY: 'top' });
  const status = new Inscription({ text: PROFILE.status, style: 'kicker', size: 1, align: 'center', anchorY: 'top', color: new THREE.Color(1.5, 1.05, 0.6) });
  group.add(panel, kick, title, body, status);
  const links = [
    { label: 'Email me', href: `mailto:${PROFILE.email}?subject=${encodeURIComponent('Hello Manish')}` },
    { label: 'Book a call', href: PROFILE.calendly },
    { label: 'LinkedIn', href: PROFILE.linkedin },
    { label: 'GitHub', href: PROFILE.github },
    { label: 'Résumé', href: PROFILE.resume, download: 'Manish_Dharshan_Resume.pdf' },
  ];
  const clickables: Clickable[] = [];
  const pills = links.map((l, i) => {
    const p = new Pill(i === 0 ? new THREE.Color(1.6, 1.0, 0.5) : new THREE.Color(0.7, 0.8, 1.6));
    const t = new Inscription({ text: `${l.label}  ›`, style: 'kicker', size: 1, align: 'center', anchorY: 'middle', color: i === 0 ? new THREE.Color(1.6, 1.15, 0.7) : undefined });
    group.add(p, t);
    clickables.push({ mesh: p, label: l.label, href: l.href, download: l.download, hover: (on) => { p.hoverT = on ? 1 : 0; } });
    return { p, t };
  });
  const credit = new Inscription({ text: 'Designed and built by Manish, 2026', style: 'small', size: 1, align: 'center', anchorY: 'top' });
  group.add(credit);
  const texts = [kick, title, body, status, credit, ...pills.map((p) => p.t)];

  function layout(frames: (id: string) => Frame) {
    const f = frames('horizon');
    const k = ph ? clamp(innerWidth / 400, 0.92, 1.12) : clamp(innerHeight / 900, 0.9, 1.3);
    // the hole sits in the upper part of the frame; the camera looks at it
    const D = 18, u = f.unit(D);
    const W = (ph ? Math.min(innerWidth * 0.88, 380) : 770 * k) * u;
    const pad = (ph ? 20 : 30) * k * u;
    kick.fontSize = 10.5 * k * u; kick.maxWidth = W - pad * 2;
    title.fontSize = (ph ? 34 : 52) * k * u; title.maxWidth = W - pad * 2;
    body.fontSize = (ph ? 14 : 15.5) * k * u; body.maxWidth = (W - pad * 2) * (ph ? 1 : 0.86);
    status.fontSize = (ph ? 9.5 : 10.5) * k * u; status.maxWidth = W - pad * 2;
    credit.fontSize = 9 * k * u;
    pills.forEach((p) => { p.t.fontSize = (ph ? 10 : 10.5) * k * u; });
    const all = [...texts];
    let n = 0;
    const done = () => {
      if (++n < all.length) return;
      const h = (t: Inscription) => { const b = t.bounds(); return b[3] - b[1]; };
      const w = (t: Inscription) => { const b = t.bounds(); return b[2] - b[0]; };
      const gap = 12 * k * u;
      const pillH = (ph ? 40 : 42) * k * u, pillGap = (ph ? 10 : 12) * k * u;
      const pw = pills.map((p) => w(p.t) + (ph ? 34 : 32) * k * u);
      // rows of buttons: one row on a laptop, rows of three and two on a phone
      // as many buttons per row as fit
      const rows: number[][] = [[]];
      let rowW = 0;
      pw.forEach((wv, i) => {
        const add = (rows[rows.length - 1].length ? pillGap : 0) + wv;
        if (rowW + add > W - pad * 2 && rows[rows.length - 1].length) { rows.push([i]); rowW = wv; } else { rows[rows.length - 1].push(i); rowW += add; }
      });
      const pillsH = rows.length * pillH + (rows.length - 1) * pillGap;
      const H = pad * 2 + h(kick) + gap * 0.6 + h(title) + gap + h(body) + gap * 1.2 + h(status) + gap * 1.6 + pillsH;
      panel.fit(W, H);
      const c = f.at(0, ph ? -0.44 : -0.5, D);
      panel.position.copy(c); panel.quaternion.copy(f.quat);
      const put = (t: THREE.Object3D, y: number, x = 0) => { t.position.copy(c).addScaledVector(f.up, y).addScaledVector(f.right, x).addScaledVector(f.fwd, -0.04); t.quaternion.copy(f.quat); };
      let y = H / 2 - pad;
      put(kick, y); y -= h(kick) + gap * 0.6;
      put(title, y); y -= h(title) + gap;
      put(body, y); y -= h(body) + gap * 1.2;
      put(status, y); y -= h(status) + gap * 1.6;
      rows.forEach((row) => {
        const tw = row.reduce((a, i) => a + pw[i], 0) + pillGap * (row.length - 1);
        let x = -tw / 2;
        row.forEach((i) => {
          const pc = x + pw[i] / 2;
          pills[i].p.fit(pw[i], pillH);
          put(pills[i].p, y - pillH / 2, pc);
          put(pills[i].t, y - pillH / 2, pc);
          pills[i].t.position.addScaledVector(f.fwd, -0.02);
          x += pw[i] + pillGap;
        });
        y -= pillH + pillGap;
      });
      put(credit, -H / 2 - 14 * k * u);
    };
    all.forEach((t) => { t.sync(); afterSync(t, done); });
  }

  const tmp = new THREE.Vector3();
  return {
    group, texts, clickables, layout,
    lens(cam: THREE.PerspectiveCamera, out: THREE.Vector4) {
      if (!group.visible) { out.set(0.5, 0.5, 0.1, 0); return; }
      tmp.copy(center).project(cam);
      const dist = cam.position.distanceTo(center);
      // the shadow's apparent radius, as a fraction of the screen height
      const re = (2.7 * rs) / (dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) * 0.5;
      const behind = tmp.z > 1;
      out.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, re * 1.05, behind ? 0 : clamp((-cam.position.z - 700) / 120, 0, 1) * 0.55);
    },
    update(t: Tick) {
      const z = t.cam.position.z;
      group.visible = z < -640;
      if (!group.visible) return;
      quad.quaternion.copy(t.cam.quaternion);
      const r = arrive(t.rel('horizon'));
      panel.on = r;
      kick.reveal = clamp(r * 1.5 - 0.15, 0, 1);
      title.reveal = clamp(r * 1.5 - 0.25, 0, 1);
      body.reveal = clamp(r * 1.5 - 0.35, 0, 1);
      status.reveal = clamp(r * 1.5 - 0.45, 0, 1);
      credit.reveal = clamp(r * 1.5 - 0.6, 0, 1);
      pills.forEach((p, i) => { const v = clamp(r * 1.5 - 0.5 - i * 0.05, 0, 1); p.p.on = v; p.t.reveal = v; p.p.tick(t.dt); });
    },
  };
}
