import './style.css';
import './muse.css';
import './cosmic.css';
import { PROFILE, CHAPTERS_TEXT, TIMELINE, SKILL_GROUPS, PROJECTS, EXPERIENCE } from './content';
import { Space, CHAPTERS } from './space';
import { initHaptics, haptic } from './haptics';
import { toggleSound, whoosh } from './sound';
import { startTrail } from './trail';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s)) as T[];
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const words = (s: string, start = 0) =>
  esc(s).split(' ').map((w, i) => `<span class="w" style="--i:${i + start}">${w}</span>`).join(' ');

const arrow = '<svg viewBox="0 0 24 8" aria-hidden="true"><path d="M0 4h22M18 1l4 3-4 3" fill="none" stroke="currentColor" stroke-width="1"/></svg>';
const ext = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 8 8 2M3.5 2H8v4.5" fill="none" stroke="currentColor" stroke-width="1"/></svg>';

const head = (i: number) => {
  const c = CHAPTERS_TEXT[i];
  const label = i === 0 || i === CHAPTERS - 1 ? c.numeral : `Chapter ${c.numeral}`;
  return `
    <p class="kicker r" style="--d:0"><span>${label}</span><i></i><span class="world">${c.world}</span></p>
    <h2 class="title">${c.title}</h2>
    <p class="line">${words(c.line)}</p>`;
};

const panels: string[] = [];

panels.push(`
  <section class="panel p-hero" data-i="0" aria-label="Prologue">
    <div class="inner">
      <div class="hero-top">
        <p class="kicker r" style="--d:0"><span>${PROFILE.location}</span><i></i><span class="world">SRM · Class of 2027</span></p>
        <h1 class="film"><span class="r" style="--d:1">${PROFILE.first}</span> <span class="r" style="--d:2">${PROFILE.last}</span></h1>
        <p class="hero-role r" style="--d:2">AI Engineer · AI Full-Stack Developer</p>
        <p class="status top r" style="--d:3"><i></i>${PROFILE.status}</p>
        <p class="tagline r" style="--d:3">Every journey starts with a crack in the dark. Step through, and I&rsquo;ll show you mine.</p>
      </div>
      <div class="rift-gap" aria-hidden="true"></div>
      <div class="hero-bot">
        <p class="skills r" style="--d:5"><span>RAG &amp; LLM apps</span><i></i><span>Python · Django REST</span><i></i><span>React · Node.js</span><i></i><span>Cloud · DevOps</span></p>
        <div class="pills r" style="--d:6">
          <a class="featured" href="https://sr-stores-150a5.web.app" target="_blank" rel="noopener"><em>Live</em>SR Stores<span class="long"> · grocery platform, built solo, 1,000+ tests</span><span class="short"> · live, 1,000+ tests</span> ${ext}</a>
          <a class="featured second" href="https://github.com/Manish18n12/rag-resume-job-matcher" target="_blank" rel="noopener"><em>AI</em>Resume Matcher<span class="long"> · hybrid BM25 + embeddings RAG</span><span class="short"> · RAG ranking</span> ${ext}</a>
        </div>
        <div class="actions r" style="--d:7">
          <button class="cta" data-go="1" type="button">Begin the journey ${arrow}</button>
          <a class="cta ghost resume" href="${PROFILE.resume}" download="Manish_Dharshan_Resume.pdf">Résumé</a>
        </div>
        <p class="hint r" style="--d:10">Drag the rift to pull it open</p>
      </div>
    </div>
  </section>`);

panels.push(`
  <section class="panel" data-i="1" aria-label="${CHAPTERS_TEXT[1].title}">
    <div class="inner">
      <img class="avatar r" style="--d:0" src="/avatar.webp" width="96" height="96" alt="Portrait of N Manish Dharshan" />
      ${head(1)}
      <ol class="timeline">
        ${TIMELINE.filter((t) => !/^(2023|Sep 2025)/.test(t.when)).map((t, k) => `<li class="r" style="--d:${6 + k * 0.7}"><span class="when">${t.when}</span><span class="what">${esc(t.what)}<small>${esc(t.where)}</small></span></li>`).join('')}
      </ol>
    </div>
  </section>`);

panels.push(`
  <section class="panel" data-i="2" aria-label="${CHAPTERS_TEXT[2].title}">
    <div class="inner">
      ${head(2)}
      <div class="tabs r" style="--d:6" role="tablist">
        ${SKILL_GROUPS.map((g, i) => `<button class="tab${i === 0 ? ' on' : ''}" role="tab" aria-selected="${i === 0}" data-tab="${i}" type="button">${g.name}</button>`).join('')}
      </div>
      <p class="stars r" style="--d:7" aria-live="polite"></p>
    </div>
  </section>`);

