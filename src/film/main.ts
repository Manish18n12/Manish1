import * as THREE from 'three';
import './film.css';
import { Engine } from './engine';
import { Sky } from './sky';
import { Rig, Frame, RigState } from './rig';
import { Input } from './input';
import { plan } from './story';
import { preloadFonts, Inscription, syncAll } from './text';
import { U, clamp, smooth, Layout, lerp } from './shared';
import { buildRift } from './worlds/rift';
import { buildIslands } from './worlds/islands';
import { buildCircles } from './worlds/circles';
import { buildGates } from './worlds/gates';
import { buildPlanets } from './worlds/planets';
import { buildHorizon } from './worlds/horizon';
import type { Tick, WorldModule } from './worlds/types';
import { CHAPTERS, PROFILE } from './content';
import { Hud } from './hud';
import { Score } from './score';

// ---------------------------------------------------------------- which film: phone or laptop
const qs = new URLSearchParams(location.search);
const forced = qs.get('device');
const coarse = matchMedia('(pointer: coarse)').matches;
const touch = forced ? forced === 'phone' : coarse;
const smallScreen = Math.min(screen.width, screen.height) <= 820;
const layout: Layout = forced ? (forced === 'phone' ? 'ph' : 'pc') : (touch && smallScreen && innerHeight >= innerWidth ? 'ph' : 'pc');
document.documentElement.dataset.layout = layout;
document.documentElement.classList.toggle('touch', touch);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const engine = new Engine(canvas, { layout, touch });
const { scene, camera } = engine;

// ---------------------------------------------------------------- assets
const tag = layout === 'ph' ? 'ph' : 'pc';
const loadSky = new Promise<THREE.CubeTexture>((res) => {
  const faces = ['px', 'nx', 'py', 'ny', 'pz', 'nz'].map((f) => `/film/sky/${tag}_${f}.webp`);
  new THREE.CubeTextureLoader().load(faces, (t) => { t.colorSpace = THREE.SRGBColorSpace; res(t); }, undefined, () => res(new THREE.CubeTexture()));
});

// ---------------------------------------------------------------- the flight plan
const { beats, legs } = plan(layout);
const rig = new Rig(beats, legs);
const beatIndex = new Map(beats.map((b, i) => [b.id, i]));
const state: RigState = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40, roll: 0, beat: 0, inDwell: true, legT: 0, leg: -1, speed: 0 };

const scroller = document.getElementById('scroller')!;
const input = new Input(scroller, camera, touch);
const unitPx = () => (layout === 'ph' ? innerHeight * 0.85 : innerHeight * 0.8);
input.setLength(rig.total, unitPx());
input.setSettle((s, dir) => {
  // only between beats: finish the flight in the direction the viewer was going
  for (let i = 0; i < beats.length; i++) {
    const [a, b] = rig.dwellRange(i);
    if (s >= a - 0.02 && s <= b + 0.02) return null;
  }
  for (let i = 0; i < beats.length - 1; i++) {
    const [a, b] = rig.legRange(i);
    if (s > a && s < b) {
      const t = (s - a) / (b - a);
      if (dir > 0 && t > 0.08) return rig.dwellRange(i + 1)[0] + 0.12;
      if (dir < 0 && t < 0.92) return rig.dwellRange(i)[1] - 0.12;
      return null;
    }
  }
  return null;
});

const frames = (id: string): Frame => {
  const b = beats[beatIndex.get(id) ?? 0];
  const a = b.arrive, l = b.leave || b.arrive;
  const mid = { pos: a.pos.clone().lerp(l.pos, 0.5), target: a.target.clone().lerp(l.target, 0.5), fov: lerp(a.fov, l.fov, 0.5), roll: a.roll };
  return new Frame(mid, innerWidth / innerHeight, innerHeight);
};

// ---------------------------------------------------------------- worlds
const texCache = new Map<string, THREE.Texture>();
const texLoader = new THREE.TextureLoader();
const tex = (url: string, srgb = true) => {
  let t = texCache.get(url);
  if (!t) {
    t = texLoader.load(url);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = Math.min(8, engine.renderer.capabilities.getMaxAnisotropy());
    texCache.set(url, t);
  }
  return t;
};
const worlds: WorldModule[] = [];
const rift = buildRift({ layout, dpr: engine.dpr });
worlds.push(rift);
worlds.push(buildIslands({ layout, tex }));
worlds.push(buildCircles({ layout }));
const gatesW = buildGates({ layout });
worlds.push(gatesW);
const horizonW = buildHorizon({ layout });
worlds.push(buildPlanets({ layout, tex, fly: (id) => { const i = beatIndex.get(id); if (i !== undefined) input.flyTo(rig.beatScroll(i)); } }));
worlds.push(horizonW);

