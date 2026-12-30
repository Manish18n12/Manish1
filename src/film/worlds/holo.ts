import * as THREE from 'three';
import { NOISE, U } from '../shared';

// Glass panels for the last two chapters: dark smoked glass, a hairline of light around the
// edge, corner brackets, slow scanlines. They are objects in the scene, lit by their own glow.

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const PANEL_FRAG = /* glsl */ `
uniform vec2 uSize;     // world size, for square corners and even lines
uniform vec3 uColor;
uniform float uOn;
uniform float uTime;
uniform float uRadius;
varying vec2 vUv;
${NOISE}
float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec2 p = (vUv - 0.5) * uSize;
  float d = sdRound(p, uSize * 0.5, uRadius);
  float aa = fwidth(d) * 1.2;
  float inside = 1.0 - smoothstep(-aa, aa, d);
  if (inside <= 0.0) discard;
  float edge = 1.0 - smoothstep(0.0, aa * 2.0 + uSize.y * 0.004, abs(d + uSize.y * 0.004));
  // corner brackets
  vec2 c = abs(p) - (uSize * 0.5 - uSize.y * 0.045);
  float br = step(0.0, c.x) * step(0.0, c.y);
  float bracket = br * (1.0 - smoothstep(0.0, aa * 2.0 + uSize.y * 0.006, abs(d + uSize.y * 0.018)));
  // reveal: the panel wipes on from the top
  float wipe = smoothstep(uOn * 1.15 - 0.15, uOn * 1.15, 1.0 - vUv.y);
  float on = 1.0 - wipe;
  float scan = 0.5 + 0.5 * sin(vUv.y * uSize.y * 9.0 - uTime * 2.0);
  float n = snoise(vec3(p * 0.9, uTime * 0.15)) * 0.5 + 0.5;
  vec3 glass = vec3(0.012, 0.012, 0.03) + uColor * (0.012 + 0.012 * n + 0.006 * scan);
  // a soft lift toward the top edge, like light caught in glass
  glass += uColor * 0.03 * smoothstep(0.4, 1.0, vUv.y);
  vec3 col = glass + uColor * (edge * 0.9 + bracket * 1.6);
  float a = inside * on * (0.8 + 0.2 * max(edge, bracket));
  gl_FragColor = vec4(col * a, a);
}`;

const PILL_FRAG = /* glsl */ `
uniform vec2 uSize;
uniform vec3 uColor;
uniform float uOn;
uniform float uHover;
uniform float uTime;
varying vec2 vUv;
float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec2 p = (vUv - 0.5) * uSize;
  float d = sdRound(p, uSize * 0.5 - uSize.y * 0.12, uSize.y * 0.38);
  float aa = fwidth(d) * 1.2;
  float inside = 1.0 - smoothstep(-aa, aa, d);
  float ring = 1.0 - smoothstep(0.0, aa * 2.0 + uSize.y * 0.02, abs(d));
  float glow = exp(-max(d, 0.0) / (uSize.y * 0.12)) * (1.0 - inside);
  float sweep = exp(-pow((vUv.x - fract(uTime * 0.25) * 1.6 + 0.3) / 0.08, 2.0)) * inside;
  vec3 col = uColor * (inside * (0.08 + uHover * 0.22) + ring * 1.3 + glow * (0.35 + uHover * 0.5) + sweep * 0.25);
  float a = max(inside * 0.9, max(ring, glow * 0.6)) * uOn;
  gl_FragColor = vec4(col * uOn, a);
}`;

const premul = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

export class HoloPanel extends THREE.Mesh {
  u: Record<string, THREE.IUniform>;
  constructor(color: THREE.Color) {
    const u = { uSize: { value: new THREE.Vector2(1, 1) }, uColor: { value: color }, uOn: { value: 0 }, uTime: U.uTime, uRadius: { value: 0.1 } };
    super(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: PANEL_FRAG, uniforms: u, transparent: true, depthWrite: false, ...premul }));
    this.u = u;
    this.renderOrder = 9;
  }
  fit(w: number, h: number) { this.scale.set(w, h, 1); this.u.uSize.value.set(w, h); this.u.uRadius.value = Math.min(w, h) * 0.035; }
  set on(v: number) { this.u.uOn.value = v; this.visible = v > 0.002; }
}

export class Pill extends THREE.Mesh {
  u: Record<string, THREE.IUniform>;
  hoverT = 0;
  constructor(color: THREE.Color) {
    const u = { uSize: { value: new THREE.Vector2(1, 1) }, uColor: { value: color }, uOn: { value: 0 }, uHover: { value: 0 }, uTime: U.uTime };
    super(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: PILL_FRAG, uniforms: u, transparent: true, depthWrite: false, ...premul }));
    this.u = u;
    this.renderOrder = 10;
  }
  /** w and h of the button itself; the plane is a little larger to hold the glow */
  fit(w: number, h: number) { const W = w + h * 0.24, H = h * 1.24; this.scale.set(W, H, 1); this.u.uSize.value.set(W, H); }
  set on(v: number) { this.u.uOn.value = v; this.visible = v > 0.002; this.userData.alpha = v; }
  tick(dt: number) { const h = this.u.uHover.value; this.u.uHover.value = h + (this.hoverT - h) * (1 - Math.exp(-dt * 10)); }
}