panels.push(`
  <section class="panel" data-i="3" aria-label="${CHAPTERS_TEXT[3].title}">
    <div class="inner">
      ${head(3)}
      <div class="rail-wrap r" style="--d:6">
        <div class="rail" data-rail="exp">
          ${EXPERIENCE.map((e, k) => `
          <article class="dossier">
            <p class="tag">${esc(e.when)}</p>
            <h3>${esc(e.org)}</h3>
            <p class="sub">${esc(e.role)}</p>
            <ul>${e.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
          </article>`).join('')}
        </div>
        <div class="rail-nav"><button class="rn prev" type="button">Previous</button><span class="dots"></span><button class="rn next" type="button">Next</button></div>
      </div>
    </div>
  </section>`);

panels.push(`
  <section class="panel" data-i="4" aria-label="${CHAPTERS_TEXT[4].title}">
    <div class="inner wide">
      ${head(4)}
      <div class="rail-wrap r" style="--d:6">
        <div class="rail" data-rail="planets">
          ${PROJECTS.map((p, k) => `
          <article class="dossier">
            <p class="tag">Planet ${String(k + 1).padStart(2, '0')}<span class="wn"> <i></i> ${esc(p.world)}</span></p>
            <h3>${esc(p.title)}</h3>
            <p class="desc">${esc(p.line)}</p>
            <p class="stack">${p.stack.map(esc).join('<i></i>')}</p>
            <a class="link" href="${p.link}" target="_blank" rel="noopener">${(p as { label?: string }).label ?? 'View on GitHub'} ${ext}</a>
          </article>`).join('')}
        </div>
        <div class="rail-nav"><button class="rn prev" type="button">Previous</button><span class="dots"></span><button class="rn next" type="button">Next</button></div>
      </div>
    </div>
  </section>`);

panels.push(`
  <section class="panel p-end" data-i="5" aria-label="Contact">
    <div class="inner">
      <img class="avatar r" style="--d:0" src="/avatar.webp" width="84" height="84" alt="" />
      ${head(5)}
      <p class="status r" style="--d:6"><i></i>${PROFILE.status} <span class="dim">· AI engineering and full-stack roles</span></p>
      ${PROFILE.email ? `<a class="mail r" style="--d:7" href="mailto:${PROFILE.email}">${PROFILE.email}</a>` : ''}
      <div class="actions r" style="--d:8">
        <a class="cta" href="${PROFILE.calendly}" target="_blank" rel="noopener">Book a 30-minute call ${arrow}</a>
        <a class="cta ghost resume" href="${PROFILE.resume}" download="Manish_Dharshan_Resume.pdf">Résumé</a>
      </div>
      <p class="socials r" style="--d:9">
        <a href="${PROFILE.linkedin}" target="_blank" rel="noopener">LinkedIn ${ext}</a>
        <a href="${PROFILE.github}" target="_blank" rel="noopener">GitHub ${ext}</a>
      </p>
    </div>
    <p class="endcredits r" style="--d:11"><span class="by">Written, directed and built by ${PROFILE.name} · Chennai, 2026<br /></span><small>Planet maps: Solar System Scope (CC BY 4.0)</small></p>
  </section>`);

$('#stage').innerHTML = panels.join('');
$('#scroller').innerHTML = Array.from({ length: CHAPTERS }, (_, i) => `<div class="snap" id="c${i}"></div>`).join('');
$('#rail').innerHTML = CHAPTERS_TEXT.map((c, i) => `<button type="button" data-go="${i}" aria-label="${c.short}"><em>${c.short}</em><span></span></button>`).join('');

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const cores = navigator.hardwareConcurrency || 4;
const mobile = coarse || window.innerWidth < 760;
const weak = mobile && cores <= 4;

let space: Space | null = null;
try {
  space = new Space($('#gl') as HTMLCanvasElement, {
    mobile,
    maxDpr: mobile ? (weak ? 0.85 : 1.0) : 1.25,
    scale: mobile ? (weak ? 0.38 : 0.5) : 1,
  }, reduced);
} catch (err) {
  console.warn('WebGL unavailable', err);
  document.body.classList.add('no-gl');
}

initHaptics();
const snd = $('.snd');
snd?.addEventListener('click', () => {
  const on = toggleSound();
  const lg = snd.querySelector('.lg');
  if (lg) lg.textContent = on ? 'Sound on' : 'Sound off';
  snd.setAttribute('aria-pressed', String(on));
});
if (!coarse && !reduced) startTrail($('#trail') as HTMLCanvasElement);
if (space) space.onTear = () => haptic('soft');

let sectionH = $('#c0').getBoundingClientRect().height || window.innerHeight;
let target = 0;
let progress = 0;
let active = -1;
let interacted = false;

const measure = () => {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  if (max > 0) sectionH = max / (CHAPTERS - 1);
};
const readScroll = () => {
  measure();
  target = Math.min(Math.max(window.scrollY / sectionH, 0), CHAPTERS - 1);
};
let settleTimer = 0;
let pointerDown = false;
let entry: { t0: number; dur: number } | null = null;
document.addEventListener('pointerdown', () => { pointerDown = true; }, { passive: true });
window.addEventListener('pointerup', () => { pointerDown = false; });
window.addEventListener('pointercancel', () => { pointerDown = false; });
window.addEventListener('touchend', () => { pointerDown = false; }, { passive: true });
const settle = () => {
  if (pointerDown || entry) return;
  const n = Math.round(target);
  if (Math.abs(target - n) > 0.01) goTo(n);
};
const hasScrollEnd = 'onscrollend' in window;
const startEntry = () => {
  if (entry || reduced || !started) return false;
  entry = { t0: performance.now(), dur: coarse ? 2800 : 3200 };
  whoosh();
  return true;
};
window.addEventListener('scroll', () => {
  readScroll();
  if (!entry && progress < 0.02 && target > 0.02 && target < 0.98) startEntry();
  clearTimeout(settleTimer);
  if (!hasScrollEnd) settleTimer = window.setTimeout(settle, coarse ? 450 : 260);
}, { passive: true });
if (hasScrollEnd) window.addEventListener('scrollend', () => { clearTimeout(settleTimer); settleTimer = window.setTimeout(settle, 60); });
readScroll();
progress = target;

const goTo = (i: number) => window.scrollTo({ top: i * sectionH, behavior: reduced ? 'auto' : 'smooth' });

document.addEventListener('click', (e) => {
  const go = (e.target as HTMLElement).closest('[data-go]') as HTMLElement | null;
  if (go) {
    e.preventDefault();
    const n = Number(go.dataset.go);
    if (n === 1 && progress < 0.05 && startEntry()) return;
    goTo(n);
  }
});

window.addEventListener('keydown', (e) => {
  const cur = Math.round(target);
  if (['ArrowDown', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey)) { e.preventDefault(); goTo(Math.min(cur + 1, CHAPTERS - 1)); }
  if (['ArrowUp', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey)) { e.preventDefault(); goTo(Math.max(cur - 1, 0)); }
});

document.addEventListener('pointerdown', (e) => {
  interacted = true;
  const el = (e.target as HTMLElement).closest('a,button') as HTMLElement | null;
  if (!el || el.classList.contains('resume')) return;
  space?.ripple(e.clientX, e.clientY, 0.9);
  haptic('tap');
}, { passive: true });

$$('.resume').forEach((a) => {
  a.addEventListener('click', () => {
    const r = a.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    space?.ripple(x, y, 2.0);
    setTimeout(() => space?.ripple(x, y, 1.1), 160);
    space?.pulse(1);
    haptic('big');
    toast('Résumé on its way');
  });
});

let drag: { x: number; y: number; lx: number; ly: number; t: number; id: number; mode: '' | 'orbit' | 'pull' } | null = null;
const tearable = (el: Element | null) => !el?.closest('a,button,.rail,.tabs,.stars,input,#rail,.hud,.featured');
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.button !== 0 || !tearable(e.target as Element)) return;
  drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), id: e.pointerId, mode: '' };
  document.body.classList.add('dragging');
  e.preventDefault();
});
window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dist = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
  if (!drag.mode && dist > 14) {
    drag.mode = progress < 0.3 ? 'pull' : 'orbit';
    document.body.classList.add(drag.mode === 'pull' ? 'pulling' : 'orbiting');
  }
  if (drag.mode === 'pull') space?.setPull(Math.hypot(e.clientX - drag.x, (e.clientY - drag.y) * 1.6) / (window.innerHeight * 0.45));
  if (drag.mode === 'orbit') space?.orbitBy(e.clientX - drag.lx, e.clientY - drag.ly);
  drag.lx = e.clientX;
  drag.ly = e.clientY;
}, { passive: true });
const endDrag = () => {
  if (!drag) return;
  drag = null;
  document.body.classList.remove('dragging', 'pulling', 'orbiting');
  space?.setPull(0);
  space?.releaseOrbit();
};
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);
window.addEventListener('blur', endDrag);