// region moods: light, fog and sky for each beat, blended while flying
interface Mood { fog: string; dens: number; key: string; keyDir: [number, number, number]; rim: string; top: string; bot: string; sky: number; tint: string; bloom: number; exp: number; dust: number }
const M = (fog: string, dens: number, key: string, keyDir: [number, number, number], rim: string, top: string, bot: string, sky: number, tint: string, bloom: number, exp: number, dust: number): Mood => ({ fog, dens, key, keyDir, rim, top, bot, sky, tint, bloom, exp, dust });
const MOODS: Record<string, Mood> = {
  rift: M('#05040c', 0.004, '#cfe6ff', [0, 0.4, 1], '#7f6bff', '#1a1640', '#06050f', 1.25, '#ffffff', 0.55, 1.0, 0.35),
  stele: M('#1b1238', 0.0085, '#ffd9b8', [-0.45, 0.72, 0.4], '#9b7bff', '#3a3578', '#120c26', 1.1, '#fff2f6', 0.7, 1.08, 0.7),
  timeline: M('#191440', 0.0085, '#ffdcc0', [-0.4, 0.7, 0.45], '#7fa8ff', '#33397a', '#100c26', 1.05, '#f4f2ff', 0.7, 1.06, 0.7),
  craft: M('#0d0a24', 0.007, '#c9b8ff', [0.2, 0.8, 0.5], '#b06bff', '#241c55', '#070512', 0.9, '#efe6ff', 0.95, 1.05, 0.55),
  craft2: M('#0d0a24', 0.007, '#c9b8ff', [0.2, 0.8, 0.5], '#b06bff', '#241c55', '#070512', 0.9, '#efe6ff', 0.95, 1.05, 0.55),
  craft3: M('#0d0a24', 0.007, '#c9b8ff', [0.2, 0.8, 0.5], '#b06bff', '#241c55', '#070512', 0.9, '#efe6ff', 0.95, 1.05, 0.55),
  craft4: M('#0d0a24', 0.007, '#c9b8ff', [0.2, 0.8, 0.5], '#b06bff', '#241c55', '#070512', 0.9, '#efe6ff', 0.95, 1.05, 0.55),
  gates0: M('#0a1a2c', 0.0095, '#bfe8ff', [0.3, 0.6, 0.7], '#4fdcff', '#1d3a5e', '#060c16', 0.95, '#e6f6ff', 0.85, 1.06, 0.8),
  gate1: M('#0a1a2c', 0.0095, '#bfe8ff', [0.3, 0.6, 0.7], '#4fdcff', '#1d3a5e', '#060c16', 0.95, '#e6f6ff', 0.85, 1.06, 0.8),
  gate2: M('#0a1a2c', 0.0095, '#bfe8ff', [0.3, 0.6, 0.7], '#4fdcff', '#1d3a5e', '#060c16', 0.95, '#e6f6ff', 0.85, 1.06, 0.8),
  system: M('#140b08', 0.003, '#ffd2a0', [0.5, 0.35, -0.8], '#ff9a5c', '#2a1c2e', '#08060a', 0.85, '#fff0e4', 0.9, 1.04, 0.4),
  p0: M('#140b08', 0.003, '#ffd2a0', [0.5, 0.35, -0.8], '#ff9a5c', '#2a1c2e', '#08060a', 0.85, '#fff0e4', 0.9, 1.04, 0.4),
  p1: M('#08101c', 0.003, '#ffe2c0', [0.55, 0.3, -0.78], '#5fb8ff', '#1c2a3e', '#05070c', 0.85, '#eef6ff', 0.85, 1.04, 0.4),
  p2: M('#100c0a', 0.003, '#ffd6a6', [0.6, 0.3, -0.74], '#ffaa55', '#2a2020', '#08060a', 0.85, '#fff2e6', 0.9, 1.04, 0.4),
  p3: M('#140e08', 0.003, '#ffdcb0', [0.62, 0.32, -0.7], '#ffb870', '#2e2418', '#0a0806', 0.85, '#fff4e8', 0.85, 1.04, 0.4),
  p4: M('#0e0a18', 0.003, '#ffe0c8', [0.6, 0.35, -0.7], '#a990ff', '#221c3a', '#07060c', 0.85, '#f4eeff', 0.85, 1.04, 0.4),
  horizon: M('#060404', 0.002, '#ffd6b0', [0, 0.3, 1], '#ff9a40', '#1a1210', '#040303', 0.7, '#ffe8d8', 0.62, 1.0, 0.3),
};
const tmpA = new THREE.Color(), tmpB = new THREE.Color();
function applyMood(i: number, j: number, t: number) {
  const a = MOODS[beats[i].id] || MOODS.rift, b = MOODS[beats[j].id] || a;
  U.uFogColor.value.copy(tmpA.set(a.fog)).lerp(tmpB.set(b.fog), t);
  U.uFogDensity.value = lerp(a.dens, b.dens, t);
  U.uKeyColor.value.copy(tmpA.set(a.key)).lerp(tmpB.set(b.key), t);
  U.uKeyDir.value.set(lerp(a.keyDir[0], b.keyDir[0], t), lerp(a.keyDir[1], b.keyDir[1], t), lerp(a.keyDir[2], b.keyDir[2], t)).normalize();
  U.uRimColor.value.copy(tmpA.set(a.rim)).lerp(tmpB.set(b.rim), t);
  U.uSkyTop.value.copy(tmpA.set(a.top)).lerp(tmpB.set(b.top), t);
  U.uSkyBottom.value.copy(tmpA.set(a.bot)).lerp(tmpB.set(b.bot), t);
  if (sky) {
    sky.skyMat.uniforms.uGain.value = lerp(a.sky, b.sky, t);
    sky.skyMat.uniforms.uTint.value.copy(tmpA.set(a.tint)).lerp(tmpB.set(b.tint), t);
    sky.dustMat.uniforms.uGain.value = lerp(a.dust, b.dust, t);
  }
  const pu = engine.post.comp.uniforms;
  pu.uBloom.value = lerp(a.bloom, b.bloom, t);
  pu.uExposure.value = lerp(a.exp, b.exp, t);
}

