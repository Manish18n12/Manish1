import './journey.css';
import { Film, Layer, View } from './gl';
import { SCENES, CONTACT } from './story';
import { toggleSound, setScene } from './sound';

type Tag = 'pc' | 'ph';
interface Hot { id: string; x: number; y: number; label: string; href: string }
interface Asset {
  key: string; w: number; h: number; ready: boolean; failed?: boolean; loading?: Promise<void>;
  color?: WebGLTexture; depth?: WebGLTexture; dmap?: { w: number; h: number; d: Uint8ClampedArray };
  video?: HTMLVideoElement; hots: Hot[];
}

const BASE = '/journey/';
const VER = '?v=3';
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const ease = (x: number) => { x = clamp(x, 0, 1); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const OVER = 0.045;

// ---------------------------------------------------------------- timeline (scroll position → scene, progress, cut)
const INTRO = 0.8, CUT = 0.6, OUTRO = 0.5;
interface Seg { kind: 'intro' | 'hold' | 'cut' | 'outro'; i: number; start: number; len: number }
const segs: Seg[] = [];
let total = 0;
segs.push({ kind: 'intro', i: 0, start: 0, len: INTRO }); total = INTRO;
SCENES.forEach((s, i) => {
  segs.push({ kind: 'hold', i, start: total, len: s.len }); total += s.len;
  if (i < SCENES.length - 1) { segs.push({ kind: 'cut', i, start: total, len: CUT }); total += CUT; }
});
segs.push({ kind: 'outro', i: SCENES.length - 1, start: total, len: OUTRO }); total += OUTRO;
const holdOf = (i: number) => segs.find((s) => s.kind === 'hold' && s.i === i)!;
const segAt = (g: number) => segs.find((s) => g < s.start + s.len) || segs[segs.length - 1];

// ---------------------------------------------------------------- page scaffolding
document.body.innerHTML = `
<canvas id="gl" aria-hidden="true"></canvas>
<img id="still" alt="" />
<div id="spacer"></div>
<div id="flash"></div>
<div class="lb top"></div><div class="lb bot"></div>
<header id="top">
  <a class="brand" href="/" aria-label="Back to start">N Manish Dharshan</a>
  <div id="chap"><span class="n"></span><span class="t"></span></div>
  <div class="right"><a class="cv" href="${CONTACT.resume}" download="Manish_Dharshan_Resume.pdf">Résumé</a><button id="snd" aria-pressed="false" aria-label="Sound"><i></i><i></i><i></i><i></i><span>Sound</span></button><a class="skip" href="/quick">Quick view</a></div>
</header>
<div id="bar" aria-hidden="true">${SCENES.map(() => '<i><b></b></i>').join('')}</div>
<nav id="rail" aria-label="Chapters">${SCENES.map((s, i) => `<button data-i="${i}"><span>${s.rail}</span></button>`).join('')}</nav>
<section id="title">
  <p class="kick">A short film</p>
  <h1><span>N Manish</span> <span>Dharshan</span></h1>
  <p class="sub">Final-year B.Tech AI at SRM. I build RAG and LLM apps end to end. This is how I got here.</p>
  <p class="hint"><span class="m"></span><em>${coarse ? 'Swipe up to begin' : 'Scroll to begin'}</em></p>
</section>
<div id="hots"></div>
<p id="sub" aria-live="polite"><span></span><span></span></p>
<section id="end" aria-label="Contact">
  <p class="q">Your team? <span>Let’s talk.</span></p>
  <div class="acts">
    <a href="mailto:${CONTACT.email}"><b>Email</b><small>${CONTACT.email}</small></a>
    <a href="${CONTACT.linkedin}" target="_blank" rel="noopener"><b>LinkedIn</b><small>n-manish-dharshan</small></a>
    <a href="${CONTACT.github}" target="_blank" rel="noopener"><b>GitHub</b><small>Manish18n12</small></a>
    <a href="${CONTACT.resume}" download="Manish_Dharshan_Resume.pdf"><b>Résumé</b><small>PDF</small></a>
  </div>
  <p class="more"><button id="replay">Watch again</button><a href="/quick">Quick view</a></p>
</section>
<div id="load"><i></i><span>Loading the film</span></div>
<noscript><p style="padding:24px">This film needs JavaScript. <a href="/quick">Open the quick view</a>.</p></noscript>`;

const spacer = $('#spacer');
const sub = $('#sub');
const subSpans = sub.querySelectorAll('span');
const chapN = $('#chap .n'), chapT = $('#chap .t');
const hotsEl = $('#hots');
const bar = $('#bar');
const rail = $('#rail');
const titleEl = $('#title');
const endEl = $('#end');
const flash = $('#flash');
const loader = $('#load');
const still = $<HTMLImageElement>('#still');

let tag: Tag = innerWidth / innerHeight < 0.95 ? 'ph' : 'pc';
document.documentElement.dataset.tag = tag;
document.documentElement.classList.toggle('touch', coarse);

function layoutSpacer() {
  // phones get a slightly shorter scroll per screen; the film still has the same beats
  const perScreen = tag === 'ph' ? 0.9 : 1.0;
  spacer.style.height = `${Math.round(total * perScreen * innerHeight + innerHeight)}px`;
}
layoutSpacer();

// ---------------------------------------------------------------- renderer
let film: Film | null = null;
try { film = new Film($<HTMLCanvasElement>('#gl')); } catch { document.documentElement.classList.add('nogl'); }

let meta: Record<string, { pc: Hot[]; ph: Hot[] }> = {};
let clips: Record<string, string> = {};
const assets: Record<string, Asset> = {};

function loadImg(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => res(im);
    im.onerror = () => rej(new Error(src));
    im.src = src;
  });
}

