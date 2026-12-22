import * as THREE from 'three';
import { NOISE } from './worlds';

/*
 * Planets, version 3: real planetary maps (Earth, Mars, Saturn, Neptune and a
 * molten moon) lit by the system's sun, with night lights, ocean glint,
 * drifting clouds, a sunset band at every terminator and an atmosphere that
 * glows past the limb. Until the maps arrive, a procedural surface stands in.
 *
 * Maps: Solar System Scope (CC BY 4.0, from NASA imagery) and three.js (MIT).
 * They load from Manish's own asset repo first, then from public mirrors.
 */

const OWN = 'https://cdn.jsdelivr.net/gh/Manish18n12/portfolio-assets@main/planets/';
const SSS = 'https://cdn.jsdelivr.net/gh/Wahid-heisenberg/solar-system-simulation@main/textures/';
const TJS = 'https://raw.githubusercontent.com/mrdoob/three.js/r171/examples/textures/planets/';

const MAPS: Record<string, string> = {
  earth_day: SSS + '2k_earth_daymap.jpg',
  earth_night: SSS + '2k_earth_nightmap.jpg',
  earth_clouds: TJS + 'earth_clouds_1024.png',
  earth_specular: TJS + 'earth_specular_2048.jpg',
  earth_normal: TJS + 'earth_normal_2048.jpg',
  mars: SSS + '2k_mars.jpg',
  saturn: SSS + '2k_saturn.jpg',
  saturn_ring: SSS + '2k_saturn_ring_alpha.png',
  neptune: SSS + '2k_neptune.jpg',
  moon: SSS + '2k_moon.jpg',
};
const EXT: Record<string, string> = { earth_clouds: 'png', saturn_ring: 'png' };

const loader = new THREE.TextureLoader();
loader.setCrossOrigin('anonymous');
const load = (url: string) => new Promise<THREE.Texture>((res, rej) => loader.load(url, res, undefined, rej));

