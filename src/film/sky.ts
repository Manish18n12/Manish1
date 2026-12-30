import * as THREE from 'three';
import { NOISE, rng, U } from './shared';

// The inner universe's sky: a pre-rendered nebula cube map at infinity, a field of
// crisp point stars on top, and dust close to the camera that streaks when we fly.

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // at the far plane
}`;
const SKY_FRAG = /* glsl */ `
uniform samplerCube tSky;
uniform mat3 uRot;
uniform float uGain;
uniform vec3 uTint;
uniform float uTime;
varying vec3 vDir;
${NOISE}
void main() {
  vec3 d = normalize(uRot * vDir);
  vec3 c = textureCube(tSky, d).rgb;
  // a slow breathing of the brightest clouds, so the sky is alive even when we stop
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  float n = snoise(d * 3.0 + vec3(0.0, uTime * 0.02, 0.0));
  c *= 1.0 + 0.12 * n * smoothstep(0.05, 0.35, l);
  gl_FragColor = vec4(c * uTint * uGain, 1.0);
}`;

const STAR_VERT = /* glsl */ `
attribute float aMag;
attribute vec3 aCol;
attribute float aSeed;
uniform float uTime;
uniform float uScale;
uniform float uGain;
varying vec3 vCol;
varying float vSpike;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w * 0.99999;
  float tw = 0.75 + 0.25 * sin(uTime * (1.2 + aSeed * 3.0) + aSeed * 40.0);
  float b = aMag * tw;
  vCol = aCol * b * uGain;
  vSpike = smoothstep(0.75, 1.0, aMag);
  gl_PointSize = uScale * (1.3 + aMag * aMag * 5.5 + vSpike * 9.0);
}`;
const STAR_FRAG = /* glsl */ `
varying vec3 vCol;
varying float vSpike;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  float core = exp(-r * r * 9.0);
  float halo = exp(-r * r * 2.2) * 0.25;
  float spikes = vSpike * (exp(-abs(p.x) * 26.0) + exp(-abs(p.y) * 26.0)) * (1.0 - smoothstep(0.2, 1.0, r)) * 0.8;
  float a = core + halo + spikes;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol * a, 1.0);
}`;

// dust near the camera; each particle is a quad stretched along its own screen motion
const DUST_VERT = /* glsl */ `
attribute vec3 aOff;
attribute float aSeed;
uniform vec3 uCam;
uniform float uBox;
uniform mat4 uPrevVP;
uniform mat4 uVP;
uniform float uAspect;
uniform float uSize;
uniform float uGain;
varying float vA;
varying vec2 vQ;
void main() {
  vec3 w = uCam + mod(aOff - uCam + uBox * 0.5, uBox) - uBox * 0.5;
  vec4 c = uVP * vec4(w, 1.0);
  vec4 pc = uPrevVP * vec4(w, 1.0);
  vec2 a = c.xy / c.w, b = pc.xy / max(pc.w, 1e-3);
  vec2 d = (a - b) * vec2(uAspect, 1.0);
  float len = length(d);
  vec2 dir = len > 1e-5 ? d / len : vec2(0.0, 1.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  float dist = length(w - uCam);
  float sz = uSize / max(dist, 0.5);
  float stretch = min(len, 0.5);
  vec2 q = position.xy; // x along motion (-1..1), y across
  vec2 off = dir * (q.x * (sz + stretch * 0.5)) + nrm * (q.y * sz);
  // shift so the streak trails behind the particle
  off -= dir * stretch * 0.5;
  gl_Position = vec4(a + off / vec2(uAspect, 1.0), c.z / c.w, 1.0) * c.w;
  float fadeNear = smoothstep(0.6, 2.5, dist), fadeFar = 1.0 - smoothstep(uBox * 0.32, uBox * 0.5, dist);
  vA = fadeNear * fadeFar * (0.35 + 0.65 * fract(aSeed * 13.7)) * uGain * (1.0 / (1.0 + stretch * 12.0) + stretch * 1.5) * (c.w > 0.0 ? 1.0 : 0.0);
  vQ = q;
}`;
const DUST_FRAG = /* glsl */ `
varying float vA;
varying vec2 vQ;
void main() {
  float a = (1.0 - abs(vQ.y)) * (1.0 - smoothstep(0.4, 1.0, abs(vQ.x)));
  a = a * a * vA;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vec3(0.75, 0.82, 1.0) * a, 1.0);
}`;

export class Sky {
  group = new THREE.Group();
  skyMat: THREE.ShaderMaterial;
  starMat: THREE.ShaderMaterial;
  dustMat: THREE.ShaderMaterial;
  dust: THREE.Mesh;
  private prevVP = new THREE.Matrix4();
  private vp = new THREE.Matrix4();
  constructor(cube: THREE.CubeTexture, opts: { stars: number; dust: number; dpr: number }) {
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: { tSky: { value: cube }, uRot: { value: new THREE.Matrix3() }, uGain: { value: 1.0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uTime: U.uTime },
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), this.skyMat);
    sky.renderOrder = -1000;
    sky.frustumCulled = false;
    sky.onBeforeRender = (_r, _s, cam) => { sky.position.copy(cam.position); };
    this.group.add(sky);

    // stars: a magnitude distribution with many faint and a few bright, coloured by temperature
    const R = rng(77);
    const n = opts.stars;
    const pos = new Float32Array(n * 3), mag = new Float32Array(n), col = new Float32Array(n * 3), seed = new Float32Array(n);
    const temps = [new THREE.Color('#9fbaff'), new THREE.Color('#cfe0ff'), new THREE.Color('#fff4ea'), new THREE.Color('#ffe0b8'), new THREE.Color('#ffc28a')];
    for (let i = 0; i < n; i++) {
      const u = R() * 2 - 1, t = R() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      // gather a little toward the galactic band
      const band = new THREE.Vector3(0.42, 0.86, 0.28).normalize();
      const v = new THREE.Vector3(s * Math.cos(t), u, s * Math.sin(t));
      if (R() < 0.45) { const k = v.dot(band); v.addScaledVector(band, -k * 0.85).normalize(); }
      pos[i * 3] = v.x * 900; pos[i * 3 + 1] = v.y * 900; pos[i * 3 + 2] = v.z * 900;
      const m = Math.pow(R(), 5.5);
      mag[i] = 0.18 + m * 0.95;
      const c = temps[Math.min(4, Math.floor(Math.pow(R(), 1.6) * 5))];
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      seed[i] = R();
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
    sg.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    sg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
      uniforms: { uTime: U.uTime, uScale: { value: opts.dpr }, uGain: { value: 2.2 } },
    });
    const stars = new THREE.Points(sg, this.starMat);
    stars.renderOrder = -999;
    stars.frustumCulled = false;
    stars.onBeforeRender = (_r, _s, cam) => { stars.position.copy(cam.position); };
    this.group.add(stars);

    // dust
    const dn = opts.dust;
    const base = new THREE.PlaneGeometry(2, 2);
    const dg = new THREE.InstancedBufferGeometry();
    dg.index = base.index;
    dg.setAttribute('position', base.getAttribute('position'));
    const off = new Float32Array(dn * 3), ds = new Float32Array(dn);
    const box = 60;
    for (let i = 0; i < dn; i++) { off[i * 3] = R() * box; off[i * 3 + 1] = R() * box; off[i * 3 + 2] = R() * box; ds[i] = R(); }
    dg.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
    dg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(ds, 1));
    dg.instanceCount = dn;
    this.dustMat = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uCam: { value: new THREE.Vector3() }, uBox: { value: box }, uPrevVP: { value: new THREE.Matrix4() }, uVP: { value: new THREE.Matrix4() }, uAspect: { value: 1 }, uSize: { value: 0.035 }, uGain: { value: 0.9 } },
    });
    this.dust = new THREE.Mesh(dg, this.dustMat);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 5;
    this.group.add(this.dust);
  }
  update(cam: THREE.PerspectiveCamera, aspect: number) {
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const u = this.dustMat.uniforms;
    u.uPrevVP.value.copy(this.prevVP);
    u.uVP.value.copy(this.vp);
    u.uCam.value.copy(cam.position);
    u.uAspect.value = aspect;
    this.prevVP.copy(this.vp);
  }
}