// ---------------------------------------------------------------- HUD and sound
const hud = new Hud(layout, CHAPTERS, (chapterIndex) => {
  const bi = beats.findIndex((b) => b.chapter === chapterIndex);
  if (bi >= 0) input.flyTo(rig.beatScroll(bi) - (beats[bi].dwell * 0.3));
});
const score = new Score();
hud.onSound = () => score.toggle();
for (const w of worlds) w.clickables.forEach((c) => input.clickables.push(c));
// clicking the hint, or the begin button, flies into chapter one
hud.onBegin = () => input.flyTo(rig.dwellRange(1)[0] + 0.15, 3.2);

// ---------------------------------------------------------------- loop
let sky: Sky | null = null;
const clock = new THREE.Clock();
let time = 0;
let last = performance.now();
const camUp = new THREE.Vector3();
const look = new THREE.Matrix4();
const fps = qs.has('fps') ? document.createElement('div') : null;
if (fps) { fps.className = 'fps'; document.body.appendChild(fps); }
let fpsAcc = 0, fpsN = 0;

function legProgress(i: number) {
  const [a, b] = rig.legRange(i);
  return clamp((input.s - a) / Math.max(1e-6, b - a), 0, 1);
}
function rel(id: string) {
  const i = beatIndex.get(id);
  if (i === undefined) return -99;
  return input.s - rig.dwellRange(i)[0];
}