let toastTimer = 0;
function toast(msg: string) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), 2200);
}

const stars = $('.stars');
const showGroup = (i: number) => {
  stars.innerHTML = SKILL_GROUPS[i].items.map((s, k) => `<span style="--k:${k}">${esc(s)}</span>`).join('');
  space?.setSkillGroup(i);
};
showGroup(0);
$$('.tab').forEach((b) => b.addEventListener('click', () => {
  $$('.tab').forEach((t) => { t.classList.toggle('on', t === b); t.setAttribute('aria-selected', String(t === b)); });
  showGroup(Number(b.dataset.tab));
}));

$$('[data-rail]').forEach((rail) => {
  const wrap = rail.parentElement!;
  const cards = $$('.dossier', rail);
  const dots = $('.dots', wrap);
  dots.innerHTML = cards.map(() => '<i></i>').join('');
  const dotEls = $$('i', dots);
  let current = -1;
  const sync = () => {
    const x = rail.scrollLeft;
    let best = 0, bd = Infinity;
    cards.forEach((c, i) => { const d = Math.abs(c.offsetLeft - rail.offsetLeft - x); if (d < bd) { bd = d; best = i; } });
    if (best === current) return;
    if (current !== -1) haptic('soft');
    current = best;
    dotEls.forEach((d, i) => d.classList.toggle('on', i === best));
    if (rail.dataset.rail === 'planets') space?.setPlanet(best);
    if (rail.dataset.rail === 'exp') space?.setGate(best);
  };
  let raf = 0;
  rail.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(sync); }, { passive: true });
  sync();
  const step = (dir: number) => {
    const i = Math.min(Math.max(current + dir, 0), cards.length - 1);
    rail.scrollTo({ left: cards[i].offsetLeft - rail.offsetLeft, behavior: 'smooth' });
  };
  $('.prev', wrap).addEventListener('click', () => step(-1));
  $('.next', wrap).addEventListener('click', () => step(1));
});