function asset(i: number, t: Tag = tag): Asset {
  const key = `${SCENES[i].id}_${t}`;
  let a = assets[key];
  if (!a) {
    a = assets[key] = { key, w: t === 'pc' ? 1600 : 900, h: t === 'pc' ? 900 : 1600, ready: false, hots: meta[SCENES[i].id]?.[t] || [] };
    a.loading = (async () => {
      try {
        const [c, d] = await Promise.all([loadImg(BASE + key + '.jpg' + VER), loadImg(BASE + key + '_d.png' + VER)]);
        a.w = c.naturalWidth; a.h = c.naturalHeight;
        const cv = document.createElement('canvas');
        const W = 200, H = Math.round((200 * d.naturalHeight) / d.naturalWidth);
        cv.width = W; cv.height = H;
        const x = cv.getContext('2d', { willReadFrequently: true })!;
        x.drawImage(d, 0, 0, W, H);
        a.dmap = { w: W, h: H, d: x.getImageData(0, 0, W, H).data };
        if (film) { a.color = film.texture(c); a.depth = film.texture(d, true); }
        const clip = clips[key];
        if (clip && film) {
          const v = document.createElement('video');
          v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
          v.src = clip;
          a.video = v;
        }
        a.ready = true;
      } catch {
        a.failed = true;
      }
    })();
  }
  return a;
}

function depthAt(a: Asset, u: number, v: number) {
  if (!a.dmap) return 0.3;
  const x = clamp(Math.round(u * (a.dmap.w - 1)), 0, a.dmap.w - 1);
  const y = clamp(Math.round(v * (a.dmap.h - 1)), 0, a.dmap.h - 1);
  return a.dmap.d[(y * a.dmap.w + x) * 4] / 255;
}

const pic = { x: 0, y: 0, w: innerWidth, h: innerHeight };
function coverScale(a: Asset): [number, number] {
  const av = pic.w / pic.h, ai = a.w / a.h;
  return av > ai ? [1, ai / av] : [av / ai, 1];
}

