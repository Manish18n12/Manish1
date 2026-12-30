import * as THREE from 'three';

// One set of uniforms shared by every world material, so light, fog and time stay in step
// as the camera flies from one world into the next.
export const U = {
  uTime: { value: 0 },
  uFogColor: { value: new THREE.Color('#0a0716') },
  uFogDensity: { value: 0.004 },
  uKeyDir: { value: new THREE.Vector3(-0.4, 0.75, 0.35).normalize() },
  uKeyColor: { value: new THREE.Color('#ffe2c2') },
  uRimColor: { value: new THREE.Color('#8c6bff') },
  uSkyTop: { value: new THREE.Color('#2a2160') },
  uSkyBottom: { value: new THREE.Color('#0b0a1f') },
  uCamPos: { value: new THREE.Vector3() },
};

export const NOISE = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
float fbm3(vec3 p) { return 0.5 * snoise(p) + 0.25 * snoise(p * 2.03 + 7.1) + 0.125 * snoise(p * 4.07 + 3.3); }
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

// Exponential-squared fog toward the region's colour; used by every lit world material.
export const FOG = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogDensity;
vec3 applyFog(vec3 col, float dist) {
  float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  return mix(col, uFogColor, clamp(f, 0.0, 1.0));
}
`;

// Painterly lighting in an anime spirit: a soft terminator, a cool rim from the nebula,
// and a two-tone sky ambient. Cheap, readable, and consistent across worlds.
export const LIGHT = /* glsl */ `
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uRimColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyBottom;
vec3 shadeAnime(vec3 albedo, vec3 n, vec3 v, float ao) {
  float ndl = dot(n, uKeyDir);
  float lit = smoothstep(-0.12, 0.42, ndl);
  vec3 amb = mix(uSkyBottom, uSkyTop, n.y * 0.5 + 0.5);
  vec3 c = albedo * (amb * (0.55 + 0.45 * ao) + uKeyColor * lit * (0.25 + 0.75 * ao));
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  // rims belong to silhouettes; a meadow seen at a grazing angle is not a silhouette
  rim *= 1.0 - 0.85 * smoothstep(0.45, 0.92, n.y);
  #ifndef RIM_K
  #define RIM_K 0.9
  #endif
  c += uRimColor * rim * (0.35 + 0.65 * (1.0 - lit)) * RIM_K;
  return c;
}
`;

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Seeded random, so every visitor sees the same universe.
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Layout = 'pc' | 'ph';

export interface Ctx {
  scene: THREE.Scene;
  layout: Layout;
  quality: 'high' | 'mid' | 'low';
  renderer: THREE.WebGLRenderer;
  aspect: () => number;
  tex: (url: string, srgb?: boolean) => THREE.Texture;
}