let useOwn: Promise<boolean> | null = null;
async function map(name: string, aniso: number) {
  useOwn ??= load(OWN + 'earth_specular.jpg').then(() => true, () => false);
  const own = await useOwn;
  const url = own ? `${OWN}${name}.${EXT[name] ?? 'jpg'}` : MAPS[name];
  let t: THREE.Texture;
  try { t = await load(url); } catch { t = await load(MAPS[name]); }
  t.anisotropy = aniso;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const PLANET_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vT;
  varying vec3 vP;
  varying vec3 vW;
  varying vec2 vUv;
  void main() {
    vP = position;
    vUv = uv;
    vN = normalize(mat3(modelMatrix) * normal);
    vT = normalize(mat3(modelMatrix) * normalize(vec3(position.z, 0.0, -position.x) + vec3(1e-5)));
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const PLANET_FRAG = /* glsl */ `
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uC;
  uniform vec3 uAtm;
  uniform float uKind;
  uniform float uSeed;
  uniform float uTime;
  uniform vec3 uSun;
  uniform float uHi;
  uniform float uTex;      // 0 procedural, 1 maps ready
  uniform float uBody;     // 0 earth, 1 mars, 2 saturn, 3 neptune, 4 molten moon
  uniform sampler2D tMap;
  uniform sampler2D tNight;
  uniform sampler2D tClouds;
  uniform sampler2D tSpec;
  uniform sampler2D tNormal;
  varying vec3 vN;
  varying vec3 vT;
  varying vec3 vP;
  varying vec3 vW;
  varying vec2 vUv;
  ${NOISE}

  void main() {
    vec3 n = normalize(vN);
    vec3 p = normalize(vP);
    vec3 L = normalize(uSun - vW);
    vec3 V = normalize(cameraPosition - vW);
    float mu = max(dot(n, V), 0.0);
    vec3 col;
    vec3 emit = vec3(0.0);
    float spec = 0.0;
    float atmo = 1.0;
    float cl = 0.0;

    if (uTex > 0.5) {
      vec3 albedo = texture2D(tMap, vUv).rgb;
      if (uBody < 0.5) {
        vec3 T = normalize(vT - n * dot(vT, n));
        vec3 B = cross(n, T);
        vec3 nm = texture2D(tNormal, vUv).xyz * 2.0 - 1.0;
        n = normalize(T * nm.x * 0.7 + B * nm.y * 0.7 + n * nm.z);
        float sea = texture2D(tSpec, vUv).r;
        cl = texture2D(tClouds, vUv + vec2(uTime * 0.0035, 0.0)).a;
        float shade = texture2D(tClouds, vUv + vec2(uTime * 0.0035 - 0.003, 0.002)).a;
        col = albedo * (1.0 - shade * 0.35);
        float ndl0 = dot(n, L);
        spec = pow(max(dot(n, normalize(L + V)), 0.0), 60.0) * sea * (1.0 - cl);
        float night = smoothstep(0.08, -0.22, ndl0);
        emit += texture2D(tNight, vUv).rgb * vec3(1.0, 0.82, 0.6) * night * (1.0 - cl) * 1.6;
        col = mix(col, vec3(1.0), cl * 0.92);
      } else if (uBody < 1.5) {
        col = albedo * vec3(1.05, 0.98, 0.95);
        atmo = 0.35;
      } else if (uBody < 2.5) {
        col = albedo;
        col *= mix(0.6, 1.0, pow(mu, 0.45));
        atmo = 0.5;
      } else if (uBody < 3.5) {
        col = albedo * vec3(0.95, 1.0, 1.1);
        col *= mix(0.55, 1.0, pow(mu, 0.5));
      } else {
        float lum = dot(albedo, vec3(0.333));
        col = mix(vec3(0.09, 0.05, 0.04), vec3(0.42, 0.24, 0.16), lum);
        float lava = smoothstep(0.05, 0.0, abs(fbm(p * 5.0 + uSeed * 2.0 + uTime * 0.02) - 0.08)) * smoothstep(0.55, 0.3, lum);
        emit += vec3(1.0, 0.36, 0.07) * lava * (1.5 + 0.4 * sin(uTime * 2.0 + lum * 20.0));
        atmo = 0.3;
      }
    } else if (uKind < 0.5) {
      float h = fbm(p * 2.2 + uSeed) + 0.3 * noise(p * 9.0 + uSeed);
      float land = smoothstep(0.03, 0.07, h);
      vec3 sea = mix(uA * 0.55, mix(uA, vec3(0.12, 0.55, 0.62), 0.55), smoothstep(-0.22, 0.03, h));
      vec3 ground = mix(uB, vec3(0.52, 0.44, 0.3), smoothstep(0.16, 0.36, h));
      col = mix(sea, ground, land);
      cl = smoothstep(0.08, 0.46, fbm(p * 3.3 + vec3(uTime * 0.012, 0.0, 0.0) + uSeed * 2.0));
      spec = pow(max(dot(n, normalize(L + V)), 0.0), 70.0) * (1.0 - land) * (1.0 - cl);
      col = mix(col, vec3(1.0), cl * 0.85);
    } else if (uKind < 1.5) {
      float w = fbm(p * vec3(1.0, 6.0, 1.0) * 1.5 + uSeed) * 2.0;
      col = mix(uA, uB, sin(p.y * 18.0 + w * 2.5) * 0.5 + 0.5);
      col *= mix(0.62, 1.0, pow(mu, 0.45));
    } else {
      float h = fbm(p * 3.0 + uSeed);
      col = mix(uA, uB, smoothstep(-0.2, 0.3, h));
      atmo = 0.45;
    }

    float ndl = dot(n, L);
    float diff = smoothstep(-0.04, 1.0, ndl);
    vec3 lit = col * (diff * 1.12 + 0.012);
    lit += vec3(1.0, 0.9, 0.75) * spec * 1.4;
    float band = exp(-pow(dot(normalize(vN), L) * 5.0, 2.0));
    lit += vec3(1.0, 0.42, 0.18) * band * 0.22 * atmo * col;
    lit += emit;
    float rim = pow(1.0 - mu, 2.4);
    float day = smoothstep(-0.3, 0.6, dot(normalize(vN), L));
    lit += uAtm * rim * (0.04 + day * 1.3) * atmo;
    lit += vec3(1.0, 0.48, 0.22) * rim * band * 0.6 * atmo;
    lit += uAtm * uHi * rim * 0.6;
    gl_FragColor = vec4(lit, 1.0);
  }
`;

const HALO_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vW;
  void main() {
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const HALO_FRAG = /* glsl */ `
  uniform vec3 uAtm;
  uniform vec3 uSun;
  uniform float uStrength;
  varying vec3 vN;
  varying vec3 vW;
  void main() {
    vec3 n = normalize(vN);
    vec3 V = normalize(cameraPosition - vW);
    vec3 L = normalize(uSun - vW);
    float f = clamp(1.0 + dot(n, V) * 1.6, 0.0, 1.0);
    float a = pow(f, 2.2) * (1.0 - pow(f, 9.0));
    float day = smoothstep(-0.45, 0.5, dot(n, L));
    vec3 c = mix(vec3(1.0, 0.5, 0.25), uAtm, day);
    gl_FragColor = vec4(c * a * (0.12 + day * 0.88) * uStrength, 1.0);
  }
`;

const RING_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vW;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const RING_FRAG = /* glsl */ `
  uniform sampler2D tRing;
  uniform float uTex;
  uniform vec3 uSun;
  uniform vec3 uCentre;
  uniform float uR;
  varying vec2 vUv;
  varying vec3 vW;
  void main() {
    float r = length(vUv - 0.5) * 2.0 * 2.5;   // in planet radii
    float t = (r - 1.24) / (2.27 - 1.24);
    if (t < 0.0 || t > 1.0) discard;
    vec4 tex = texture2D(tRing, vec2(t, 0.5));
    float bands = 0.55 + 0.45 * sin(t * 90.0) * sin(t * 23.0);
    vec4 c = uTex > 0.5 ? tex : vec4(vec3(0.86, 0.78, 0.64), smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.85, t) * bands * 0.8);
    // the planet's shadow across the rings
    vec3 L = normalize(uSun - vW);
    vec3 oc = vW - uCentre;
    float b = dot(oc, L);
    float d2 = dot(oc, oc) - b * b;
    float shadow = (b < 0.0 && d2 < uR * uR) ? 0.12 : 1.0;
    gl_FragColor = vec4(c.rgb * c.a * shadow * 0.95, 1.0);
  }
`;

/** Turn the procedural planets into mapped ones, add atmospheres and real rings. */
export function upgradePlanets(root: THREE.Object3D, renderer: THREE.WebGLRenderer) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (m && m.uniforms && m.uniforms.uKind) meshes.push(o as THREE.Mesh);
  });
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const blank = new THREE.Texture();
  const sets = [
    ['earth_day', 'earth_night', 'earth_clouds', 'earth_specular', 'earth_normal'],
    ['mars'], ['saturn'], ['neptune'], ['moon'],
  ];
  const atm = ['#7fb8ff', '#ff9a6a', '#ffdcae', '#6f9cff', '#ff7a3a'];
  const strength = [1.0, 0.45, 0.6, 1.0, 0.35];
  const rings: THREE.ShaderMaterial[] = [];

  // a real star has a surface: tone the sun down so its granulation and limb darkening show,
  // and drop the old white selection ring (the camera now flies to the planet instead)
  root.children.forEach((c) => {
    const m = (c as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (m?.uniforms?.uHeat) { m.uniforms.uHeat.value = 0.82; (m.uniforms.uColor.value as THREE.Color).set('#ffc879'); }
  });
  const last = root.children[root.children.length - 1] as THREE.Mesh;
  if (last && !(last as unknown as THREE.Points).isPoints && !meshes.includes(last)) last.visible = false;

  meshes.forEach((mesh, i) => {
    const pm = mesh.material as THREE.ShaderMaterial;
    const body = Math.min(i, 4);
    Object.assign(pm.uniforms, {
      uTex: { value: 0 }, uBody: { value: body },
      tMap: { value: blank }, tNight: { value: blank }, tClouds: { value: blank }, tSpec: { value: blank }, tNormal: { value: blank },
    });
    (pm.uniforms.uAtm.value as THREE.Color).set(atm[body]);
    pm.vertexShader = PLANET_VERT;
    pm.fragmentShader = PLANET_FRAG;
    pm.needsUpdate = true;
    const r = (mesh.geometry as THREE.SphereGeometry).parameters.radius;
    mesh.geometry.dispose();
    mesh.geometry = new THREE.SphereGeometry(r, 96, 64);

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.07, 48, 32),
      new THREE.ShaderMaterial({
        vertexShader: HALO_VERT, fragmentShader: HALO_FRAG,
        uniforms: { uAtm: pm.uniforms.uAtm, uSun: pm.uniforms.uSun, uStrength: { value: strength[body] } },
        side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    mesh.add(halo);

    // Saturn: swap the procedural ring for the real one
    mesh.children.forEach((c) => {
      const rm = (c as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (!rm || !(c as THREE.Mesh).geometry || !((c as THREE.Mesh).geometry instanceof THREE.PlaneGeometry)) return;
      const ring = new THREE.ShaderMaterial({
        vertexShader: RING_VERT, fragmentShader: RING_FRAG,
        uniforms: { tRing: { value: blank }, uTex: { value: 0 }, uSun: pm.uniforms.uSun, uCentre: { value: new THREE.Vector3() }, uR: { value: r } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      });
      (c as THREE.Mesh).material = ring;
      (c as THREE.Mesh).onBeforeRender = () => { mesh.getWorldPosition(ring.uniforms.uCentre.value); };
      rings.push(ring);
    });
  });

  // load the maps after the opening, so they never delay the first frame
  const start = () => {
    meshes.forEach((mesh, i) => {
      const body = Math.min(i, 4);
      const pm = mesh.material as THREE.ShaderMaterial;
      const names = sets[body];
      Promise.all(names.map((n) => map(n, aniso))).then((tex) => {
        pm.uniforms.tMap.value = tex[0];
        if (body === 0) {
          pm.uniforms.tNight.value = tex[1];
          pm.uniforms.tClouds.value = tex[2];
          pm.uniforms.tSpec.value = tex[3];
          pm.uniforms.tNormal.value = tex[4];
        }
        pm.uniforms.uTex.value = 1;
      }).catch(() => { /* keep the procedural surface */ });
    });
    if (rings.length) {
      map('saturn_ring', aniso).then((t) => {
        t.wrapS = THREE.ClampToEdgeWrapping;
        rings.forEach((m) => { m.uniforms.tRing.value = t; m.uniforms.uTex.value = 1; });
      }).catch(() => undefined);
    }
  };
  const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  setTimeout(() => (idle ? idle(start, { timeout: 2000 }) : start()), 2500);
}