// ---------------------------------------------------------------- camera per scene
const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
function viewFor(i: number, p: number, a: Asset, now: number): View {
  const s = SCENES[i];
  const e = p < 0 ? p * 0.6 : p > 1 ? 1 + (p - 1) * 0.6 : ease(p);
  const [d0, d1] = s.dolly || [0, 0.2];
  const P = reduce ? d0 : d0 + (d1 - d0) * e;
  const zoom = 1 + 0.55 * P;
  const t = 0.36 * P;
  let f: [number, number] = s.focus ? s.focus[tag] : [0.5, 0.5];
  const fh = a.hots.find((h) => h.id === 'email');
  if (i === SCENES.length - 1 && fh) f = [fh.x + 0.04, fh.y + 0.04];
  const sc = coverScale(a);
  const hx = (0.5 * sc[0]) / (1 + OVER) / zoom, hy = (0.5 * sc[1]) / (1 + OVER) / zoom;
  const pull = reduce ? 0 : 0.55 * clamp(e, 0, 1.1);
  const cx = clamp(0.5 + (f[0] - 0.5) * pull, hx + 0.002, 1 - hx - 0.002);
  const cy = clamp(0.5 + (f[1] - 0.5) * pull, hy + 0.002, 1 - hy - 0.002);
  let mx = 0, my = 0;
  if (!reduce) {
    mx = (s.truck || 0) * (e - 0.5) + 0.0028 * Math.sin(now * 0.00031) + ptr.x * (coarse ? 0.012 : 0.01);
    my = 0.0018 * Math.cos(now * 0.00023) + ptr.y * 0.006;
  }
  if (a.video && !a.video.paused) { return { t: 0, zoom: 1, cx: 0.5, cy: 0.5, mx: 0, my: 0, zf: 0 }; }
  return { t, zoom, cx, cy, mx, my, zf: depthAt(a, f[0], f[1]) };
}

function project(h: Hot, a: Asset, v: View): [number, number] {
  const z = depthAt(a, h.x, h.y);
  const sc = coverScale(a);
  const qx = ((h.x - v.cx - v.mx * (z - v.zf)) * v.zoom) / (1 - v.t * z);
  const qy = ((h.y - v.cy - v.my * (z - v.zf)) * v.zoom) / (1 - v.t * z);
  return [pic.x + (0.5 + (qx * (1 + OVER)) / sc[0]) * pic.w, pic.y + (0.5 + (qy * (1 + OVER)) / sc[1]) * pic.h];
}

// ---------------------------------------------------------------- hotspots (anchored to boards and screens in the render)
const ROWS = ['email', 'linkedin', 'github', 'resume'];
let hotScene = -1;
let hotEls: { h: Hot; el: HTMLElement }[] = [];
function buildHots(i: number, a: Asset) {
  hotScene = i;
  hotsEl.innerHTML = '';
  hotEls = a.hots.filter((h) => h.href && h.id !== 'door').map((h) => {
    const row = ROWS.includes(h.id);
    const el = document.createElement(h.href ? 'a' : 'button');
    el.className = row ? 'hot row' : 'hot';
    if (h.href) {
      (el as HTMLAnchorElement).href = h.href;
      if (/^https?:/.test(h.href)) { (el as HTMLAnchorElement).target = '_blank'; (el as HTMLAnchorElement).rel = 'noopener'; }
      if (h.href.endsWith('.pdf')) (el as HTMLAnchorElement).download = 'Manish_Dharshan_Resume.pdf';
      if (coarse && !row) el.addEventListener('click', (ev) => { if (!el.classList.contains('open')) { ev.preventDefault(); hotEls.forEach((o) => o.el.classList.remove('open')); el.classList.add('open'); } });
    } else {
      el.addEventListener('click', () => { const o = el.classList.contains('open'); hotEls.forEach((q) => q.el.classList.remove('open')); el.classList.toggle('open', !o); });
    }
    el.setAttribute('aria-label', h.label);
    el.innerHTML = row ? '' : `<i></i><span>${h.label}${h.href ? ' <em>\u2197</em>' : ''}</span>`;
    hotsEl.appendChild(el);
    return { h, el };
  });
}

