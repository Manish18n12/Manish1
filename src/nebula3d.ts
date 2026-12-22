import * as THREE from 'three';
import { Q, WorldObj, glow } from './worlds';

/*
 * First light: a stellar nursery you can fly around. The gas is a real
 * volume, ray-marched through a baked 3D noise field: a bubble blown out by
 * newborn stars at the centre, a glowing shell lit in the Hubble palette
 * (oxygen teal near the stars, sulphur gold, hydrogen red further out), and
 * dark pillars of dust reaching in toward the light.
 */

const R = 26;

function noiseVolume(size = 64) {
  const data = new Uint8Array(size * size * size * 4);
  const lattice = (period: number, seed: number) => {
    const g = new Float32Array(period * period * period);
    let s = seed;
    for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
    return g;
  };
  const octaves = [8, 16, 32];
  for (let ch = 0; ch < 4; ch++) {
    const grids = octaves.map((p, k) => lattice(p, 1000 + ch * 97 + k * 13));
    for (let z = 0; z < size; z++) {
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          let v = 0, amp = 0.55, norm = 0;
          for (let k = 0; k < octaves.length; k++) {
            const p = octaves[k], g = grids[k];
            const fx = (x / size) * p, fy = (y / size) * p, fz = (z / size) * p;
            const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
            let tx = fx - ix, ty = fy - iy, tz = fz - iz;
            tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty); tz = tz * tz * (3 - 2 * tz);
            const at = (a: number, b: number, c: number) => g[((c % p) * p + (b % p)) * p + (a % p)];
            const x0 = at(ix, iy, iz) * (1 - tx) + at(ix + 1, iy, iz) * tx;
            const x1 = at(ix, iy + 1, iz) * (1 - tx) + at(ix + 1, iy + 1, iz) * tx;
            const x2 = at(ix, iy, iz + 1) * (1 - tx) + at(ix + 1, iy, iz + 1) * tx;
            const x3 = at(ix, iy + 1, iz + 1) * (1 - tx) + at(ix + 1, iy + 1, iz + 1) * tx;
            v += ((x0 * (1 - ty) + x1 * ty) * (1 - tz) + (x2 * (1 - ty) + x3 * ty) * tz) * amp;
            norm += amp;
            amp *= 0.5;
          }
          data[((z * size + y) * size + x) * 4 + ch] = Math.round((v / norm) * 255);
        }
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGBAFormat;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

const VERT = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp sampler3D;
  uniform sampler3D tNoise;
  uniform vec3 uCam;
  uniform float uTime;
  uniform float uFade;
  varying vec3 vPos;
  const float R = ${R.toFixed(1)};

  float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  void main() {
    vec3 ro = uCam;
    vec3 rd = normalize(vPos - ro);
    float b = dot(ro, rd);
    float c = dot(ro, ro) - R * R;
    float disc = b * b - c;
    if (disc <= 0.0) discard;
    disc = sqrt(disc);
    float t0 = max(-b - disc, 0.0);
    float t1 = -b + disc;
    float dt = (t1 - t0) / float(STEPS);
    float t = t0 + dt * h(gl_FragCoord.xy + fract(uTime));
    vec3 acc = vec3(0.0);
    float T = 1.0;
    for (int i = 0; i < STEPS; i++) {
      vec3 p = ro + rd * t;
      float r = length(p) / R;
      vec4 w = texture(tNoise, p * 0.017 + vec3(0.0, uTime * 0.002, 0.0));
      vec3 q = p + (w.rgb - 0.5) * 14.0;
      float n = texture(tNoise, q * 0.03).r * 0.55 + texture(tNoise, q * 0.085).g * 0.3 + texture(tNoise, q * 0.21).a * 0.15;
      vec3 dir = p / max(length(p), 1e-3);
      float pil = texture(tNoise, dir * 0.42 + r * 0.06).b;
      float pillar = smoothstep(0.6, 0.74, pil) * smoothstep(0.34, 0.5, r) * smoothstep(0.98, 0.62, r);
      float shell = smoothstep(0.2, 0.42, r) * smoothstep(1.0, 0.72, r);
      float d = pow(max(n - 0.4, 0.0) * 3.4, 1.6) * shell + pillar * (0.6 + n);
      if (d > 0.002) {
        float lightc = 0.1 + 2.4 * exp(-r * 3.4);
        vec3 hue = mix(vec3(0.15, 0.8, 0.95), vec3(1.0, 0.68, 0.3), smoothstep(0.3, 0.6, r));
        hue = mix(hue, vec3(1.0, 0.24, 0.45), smoothstep(0.55, 0.88, r));
        float front = pillar * (1.0 - pillar) * 4.0 * exp(-r * 1.6);
        vec3 em = hue * d * lightc + vec3(1.0, 0.8, 0.5) * front * 2.2;
        float ab = d * 0.55 + pillar * 1.8;
        acc += T * em * dt * 0.22;
        T *= exp(-ab * dt * 0.4);
        if (T < 0.03) break;
      }
      t += dt;
    }
    acc += T * vec3(0.75, 0.9, 1.0) * exp(-pow(length(cross(rd, -ro)) / R * 6.0, 2.0)) * 0.35;
    gl_FragColor = vec4(acc * uFade, (1.0 - T) * uFade);
  }
`;

export function stellarNursery(q: Q): WorldObj {
  const group = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG.replace('float(STEPS)', `float(${q.mobile ? 30 : 56})`).replace('i < STEPS', `i < ${q.mobile ? 30 : 56}`),
    uniforms: { tNoise: { value: noiseVolume(q.mobile ? 48 : 64) }, uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uFade: { value: 1 } },
    side: THREE.BackSide, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const vol = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), mat);
  vol.frustumCulled = false;
  group.add(vol);

  // the newborn stars that light it all
  const young = [
    [0, 0, 0, '#cfe4ff', 9, 1.4], [2.4, 1.1, -1.5, '#b8d4ff', 5, 1.0], [-2.1, -0.9, 1.2, '#e8f0ff', 4.5, 0.9],
    [1.2, -2.2, 0.8, '#a8c8ff', 3.5, 0.8], [-1.0, 2.0, -0.6, '#fff1dc', 3.2, 0.7], [3.2, -0.4, 2.0, '#c4dcff', 2.8, 0.6],
  ] as const;
  const stars = young.map(([x, y, z, c, s, i]) => {
    const g = glow(c, s, i);
    g.position.set(x, y, z);
    group.add(g);
    return g;
  });

  const local = new THREE.Vector3();
  return {
    group,
    mats: [],
    update: (t, _dt, cam) => {
      group.rotation.y = t * 0.012;
      group.updateMatrixWorld();
      mat.uniforms.uTime.value = t;
      mat.uniforms.uCam.value.copy(group.worldToLocal(local.copy(cam.position)));
      stars.forEach((s, k) => { const m = s.material as THREE.ShaderMaterial; if (m.uniforms?.uTime) m.uniforms.uTime.value = t + k; });
    },
  };
}