if (!coarse) {
  window.addEventListener('pointermove', (e) => {
    space?.setMouse((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  }, { passive: true });
}

let lastW = window.innerWidth;
window.addEventListener('resize', () => {
  const h = $('#c0').getBoundingClientRect().height;
  if (h > 0) sectionH = h;
  readScroll();
  space?.resize(window.innerWidth !== lastW);
  lastW = window.innerWidth;
});

const panelEls = $$<HTMLElement>('.panel');
const in3d = !!space;
if (space) { space.attachPanels($('#stage'), panelEls); document.body.classList.add('in3d'); }
const railBtns = $$<HTMLElement>('#rail button');
const counter = $('#counter');
const counterName = $('#counter-name');
const bar = $('#bar');
const lbTop = $('#lb-top');
const lbBot = $('#lb-bot');
const sstep = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const ROMAN = ['P', 'I', 'II', 'III', 'IV', 'E'];

let intro = reduced ? 0 : 1;
let started = false;
let last = performance.now();
let prev = progress;
let movingNow = false;
let vel = 0;
let lastBar = '';
let pv = 0;
let lastLb = '';

function frame(now: number) {
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;
  if (started && intro > 0) intro = Math.max(0, intro - dt / 1.8);

  if (entry) {
    const u = Math.min((now - entry.t0) / entry.dur, 1);
    progress = u;
    pv = 0;
    if (u >= 1) {
      entry = null;
      window.scrollTo({ top: sectionH, behavior: 'instant' as ScrollBehavior });
      readScroll();
      target = 1;
    }
  } else {
    const inHole = progress > 6.01 && progress < 6.99;
    const w = inHole ? 2.6 : coarse ? 4 : 5;
    const acc = w * w * (target - progress) - 2 * w * pv;
    pv += acc * dt;
    progress += pv * dt;
    if (Math.abs(target - progress) < 0.0004 && Math.abs(pv) < 0.002) { progress = target; pv = 0; }
  }
  if (space) space.entering = !!entry;
  const v = (progress - prev) / Math.max(dt, 1e-3);
  prev = progress;
  vel += (v - vel) * (1 - Math.exp(-10 * dt));
  {
    const mv = !!entry || Math.abs(target - progress) > 0.015 || Math.abs(pv) > 0.02;
    if (mv !== movingNow) { movingNow = mv; document.body.classList.toggle('moving', mv); }
  }

  for (let i = 0; i < panelEls.length; i++) {
    const el = panelEls[i];
    const d = progress - i;
    const ad = Math.abs(d);
    if (ad > 0.9 || (i === 0 && intro > 0.85)) {
      if (el.dataset.vis !== '0') { el.dataset.vis = '0'; el.style.visibility = 'hidden'; el.classList.remove('on'); }
      continue;
    }
    if (el.dataset.vis !== '1') { el.dataset.vis = '1'; el.style.visibility = 'visible'; }
    let ov = 1 - sstep(in3d ? 0.12 : 0.06, in3d ? 0.55 : 0.4, ad);
    if (i === 0) ov = (1 - sstep(0.04, 0.22, ad)) * (1 - sstep(0.2, 0.85, intro));
    if (i === 1 && d < 0) ov = sstep(0.8, 0.96, progress);
    const o = ov.toFixed(3);
    if (el.dataset.o !== o) { el.dataset.o = o; el.style.opacity = o; }
    if (!in3d) {
      const s = d > 0 ? 1 + d * 0.35 : 1 + d * 0.06;
      const tf = `translate3d(0, ${(d > 0 ? -d * 30 : -d * 50).toFixed(1)}px, 0) scale(${s.toFixed(4)})`;
      if (el.dataset.tf !== tf) { el.dataset.tf = tf; el.style.transform = tf; }
    }
    const pe = ad < 0.25 ? 'auto' : 'none';
    if (el.style.pointerEvents !== pe) el.style.pointerEvents = pe;
    const on = ad < 0.15 && (i !== 0 || intro < 0.6);
    if (el.classList.contains('on') !== on) el.classList.toggle('on', on);
  }

  const idx = Math.round(entry ? progress : target);
  if (idx !== active) {
    document.body.classList.toggle('at0', idx === 0);
    document.body.classList.toggle('atEnd', idx === CHAPTERS - 1);
    if (active !== -1 && interacted) haptic('chapter');
    active = idx;
    counter.textContent = ROMAN[idx] === 'P' ? 'Prologue' : ROMAN[idx] === 'E' ? 'Epilogue' : `Chapter ${ROMAN[idx]}`;
    counterName.textContent = CHAPTERS_TEXT[idx].short;
    railBtns.forEach((b, i) => b.classList.toggle('on', i === idx));
  }
  const bt = `scaleX(${(progress / (CHAPTERS - 1)).toFixed(4)})`;
  if (bt !== lastBar) { lastBar = bt; bar.style.transform = bt; }

  space?.update(dt, progress, vel, intro);

  const lb = Math.min(1, Math.max(progress < 1 ? 0 : (space?.warp ?? 0) * 1.4, intro * 1.2));
  const lt = `scaleY(${lb.toFixed(3)})`;
  if (lt !== lastLb) { lastLb = lt; lbTop.style.transform = lt; lbBot.style.transform = lt; }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (new URLSearchParams(location.search).has('fps')) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:50;padding:6px 10px;border-radius:8px;background:rgba(0,0,0,.7);color:#4fdcff;font:12px/1.4 monospace;pointer-events:none';
  document.body.appendChild(box);
  box.style.whiteSpace = 'pre';
  let n = 0, t0 = performance.now(), worst = 0, lastT = t0;
  const low: (number | null)[] = Array(CHAPTERS).fill(null);
  const names = ['Rift', 'Islands', 'Skills', 'Gates', 'Planets', 'Black hole'];
  const tick = (t: number) => {
    worst = Math.max(worst, t - lastT);
    lastT = t;
    n++;
    if (t - t0 >= 1000) {
      const f = Math.round((n * 1000) / (t - t0));
      const c = Math.max(0, Math.min(CHAPTERS - 1, active));
      if (t > 6000 && document.visibilityState === 'visible') low[c] = low[c] === null ? f : Math.min(low[c] as number, f);
      box.textContent = `${f} fps \u00b7 worst ${Math.round(worst)} ms \u00b7 dpr ${space?.dpr.toFixed(2) ?? '-'}\nLowest per chapter:\n` +
        low.map((v, i) => `${names[i] ?? i}: ${v ?? '\u2013'}`).join('\n');
      n = 0; t0 = t; worst = 0;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const begin = () => {
  if (started) return;
  started = true;
  space?.settle();
  document.body.classList.add('ready');
  setTimeout(() => $('#loader')?.remove(), 900);
};
Promise.all([new Promise((r) => setTimeout(r, reduced ? 0 : 1700)), Promise.race([
  Promise.all([
    (document as Document & { fonts?: FontFaceSet }).fonts?.ready ?? Promise.resolve(),
    space?.ready ?? Promise.resolve(),
  ]),
  new Promise((r) => setTimeout(r, 3200)),
])]).then(() => setTimeout(begin, 200));
