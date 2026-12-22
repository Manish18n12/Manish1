import * as THREE from 'three';
import type { WorldObj } from './worlds';

const VERT = /* glsl */ `
  varying vec2 vQ;
  void main() {
    vQ = (uv - 0.5) * vec2(3.0, 1.8);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpen;
  uniform float uFade;
  uniform vec2 uMouse;
  uniform float uNear;
  uniform float uEnter;
  varying vec2 vQ;

  float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec2 h22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  float lin(float x) { float i = floor(x); return mix(h11(i), h11(i + 1.0), fract(x)); }
  float sm(float x) { float i = floor(x), f = fract(x); return mix(h11(i), h11(i + 1.0), f * f * (3.0 - 2.0 * f)); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < OCT; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }

  const vec3 VIOLET = vec3(0.62, 0.28, 1.0);
  const vec3 CYAN = vec3(0.22, 0.86, 1.0);

  void main() {
    float x = vQ.x;
    float y = vQ.y;
    float t = uTime;

    float yc = (lin(x * 7.0 + 3.1) - 0.5) * 0.022 + (lin(x * 23.0 + 9.0) - 0.5) * 0.008 + (sm(x * 1.6 + 2.0) - 0.5) * 0.03;
    float taper = pow(max(1.0 - x * x, 0.0), 1.5);
    float mouseW = exp(-(x - uMouse.x) * (x - uMouse.x) * 7.0) * uNear;
    float w0 = uOpen * taper * (0.035 + 0.012 * lin(x * 13.0 + 5.0)) * (1.0 + mouseW * 1.3);
    float jag = (vn(vec2(x * 60.0, 3.0)) - 0.5 + (vn(vec2(x * 130.0, 7.0)) - 0.5) * 0.5) * 0.3;
    float w = max(w0 * (1.0 + jag), 0.0);
    float d = y - yc;
    float ad = abs(d);
    float fw = fwidth(ad) * 1.2;
    float inside = 1.0 - smoothstep(w - fw, w + fw, ad);
    float outd = max(ad - w, 0.0);
    float ends = exp(-max(abs(x) - 1.0, 0.0) * 9.0);
    float body = smoothstep(0.0, 0.08, taper);

    vec3 other = vec3(0.0);
    float a = 0.0;
    if (inside > 0.001) {
    vec2 v = vec2(x, d * (5.0 / (1.0 + uEnter * 4.0)));
    float r = length(v) + 1e-3;
    a = abs(atan(v.y, v.x)) - t * 0.05;
    float arms = pow(0.5 + 0.5 * sin(a * 3.0 + log(r) * 5.0 - t * 0.2), 6.0) * fbm(vec2(a * 2.0, r * 6.0));
    float neb = fbm(vec2(x * 3.0 + t * 0.02, d * 12.0));
    vec2 sg = vec2(x * 110.0, d * 110.0);
    float sid = h21(floor(sg));
    float star = step(0.955, sid) * smoothstep(0.3, 0.0, length(fract(sg) - 0.5)) * (0.6 + 0.4 * sin(t * 2.0 + sid * 40.0));
    float heart = exp(-r * r * 60.0);
    other = vec3(0.004, 0.002, 0.012)
               + mix(VIOLET, CYAN, neb) * pow(neb, 3.0) * 0.35
               + mix(VIOLET, CYAN, 0.5 + 0.5 * sin(a)) * arms * (0.12 + 0.38 * uEnter) * exp(-r * 1.5)
               + vec3(1.0) * star * 1.6
               + mix(VIOLET * 0.6, vec3(1.0, 0.95, 1.0), uEnter) * heart * (0.12 + 1.08 * uEnter);

    }
    float rimD = abs(ad - w);
    float flick = 0.8 + 0.2 * vn(vec2(x * 40.0, t * 7.0));
    float hair = exp(-ad * 1400.0) * smoothstep(1.1, 0.96, abs(x)) * (1.0 - body) * 1.2;
    vec3 rim = vec3(1.0, 0.97, 1.0) * (exp(-rimD * 1500.0) * 4.0 * body + hair) * flick;
    vec3 glow = (VIOLET * exp(-outd * 55.0) * 0.9 + CYAN * exp(-outd * 16.0) * 0.32 + VIOLET * exp(-outd * 4.0) * 0.07) * (0.25 + 0.75 * taper) * ends;
    vec3 dust = VIOLET * vn(vec2(x * 2.0 + t * 0.01, y * 3.0)) * exp(-outd * 1.2) * 0.04;

    float fx = x + 0.08 * sin(ad * 18.0 + t * 0.4 + x * 2.0);
    float curtain = pow(vn(vec2(fx * 6.0 + t * 0.12, 1.0)), 2.5) * (0.6 + 0.4 * vn(vec2(fx * 2.0 - t * 0.2, 5.0)));
    float leak = curtain * exp(-outd * 6.0) * smoothstep(0.0, 0.02, outd) * exp(-abs(x) * 0.8) * (1.0 + 1.4 * mouseW) * (1.0 - inside);
    vec3 aurora = mix(CYAN, VIOLET, 0.5 + 0.5 * sin(fx * 4.0 + t * 0.3)) * leak * 0.25;

    vec3 glass = vec3(0.0);
    #if WEB
    if (outd < 0.35 && body > 0.0) {
    vec2 gp = vec2(x * 8.0, y * 10.0) / (1.0 + outd * 5.0);
    vec2 gi = floor(gp), gf = fract(gp);
    float f1 = 8.0, f2 = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 pt = o + h22(gi + o) - gf;
      float dd = dot(pt, pt);
      if (dd < f1) { f2 = f1; f1 = dd; } else if (dd < f2) f2 = dd;
    }
    float edge = sqrt(f2) - sqrt(f1);
    float glint = smoothstep(0.55, 0.95, vn(vec2(x * 5.0 - t * 0.15, y * 4.0 + t * 0.1))) + mouseW * 0.6;
    float web = smoothstep(0.02, 0.0, edge) * exp(-outd * 9.0) * ends * body * (1.0 - inside) * glint;
    glass = mix(CYAN, vec3(1.0), 0.5) * web * 0.6;
    }
    #endif

    vec3 bolt = vec3(0.0);
    if (outd < 0.12) for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float slot = floor(t * 2.2 + fk * 0.37);
      float on = step(0.55, h11(slot * 3.7 + fk * 11.0));
      float x0 = (h11(slot + fk * 5.0) - 0.5) * 1.4;
      float len = 0.12 + 0.25 * h11(slot * 1.3 + fk);
      float u = (x - x0) / len;
      float env = max(sin(3.14159 * clamp(u, 0.0, 1.0)), 0.0) * step(0.0, u) * step(u, 1.0);
      float sd = h11(slot * 7.1 + fk) < 0.5 ? -1.0 : 1.0;
      float yb = yc + sd * (w + env * (0.02 + 0.04 * h11(slot * 2.9))) + (vn(vec2(x * 46.0, t * 26.0 + fk * 9.0)) - 0.5) * 0.02 * env;
      float life = 1.0 - fract(t * 2.2 + fk * 0.37);
      float ld = abs(y - yb);
      bolt += (vec3(0.85, 0.95, 1.0) * exp(-ld * 1100.0) * 2.4 + CYAN * exp(-ld * 140.0) * 0.25) * env * on * life * ends * body;
    }

    vec3 col = other * inside + (rim + glow + aurora + glass + bolt + dust) * (1.0 - inside * 0.9);
    gl_FragColor = vec4(col * uFade, 1.0);
  }
`;

