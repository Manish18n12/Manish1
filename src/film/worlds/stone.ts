import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { NOISE, FOG, LIGHT, U } from '../shared';

// Carved stone: the surface that inscriptions live on (steles, rune stones, plinths).
// Grain and strata come from noise; a line of runes is cut around the face and fills with light.

const VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
varying vec3 vP;
varying vec3 vON;
void main() {
  vP = position;
  vON = normal;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
uniform vec3 uHalf;
uniform vec3 uRune;
uniform float uRuneOn;
uniform float uSeed;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec3 uTone;
varying vec3 vN;
varying vec3 vW;
varying vec3 vP;
varying vec3 vON;
${NOISE}
${FOG}
${LIGHT}
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uCamPos - vW);
  vec3 q = vP + uSeed;
  float grain = fbm3(q * 1.6) * 0.5 + 0.5;
  float fine = snoise(q * 9.0) * 0.5 + 0.5;
  float strata = sin(vP.y * 3.1 + fbm3(q * 0.6) * 3.0) * 0.5 + 0.5;
  vec3 alb = uTone * (0.72 + 0.28 * grain) * (0.9 + 0.1 * fine) * (0.92 + 0.08 * strata);
  // weathering darker toward the bottom and the edges
  float edge = smoothstep(0.85, 1.0, max(abs(vP.x) / uHalf.x, abs(vP.y) / uHalf.y));
  alb *= 1.0 - edge * 0.25;
  alb *= 0.78 + 0.22 * smoothstep(-uHalf.y, uHalf.y * 0.4, vP.y);
  float ao = 0.75 + 0.25 * grain;
  vec3 col = shadeAnime(alb, n, v, ao);
  // the face: a sunken panel and a cut line of runes that fills with light
  float face = step(0.6, vON.z) * step(0.0, vP.z);
  vec2 fp = vP.xy;
  float inset = min(uHalf.x, uHalf.y) * 0.09;
  float d = box(fp, uHalf.xy - inset);
  float line = (1.0 - smoothstep(0.0, 0.018, abs(d))) * face;
  float d2 = box(fp, uHalf.xy - inset * 1.7);
  float runes = (1.0 - smoothstep(0.0, 0.012, abs(d2))) * face;
  float dash = step(0.35, fract((fp.x + fp.y) * 3.2 + uSeed)) * step(0.5, fract(fp.x * 1.3 + fp.y * 0.9 + uSeed * 3.0));
  float panel = (1.0 - smoothstep(-0.02, 0.02, d)) * face;
  col *= 1.0 - panel * 0.22;
  float on = uRuneOn * (0.85 + 0.15 * sin(uTime * 1.7 + fp.x * 2.0));
  col += uRune * (line * 1.25 + runes * dash * 0.8) * on;
  col = applyFog(col, length(uCamPos - vW));
  gl_FragColor = vec4(col, 1.0);
}`;

export function slabMaterial(half: THREE.Vector3, rune: THREE.ColorRepresentation, tone: THREE.ColorRepresentation = '#5b5570', seed = 0) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: {
      uHalf: { value: half.clone() }, uRune: { value: new THREE.Color(rune) }, uRuneOn: { value: 0 }, uSeed: { value: seed },
      uTone: { value: new THREE.Color(tone) },
      uCamPos: U.uCamPos, uTime: U.uTime, uFogColor: U.uFogColor, uFogDensity: U.uFogDensity,
      uKeyDir: U.uKeyDir, uKeyColor: U.uKeyColor, uRimColor: U.uRimColor, uSkyTop: U.uSkyTop, uSkyBottom: U.uSkyBottom,
    },
  });
}

/** a slab that can be resized to fit what is written on it */
export class Slab extends THREE.Mesh {
  mat: THREE.ShaderMaterial;
  depth: number;
  constructor(rune: THREE.ColorRepresentation, tone?: THREE.ColorRepresentation, seed = 0, depth = 0.4) {
    const mat = slabMaterial(new THREE.Vector3(1, 1, depth / 2), rune, tone, seed);
    super(new RoundedBoxGeometry(1, 1, depth, 3, Math.min(0.08, depth * 0.3)), mat);
    this.mat = mat;
    this.depth = depth;
  }
  /** size the slab (world units) */
  fit(w: number, h: number) {
    this.geometry.dispose();
    const r = Math.min(0.12, Math.min(w, h) * 0.04, this.depth * 0.4);
    this.geometry = new RoundedBoxGeometry(w, h, this.depth, 3, r);
    (this.mat.uniforms.uHalf.value as THREE.Vector3).set(w / 2, h / 2, this.depth / 2);
  }
  set runes(v: number) { this.mat.uniforms.uRuneOn.value = v; }
}