const lensOut = { center: new THREE.Vector2(), axis: 0, half: 0.3, strength: 0 };
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  const dtMs = now - last; last = now;
  const dt = Math.min(0.05, clock.getDelta());
  time += dt;
  U.uTime.value = time;
  input.update(dt, now);
  rig.evaluate(input.s, state);

  // camera: the flight pose, plus a breath of parallax from the pointer or the phone's tilt
  camera.position.copy(state.pos);
  look.lookAt(state.pos, state.target, camUp.set(0, 1, 0));
  camera.quaternion.setFromRotationMatrix(look);
  if (state.roll) camera.rotateZ(state.roll);
  const par = reduced ? 0 : 1;
  const px = input.ptr.x * par, py = input.ptr.y * par;
  camera.translateX(px * (layout === 'ph' ? 0.45 : 0.6));
  camera.translateY(py * (layout === 'ph' ? 0.35 : 0.4));
  camera.rotateY(-px * 0.012);
  camera.rotateX(py * 0.01);
  if (!reduced) { camera.rotateZ(Math.sin(time * 0.31) * 0.0025); camera.translateY(Math.sin(time * 0.53) * 0.04); }
  if (Math.abs(camera.fov - state.fov) > 0.01) { camera.fov = state.fov; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();

  // mood
  if (state.inDwell) applyMood(state.beat, state.beat, 0);
  else { const t = state.legT; applyMood(state.leg, state.leg + 1, t * t * (3 - 2 * t)); }

  const tick: Tick = { dt, time, s: input.s, state, cam: camera, legProgress, rel };
  for (const w of worlds) w.update(tick);
  if (sky) sky.update(camera, engine.w / engine.h);

  // lenses and flash
  const pu = engine.post.comp.uniforms;
  rift.lensInfo(camera, lensOut);
  pu.uRift.value.set(lensOut.center.x, lensOut.center.y, lensOut.half, lensOut.strength);
  pu.uRiftAxis.value = lensOut.axis;
  horizonW.lens(camera, pu.uHole.value);
  const dive = legProgress(0);
  // crossing the veil: the light swells (bloom and exposure), with only a breath of added colour
  const cross = Math.max(Math.exp(-Math.pow((dive - 0.58) / 0.1, 2)), gatesW.flash * 0.8);
  pu.uFlash.value = cross * 0.1;
  pu.uBloom.value *= 1 + cross * 1.4;
  pu.uExposure.value *= 1 + cross * 0.22;
  pu.uCA.value = 0.012 + Math.min(0.08, Math.abs(input.vel) * 0.01) + cross * 0.03;
  pu.uTime.value = time;

  hud.update(input.s / rig.total, beats[state.beat].chapter, state.beat === 0 && input.s < 0.3);
  score.update(beats[state.beat].chapter, Math.abs(input.vel));
  engine.render();
  engine.adapt(dtMs, now);
  if (fps) { fpsAcc += dtMs; fpsN++; if (fpsN >= 30) { fps.textContent = `${(1000 / (fpsAcc / fpsN)).toFixed(0)} fps · ${engine.dpr.toFixed(2)}x · ${layout}`; fpsAcc = 0; fpsN = 0; } }
}

function relayout() {
  input.setLength(rig.total, unitPx());
  for (const w of worlds) w.layout(frames);
}
engine.onResize.push(relayout);

// a phone turned on its side gets the wide film; turned back, the tall one
let lastPortrait = innerHeight >= innerWidth;
window.addEventListener('resize', () => {
  const p = innerHeight >= innerWidth;
  if (touch && !forced && smallScreen && p !== lastPortrait) {
    sessionStorage.setItem('film-s', String(input.s / rig.total));
    location.reload();
  }
  lastPortrait = p;
});

// ---------------------------------------------------------------- boot
(async () => {
  const [cube] = await Promise.all([loadSky, preloadFonts()]);
  sky = new Sky(cube, { stars: layout === 'ph' ? 9000 : 20000, dust: layout === 'ph' ? 900 : 1600, dpr: engine.dpr });
  scene.add(sky.group);
  for (const w of worlds) scene.add(w.group);
  relayout();
  const allTexts: Inscription[] = worlds.flatMap((w) => w.texts);
  await Promise.race([syncAll(allTexts), new Promise((r) => setTimeout(r, 12000))]);
  // compile every world's shaders up front, so no chapter hitches the first time it comes into view
  for (const w of worlds) w.group.visible = true;
  try { await Promise.race([engine.renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 6000))]); } catch { /* compiled on first use instead */ }
  // restore a position across an orientation reload, or a debug start point
  const saved = sessionStorage.getItem('film-s');
  const start = qs.get('s');
  if (start) window.scrollTo(0, parseFloat(start) * input.unit);
  else if (saved) { sessionStorage.removeItem('film-s'); window.scrollTo(0, parseFloat(saved) * rig.total * input.unit); }
  input.update(0.016, performance.now());
  input.s = input.target;
  document.documentElement.classList.add('ready');
  hud.ready();
  rift.tearIn();
  frame();
  // fetch the later chapters' textures once the opening is running smoothly
  window.setTimeout(() => { for (const w of worlds) w.warm?.(); }, 4500);
  (window as unknown as { __film: unknown }).__film = {
    rig, input, beats, worlds, go: (s: number) => input.jump(s),
    beat: (id: string) => { const i = beatIndex.get(id) ?? 0; input.jump(rig.beatScroll(i)); },
  };
  void PROFILE; void smooth;
})();