const SHARD_VERT = /* glsl */ `
  attribute float aSeed;
  varying vec3 vN;
  varying vec3 vW;
  varying float vSeed;
  void main() {
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = modelMatrix * instanceMatrix;
    #endif
    vec4 wp = m * vec4(position, 1.0);
    vW = wp.xyz;
    vN = normalize(mat3(m) * normal);
    vSeed = aSeed;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SHARD_FRAG = /* glsl */ `
  uniform vec3 uFis;
  uniform float uL;
  uniform float uFade;
  uniform float uLight;
  varying vec3 vN;
  varying vec3 vW;
  varying float vSeed;
  void main() {
    vec3 lp = vec3(clamp(vW.x, uFis.x - uL, uFis.x + uL), uFis.y, uFis.z);
    vec3 toL = lp - vW;
    float dist = length(toL) / uL;
    vec3 ld = toL / max(length(toL), 1e-4);
    float inten = uLight / (1.0 + dist * dist * 5.0);
    vec3 v = normalize(cameraPosition - vW);
    vec3 n = normalize(vN);
    if (dot(n, v) < 0.0) n = -n;
    float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    float diff = abs(dot(n, ld));
    float spec = pow(max(dot(reflect(-ld, n), v), 0.0), 36.0);
    vec3 base = mix(vec3(0.22, 0.86, 1.0), vec3(0.62, 0.28, 1.0), vSeed);
    float fres4 = fres * fres * 1.4;
    float spec2 = pow(max(dot(reflect(-ld, n), v), 0.0), 120.0);
    vec3 col = base * (0.012 + diff * 0.06 * inten) + vec3(0.9, 0.95, 1.0) * spec2 * 5.0 * inten + base * fres4 * (0.35 + inten * 1.2);
    gl_FragColor = vec4(col * uFade, 1.0);
  }