// ---------------------------------------------------------------- subtitles, chapter card, progress
let subText = '', subSlot = 0;
function setSub(text: string) {
  if (text === subText) return;
  subText = text;
  subSpans[subSlot].classList.remove('on');
  subSlot ^= 1;
  subSpans[subSlot].textContent = text;
  if (text) subSpans[subSlot].classList.add('on');
}
let chapShown = -1;
function setChapter(i: number) {
  if (i === chapShown) return;
  chapShown = i;
  const s = SCENES[i];
  if (coarse && chapShown >= 0 && navigator.vibrate) navigator.vibrate(8);
  chapN.textContent = s.chapter;
  chapT.textContent = s.place;
  rail.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === i));
}
const barFills = [...bar.querySelectorAll('b')] as HTMLElement[];

// ---------------------------------------------------------------- scroll, keys, jumps
let g = 0, gTarget = 0;
const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - innerHeight);
const perUnit = () => maxScroll() / total;
function readScroll() { gTarget = clamp(scrollY / perUnit(), 0, total); }
let settleT = 0, dir = 1;
addEventListener('scroll', () => {
  const before = gTarget;
  readScroll();
  if (gTarget !== before) dir = gTarget > before ? 1 : -1;
  clearTimeout(settleT);
  settleT = window.setTimeout(() => {
    const sg = segAt(gTarget);
    if (sg.kind !== 'cut') return;
    const x = (gTarget - sg.start) / sg.len;
    if (x < 0.04 || x > 0.96) return;
    const to = dir < 0 ? sg.start - 0.001 : sg.start + sg.len + 0.02;
    scrollTo({ top: to * perUnit(), behavior: reduce ? 'auto' : 'smooth' });
  }, 240);
}, { passive: true });

let current = 0;
function jumpTo(i: number) {
  if (i >= SCENES.length) { scrollTo({ top: maxScroll(), behavior: reduce ? 'auto' : 'smooth' }); return; }
  i = clamp(i, 0, SCENES.length - 1);
  const target = (holdOf(i).start + 0.02) * perUnit();
  if (Math.abs(i - current) <= 1 || reduce) { scrollTo({ top: target, behavior: reduce ? 'auto' : 'smooth' }); return; }
  flash.classList.add('on');
  setTimeout(() => {
    scrollTo({ top: target, behavior: 'auto' });
    readScroll(); g = gTarget;
    setTimeout(() => flash.classList.remove('on'), 60);
  }, 280);
}
rail.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b) jumpTo(+b.dataset.i!);
});
bar.addEventListener('click', (e) => {
  const r = bar.getBoundingClientRect();
  jumpTo(Math.floor(((e.clientX - r.left) / r.width) * SCENES.length));
});
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.key === ' ' && (e.target as HTMLElement).closest?.('a,button')) return;
  if (['ArrowDown', 'PageDown', 'ArrowRight', ' '].includes(e.key)) { e.preventDefault(); jumpTo(g < INTRO ? 0 : current + 1); }
  else if (['ArrowUp', 'PageUp', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); jumpTo(current - 1); }
  else if (e.key === 'Home') { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); }
});
$('#snd').addEventListener('click', (e) => {
  e.stopPropagation();
  const on = toggleSound();
  const b = $('#snd'); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on);
  if (on) setScene(current, (SCENES[current].fx || []).includes('rain'));
});
$('#replay').addEventListener('click', () => { flash.classList.add('on'); setTimeout(() => { scrollTo({ top: 0, behavior: 'auto' }); readScroll(); g = 0; flash.classList.remove('on'); }, 280); });
titleEl.addEventListener('click', () => jumpTo(0));
// phones: tap the right side of the picture for the next scene, the left side to go back (like stories)
if (coarse) {
  $('#gl').addEventListener('click', (e) => {
    if (g < INTRO * 0.5) return;
    const fx = e.clientX / innerWidth;
    if (fx > 0.66) jumpTo(current + 1);
    else if (fx < 0.34) jumpTo(current - 1);
  });
}

// ---------------------------------------------------------------- pointer and gyro parallax
if (!coarse) {
  addEventListener('pointermove', (e) => { ptr.tx = (e.clientX / innerWidth) * 2 - 1; ptr.ty = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  document.addEventListener('pointerleave', () => { ptr.tx = 0; ptr.ty = 0; });
} else {
  let base: { b: number; g: number } | null = null;
  const onOri = (e: DeviceOrientationEvent) => {
    if (e.beta == null || e.gamma == null) return;
    if (!base) base = { b: e.beta, g: e.gamma };
    base.b += (e.beta - base.b) * 0.01; base.g += (e.gamma - base.g) * 0.01; // slowly re-centre
    ptr.tx = clamp((e.gamma - base.g) / 18, -1, 1);
    ptr.ty = clamp((e.beta - base.b) / 18, -1, 1);
  };
  const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission === 'function') {
    addEventListener('touchend', () => { DOE.requestPermission!().then((r) => { if (r === 'granted') addEventListener('deviceorientation', onOri); }).catch(() => {}); }, { once: true });
  } else addEventListener('deviceorientation', onOri);
}

// ---------------------------------------------------------------- resize / device switch
let dpr = 1;
let lastW = 0, lastH = 0, dprCap = 2.75, slow = 0;
function resize() {
  // phone address bars change the height while scrolling: only re-fit the picture then, never move the scroll
  const barOnly = coarse && innerWidth === lastW && Math.abs(innerHeight - lastH) < 180 && lastH > 0;
  lastW = innerWidth; lastH = innerHeight;
  const nt: Tag = innerWidth / innerHeight < 0.95 ? 'ph' : 'pc';
  if (nt !== tag) { tag = nt; document.documentElement.dataset.tag = tag; hotScene = -1; }
  dpr = Math.min(devicePixelRatio || 1, coarse ? dprCap : 1.75);
  let bar = 0;
  if (tag === 'pc') { const b = (innerHeight - (innerWidth * 9) / 16) / 2; if (b > 0 && b / innerHeight <= 0.12) bar = Math.floor(b); }
  pic.x = 0; pic.y = bar; pic.w = innerWidth; pic.h = innerHeight - 2 * bar;
  document.documentElement.style.setProperty('--bar', bar + 'px');
  film?.resize(Math.round(pic.w * dpr), Math.round(pic.h * dpr));
  if (barOnly) return;
  const keep = g / total;
  layoutSpacer();
  scrollTo({ top: keep * maxScroll(), behavior: 'auto' });
  readScroll(); g = gTarget;
}
addEventListener('resize', () => { clearTimeout((resize as unknown as { t?: number }).t); (resize as unknown as { t?: number }).t = window.setTimeout(resize, 120); });

// ---------------------------------------------------------------- frame
function layer(i: number, p: number, now: number): Layer | null {
  const a = asset(i);
  if (!a.ready || !a.color || !a.depth) return null;
  if (a.video) {
    if (a.video.paused && a.video.readyState >= 2) a.video.play().catch(() => {});
    if (a.video.readyState >= 2 && !a.video.paused) film!.update(a.color, a.video);
  }
  const fx = SCENES[i].fx || [];
  return {
    color: a.color, depth: a.depth, w: a.w, h: a.h, scale: coverScale(a), view: viewFor(i, p, a, now),
    rb: SCENES[i].rainBox ? SCENES[i].rainBox![tag] : [0, 0, 0, 0],
    fx: [fx.includes('stars') ? 1 : 0, fx.includes('rain') ? 1 : 0, fx.includes('dust') ? 1 : 0, fx.includes('holo') ? 1 : 0],
  };
}

let lastEvict = 0;
function evict(keep: number) {
  for (const k of Object.keys(assets)) {
    const a = assets[k];
    const i = SCENES.findIndex((sc) => k.startsWith(sc.id + '_'));
    const t = k.endsWith('_pc') ? 'pc' : 'ph';
    if ((t === tag && i >= keep - 1 && i <= keep + 2) || !a.ready) continue;
    if (film) { if (a.color) film.free(a.color); if (a.depth) film.free(a.depth); }
    a.video?.pause();
    delete assets[k];
    if (hotScene === i) hotScene = -1;
  }
}
let last = performance.now();
let lastA: Layer | null = null;
let started = false;
function frame(now: number) {
  requestAnimationFrame(frame);
  const raw = now - last;
  const dt = Math.min(0.05, raw / 1000); last = now;
  if (coarse && dprCap > 2 && started) { slow = raw > 22 && raw < 200 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45) { dprCap = 2; resize(); } }
  ptr.x += (ptr.tx - ptr.x) * (1 - Math.exp(-dt * 3));
  ptr.y += (ptr.ty - ptr.y) * (1 - Math.exp(-dt * 3));
  g += (gTarget - g) * (1 - Math.exp(-dt * (coarse ? 9 : 6.5)));
  if (Math.abs(gTarget - g) < 1e-4) g = gTarget;

  const seg = segAt(g);
  const x = clamp((g - seg.start) / seg.len, 0, 1);
  let iA = seg.i, pA = 0, iB = -1, pB = 0, mix = 0, bright = 1;
  if (seg.kind === 'intro') { pA = 0; bright = 0.16 + 0.84 * smooth((x - 0.15) / 0.85); }
  else if (seg.kind === 'hold') pA = x;
  else if (seg.kind === 'cut') { iB = seg.i + 1; const lit = SCENES[iB].cut === 'light'; pA = lit ? 1 : 1 + x * 0.25; pB = lit ? 0 : -0.25 * (1 - x); mix = x; }
  else { pA = 1 + x * 0.2; }
  current = iB >= 0 && mix > 0.5 ? iB : iA;

  // keep the next two scenes loading, and free scenes far behind or ahead
  asset(iA); if (iA + 1 < SCENES.length) asset(iA + 1); if (iA + 2 < SCENES.length) asset(iA + 2);
  if (now - lastEvict > 1500) { lastEvict = now; evict(iA); }

  const A = layer(iA, pA, now);
  let B: Layer | null = iB >= 0 ? layer(iB, pB, now) : null;
  const cutKind = iB >= 0 ? SCENES[iB].cut || 'depth' : 'depth';
  if (B && A && cutKind === 'light') B.view = A.view; // same camera: the light simply comes on
  if (!started) {
    if (!(film ? A : asset(iA).ready)) { if (asset(0).failed) loader.querySelector('span')!.textContent = 'The film is still rendering. Try the quick view.'; return; }
    started = true; loader.classList.add('gone'); document.documentElement.classList.add('ready');
  }
  if (film && (A || lastA)) {
    const useA = A || lastA!;
    if (iB >= 0 && !B) B = null;
    film.draw(useA, B, mix, cutKind === 'depth' ? 0 : cutKind === 'light' ? 1 : 2, SCENES[iB >= 0 ? iB : iA].light || [0.5, 0.4],
      { over: OVER, time: reduce ? 0 : now / 1000, bright, aspect: pic.w / pic.h });
    if (A) lastA = A;
  } else if (!film) {
    const src = BASE + `${SCENES[current].id}_${tag}.jpg` + VER;
    if (still.getAttribute('src') !== src) still.src = src;
  }

  // ------------- overlays
  titleEl.style.opacity = String(1 - smooth(g / (INTRO * 0.7)));
  titleEl.style.pointerEvents = g < INTRO * 0.5 ? 'auto' : 'none';
  document.documentElement.classList.toggle('intro', g < INTRO * 0.6);
  setChapter(current);
  setScene(current, (SCENES[current].fx || []).includes('rain'));
  document.documentElement.classList.toggle('chap', seg.kind === 'hold' ? x < 0.42 : seg.kind === 'cut' ? x > 0.55 : false);

  // subtitles follow the beats of the scene being held; they clear during cuts
  if (seg.kind === 'hold') {
    const beats = SCENES[iA].beats;
    let b = beats[0];
    for (const k of beats) if (x >= k.at) b = k;
    setSub(b.text);
  } else if (seg.kind === 'outro') setSub('');
  else setSub('');

  // progress bar (phone) and rail (pc)
  barFills.forEach((el, k) => {
    let f = 0;
    if (k < current) f = 1;
    else if (k === current) { const h = holdOf(k); f = clamp((g - h.start) / (h.len + (k < SCENES.length - 1 ? CUT : OUTRO)), 0, 1); }
    el.style.transform = `scaleX(${f})`;
  });

  // hotspots
  const showHots = seg.kind === 'hold' || seg.kind === 'outro';
  if (showHots && A) {
    const a = asset(iA);
    if (hotScene !== iA) buildHots(iA, a);
    const vis = seg.kind === 'outro' ? 1 : smooth(x / 0.12) * (1 - smooth((x - 0.96) / 0.04));
    hotsEl.style.opacity = String(vis);
    hotsEl.style.visibility = vis > 0.02 ? 'visible' : 'hidden';
    const pos = hotEls.map(({ h }) => project(h, a, A.view));
    const rowGap = (() => {
      const e = hotEls.findIndex((q) => q.h.id === 'email'), l = hotEls.findIndex((q) => q.h.id === 'linkedin');
      return e >= 0 && l >= 0 ? Math.abs(pos[l][1] - pos[e][1]) : 0;
    })();
    hotEls.forEach(({ h, el }, k) => {
      const [px, py] = pos[k];
      if (ROWS.includes(h.id) && rowGap > 0) {
        const hgt = rowGap * 0.86, wid = rowGap * 6.0;
        el.style.width = `${wid}px`; el.style.height = `${hgt}px`;
        el.style.transform = `translate3d(${px - wid / 2}px, ${py - hgt / 2}px, 0)`;
        el.style.pointerEvents = hgt > 14 ? 'auto' : 'none';
      } else el.style.transform = `translate3d(${px}px, ${py}px, 0)`;
      const inPic = ROWS.includes(h.id) ? py > pic.y + 8 && py < pic.y + pic.h - 8 : py > pic.y + 130 && py < pic.y + pic.h - innerHeight * 0.24 && px > 24 && px < innerWidth - 24;
      el.style.visibility = inPic ? '' : 'hidden';
      el.classList.toggle('left', px > innerWidth * 0.6);
    });
  } else {
    hotsEl.style.opacity = '0'; hotsEl.style.visibility = 'hidden';
  }

  // end card: the contact lives on the lobby screen; the card mirrors it for easy tapping
  const lastHold = holdOf(SCENES.length - 1);
  const endOn = g > lastHold.start + lastHold.len * 0.8;
  document.documentElement.classList.toggle('end', endOn);
}

const glCanvas = $<HTMLCanvasElement>('#gl');
glCanvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); for (const k of Object.keys(assets)) delete assets[k]; lastA = null; hotScene = -1; });
glCanvas.addEventListener('webglcontextrestored', () => { try { film = new Film(glCanvas); resize(); } catch { /* stays on the last frame */ } });

// ---------------------------------------------------------------- boot
(async () => {
  try { meta = await (await fetch(BASE + 'hotspots.json' + VER)).json(); } catch { meta = {}; }
  try { clips = await (await fetch(BASE + 'clips.json' + VER)).json(); } catch { clips = {}; }
  resize();
  readScroll(); g = gTarget;
  requestAnimationFrame(frame);
  // warm the cache for the whole film once the first scenes are in
  await asset(0).loading;
  for (let i = 1; i < SCENES.length; i++) {
    for (const e of ['.jpg', '_d.png']) { try { await fetch(BASE + `${SCENES[i].id}_${tag}${e}${VER}`); } catch { /* offline */ } }
  }
})();
document.addEventListener('visibilitychange', () => { last = performance.now(); });
(window as unknown as { __j: unknown }).__j = { total, segs, go: (g: number) => { scrollTo({ top: (g / total) * maxScroll(), behavior: 'auto' }); } };