`;

export interface FissureObj extends WorldObj {
  setLength: (L: number) => void;
  state: { open: number; mouse: THREE.Vector2; near: number; enter: number; pull: number; fade: number };
}

export function fissure(mobile: boolean): FissureObj {
  const group = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    defines: { OCT: mobile ? 3 : 5, WEB: mobile ? 0 : 1 },
    uniforms: { uTime: { value: 0 }, uOpen: { value: 1 }, uFade: { value: 1 }, uMouse: { value: new THREE.Vector2(9, 0) }, uNear: { value: 0 }, uEnter: { value: 0 } },
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.8), mat);
  plane.frustumCulled = false;
  plane.renderOrder = 2;
  group.add(plane);

  const shape = new THREE.Shape();
  shape.moveTo(0, 0.5);
  shape.lineTo(-0.13, -0.42);
  shape.lineTo(0.05, -0.5);
  shape.lineTo(0.17, -0.2);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false });
  geo.center();
  const n = mobile ? 48 : 72;
  const seeds = new Float32Array(n);
  const shardMat = new THREE.ShaderMaterial({
    vertexShader: SHARD_VERT, fragmentShader: SHARD_FRAG,
    uniforms: { uFis: { value: new THREE.Vector3() }, uL: { value: 1 }, uFade: { value: 1 }, uLight: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const shards = new THREE.InstancedMesh(geo, shardMat, n);
  shards.frustumCulled = false;
  shards.renderOrder = 3;
  const base: { p: THREE.Vector3; axis: THREE.Vector3; spin: number; s: number; stretch: number; ph: number }[] = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  for (let i = 0; i < n; i++) {
    seeds[i] = rnd();
    const hero = i < 4;
    const x = hero ? [-0.78, 0.84, -0.32, 0.46][i] : (rnd() * 2 - 1) * 1.3;
    const side = hero ? [1, -1, -1, 1][i] : rnd() < 0.5 ? -1 : 1;
    const y = hero ? side * [0.28, 0.22, 0.4, 0.34][i] : side * (0.05 + Math.abs(gauss()) * (0.15 + 0.3 * Math.abs(x)));
    const z = hero ? [0.35, 0.25, 0.55, 0.45][i] : (rnd() - 0.35) * 1.1;
    const out = new THREE.Vector3(x * 0.3, y, 0.2).normalize();
    base.push({
      p: new THREE.Vector3(x, y, z),
      axis: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().lerp(out, 0.6).normalize(),
      spin: (hero ? 0.04 : 0.08) + rnd() * 0.2,
      s: hero ? 0.16 + rnd() * 0.08 : 0.015 + Math.pow(rnd(), 4) * 0.08,
      stretch: 0.7 + rnd() * 1.2,
      ph: rnd() * 6.28,
    });
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  group.add(shards);

  const state = { open: 1, mouse: new THREE.Vector2(9, 0), near: 0, enter: 0, pull: 0, fade: 1 };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const fisW = new THREE.Vector3();

  const obj: FissureObj = {
    group,
    mats: [mat],
    state,
    setLength(L: number) {
      group.scale.setScalar(L);
      shardMat.uniforms.uL.value = L;
    },
    update(t: number) {
      const u = mat.uniforms;
      u.uOpen.value = state.open;
      u.uMouse.value.copy(state.mouse);
      u.uNear.value = state.near;
      u.uEnter.value = state.enter;
      u.uFade.value = state.fade;
      group.getWorldPosition(fisW);
      shardMat.uniforms.uFis.value.copy(fisW);
      shardMat.uniforms.uFade.value = state.fade;
      shardMat.uniforms.uLight.value = 0.7 + state.open * 0.3;
      const burst = state.enter;
      for (let i = 0; i < n; i++) {
        const b = base[i];
        const k = 1 + burst * (0.9 + b.p.z * 0.4);
        pos.set(b.p.x * k, b.p.y * k + Math.sin(t * 0.21 + b.ph) * 0.02, b.p.z + Math.cos(t * 0.17 + b.ph) * 0.03 + burst * 0.25);
        q.setFromAxisAngle(b.axis, b.ph + t * b.spin * (1 + burst * 5));
        scl.set(b.s, b.s * b.stretch, b.s);
        m4.compose(pos, q, scl);
        shards.setMatrixAt(i, m4);
      }
      shards.instanceMatrix.needsUpdate = true;
    },
  };
  obj.update!(0, 0, new THREE.PerspectiveCamera());
  return obj;
}
