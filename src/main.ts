import './style.css';
import { PROFILE, CHAPTERS_TEXT, TIMELINE, SKILL_GROUPS, PROJECTS, EXPERIENCE, AWARDS } from './content';
import { Space, CHAPTERS } from './space';
import { initHaptics, haptic } from './haptics';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s)) as T[];
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const words = (s: string, start = 0) =>
  esc(s).split(' ').map((w, i) => `<span class="w" style="--i:${i + start}">${w}</span>`).join(' ');

const arrow = '<svg viewBox="0 0 24 8" aria-hidden="true"><path d="M0 4h22M18 1l4 3-4 3" fill="none" stroke="currentColor" stroke-width="1"/></svg>';
const ext = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 8 8 2M3.5 2H8v4.5" fill="none" stroke="currentColor" stroke-width="1"/></svg>';

/* ------------------------------------------------------------------ */
/*  Chapters                                                           */
/* ------------------------------------------------------------------ */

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
      <p class="kicker r" style="--d:0"><span>${PROFILE.location}</span><i></i><span class="world">A film in eight chapters</span></p>
      <h1 class="film"><span class="r" style="--d:1">${PROFILE.first}</span><span class="r" style="--d:2">${PROFILE.last}</span></h1>
      <p class="role r" style="--d:3">AI engineer <i></i> Full-stack developer</p>
      <p class="line">${words(CHAPTERS_TEXT[0].line, 4)}</p>
      <div class="actions r" style="--d:9">
        <button class="cta" data-go="1" type="button">Begin the journey ${arrow}</button>
        <a class="cta ghost resume" href="${PROFILE.resume}" download="Manish_Dharshan_Resume.pdf">Résumé</a>
      </div>
      <p class="status r" style="--d:10"><i></i>${PROFILE.status}</p>
    </div>
  </section>`);

panels.push(`
  <section class="panel" data-i="1" aria-label="${CHAPTERS_TEXT[1].title}">
    <div class="inner">
      ${head(1)}
      <ol class="timeline">
        ${TIMELINE.map((t, k) => `<li class="r" style="--d:${6 + k * 0.7}"><span class="when">${t.when}</span><span class="what">${esc(t.what)}<small>${esc(t.where)}</small></span></li>`).join('')}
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
    <div class="inner wide">
      ${head(3)}
      <div class="rail-wrap r" style="--d:6">
        <div class="rail" data-rail="exp">
          ${EXPERIENCE.map((e, k) => `
          <article class="dossier">
            <p class="tag">${k === 0 ? 'The larger star' : 'The companion'} <i></i> ${esc(e.when)}</p>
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
            <p class="tag">Planet ${String(k + 1).padStart(2, '0')} <i></i> ${esc(p.world)}</p>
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
  <section class="panel" data-i="5" aria-label="${CHAPTERS_TEXT[5].title}">
    <div class="inner wide">
      ${head(5)}
      <ol class="credits">
        ${AWARDS.map((a, k) => `<li class="r" style="--d:${6 + k * 0.6}"><span class="t">${esc(a.title)}</span><span class="b">${esc(a.by)}</span></li>`).join('')}
      </ol>
    </div>
  </section>`);

panels.push(`
  <section class="panel p-horizon" data-i="6" aria-label="${CHAPTERS_TEXT[6].title}">
    <div class="inner">
      ${head(6)}
      <p class="cross r" style="--d:8"><span class="drop"></span>Keep scrolling to cross the horizon</p>
    </div>
  </section>`);

panels.push(`
  <section class="panel p-end" data-i="7" aria-label="${CHAPTERS_TEXT[7].title}">
    <div class="inner">
      ${head(7)}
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
    <p class="endcredits r" style="--d:11">Written, directed and built by ${PROFILE.name} · Chennai, 2026</p>
  </section>`);

$('#stage').innerHTML = panels.join('');
$('#scroller').innerHTML = Array.from({ length: CHAPTERS }, (_, i) => `<div class="snap" id="c${i}"></div>`).join('');
$('#rail').innerHTML = CHAPTERS_TEXT.map((c, i) => `<button type="button" data-go="${i}" aria-label="${c.short}"><em>${c.short}</em><span></span></button>`).join('');

/* ------------------------------------------------------------------ */
/*  Engine                                                             */
/* ------------------------------------------------------------------ */

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const cores = navigator.hardwareConcurrency || 4;
const mobile = coarse || window.innerWidth < 760;
const weak = mobile && cores <= 4;

let space: Space | null = null;
try {
  space = new Space($('#gl') as HTMLCanvasElement, {
    mobile,
    maxDpr: mobile ? (weak ? 1.25 : 1.5) : 1.5,
    scale: mobile ? (weak ? 0.38 : 0.5) : 1,
  }, reduced);
} catch (err) {
  console.warn('WebGL unavailable', err);
  document.body.classList.add('no-gl');
}

initHaptics();
if (space) space.onTear = () => haptic('soft');

/* ------------------------------------------------------------------ */
/*  Scroll → story position                                            */
/* ------------------------------------------------------------------ */

let sectionH = $('#c0').getBoundingClientRect().height || window.innerHeight;
let target = 0;
let progress = 0;
let active = -1;
let interacted = false;

const readScroll = () => { target = Math.min(Math.max(window.scrollY / sectionH, 0), CHAPTERS - 1); };
window.addEventListener('scroll', readScroll, { passive: true });
readScroll();
progress = target;

const goTo = (i: number) => window.scrollTo({ top: i * sectionH, behavior: reduced ? 'auto' : 'smooth' });

document.addEventListener('click', (e) => {
  const go = (e.target as HTMLElement).closest('[data-go]') as HTMLElement | null;
  if (go) { e.preventDefault(); goTo(Number(go.dataset.go)); }
});

window.addEventListener('keydown', (e) => {
  const cur = Math.round(target);
  if (['ArrowDown', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey)) { e.preventDefault(); goTo(Math.min(cur + 1, CHAPTERS - 1)); }
  if (['ArrowUp', 'PageUp'].includes(e.key) || (e.key === ' ' && e.shiftKey)) { e.preventDefault(); goTo(Math.max(cur - 1, 0)); }
});

/* ------------------------------------------------------------------ */
/*  Buttons: ripples + haptics (only buttons and links ripple)         */
/* ------------------------------------------------------------------ */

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

let toastTimer = 0;
function toast(msg: string) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('show'), 2200);
}

/* ------------------------------------------------------------------ */
/*  Constellations                                                     */
/* ------------------------------------------------------------------ */

const stars = $('.stars');
const showGroup = (i: number) => {
  stars.innerHTML = SKILL_GROUPS[i].items.map((s, k) => `<span style="--k:${k}">${esc(s)}</span>`).join('');
  space?.setConstellation(i, SKILL_GROUPS[i].items.length);
};
showGroup(0);
$$('.tab').forEach((b) => b.addEventListener('click', () => {
  $$('.tab').forEach((t) => { t.classList.toggle('on', t === b); t.setAttribute('aria-selected', String(t === b)); });
  showGroup(Number(b.dataset.tab));
}));

/* ------------------------------------------------------------------ */
/*  Rails                                                              */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/*  Pointer parallax (desktop)                                         */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/*  Frame loop                                                         */
/* ------------------------------------------------------------------ */

const panelEls = $$<HTMLElement>('.panel');
const railBtns = $$<HTMLElement>('#rail button');
const counter = $('#counter');
const counterName = $('#counter-name');
const bar = $('#bar');
const lbTop = $('#lb-top');
const lbBot = $('#lb-bot');
const sstep = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const ROMAN = ['P', 'I', 'II', 'III', 'IV', 'V', 'VI', 'E'];

let intro = reduced ? 0 : 1;
let started = false;
let last = performance.now();
let prev = progress;
let vel = 0;

function frame(now: number) {
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;
  if (started && intro > 0) intro = Math.max(0, intro - dt / 3.2);

  // the camera operator: slower through the wormhole so the crossing plays out
  const inHole = progress > 6.01 && progress < 6.99;
  const k = inHole ? 1.25 : 4.4;
  progress += (target - progress) * (1 - Math.exp(-k * dt));
  if (Math.abs(target - progress) < 0.0004) progress = target;
  const v = (progress - prev) / Math.max(dt, 1e-3);
  prev = progress;
  vel += (v - vel) * (1 - Math.exp(-10 * dt));

  for (let i = 0; i < panelEls.length; i++) {
    const el = panelEls[i];
    const d = progress - i;
    const ad = Math.abs(d);
    if (ad > 0.9 || (i === 0 && intro > 0.45)) {
      if (el.dataset.vis !== '0') { el.dataset.vis = '0'; el.style.visibility = 'hidden'; el.classList.remove('on'); }
      continue;
    }
    if (el.dataset.vis !== '1') { el.dataset.vis = '1'; el.style.visibility = 'visible'; }
    const o = 1 - sstep(0.06, 0.4, ad);
    const s = d > 0 ? 1 + d * 0.35 : 1 + d * 0.06;
    el.style.opacity = o.toFixed(3);
    el.style.transform = `translate3d(0, ${(d > 0 ? -d * 30 : -d * 50).toFixed(1)}px, 0) scale(${s.toFixed(4)})`;
    el.style.pointerEvents = ad < 0.25 ? 'auto' : 'none';
    el.classList.toggle('on', ad < 0.3);
  }

  const idx = Math.round(target);
  if (idx !== active) {
    if (active !== -1 && interacted) haptic('chapter');
    active = idx;
    counter.textContent = ROMAN[idx] === 'P' ? 'Prologue' : ROMAN[idx] === 'E' ? 'Epilogue' : `Chapter ${ROMAN[idx]}`;
    counterName.textContent = CHAPTERS_TEXT[idx].short;
    railBtns.forEach((b, i) => b.classList.toggle('on', i === idx));
  }
  bar.style.transform = `scaleX(${(progress / (CHAPTERS - 1)).toFixed(4)})`;

  space?.update(dt, progress, vel, intro);

  // cinema bars close in while travelling
  const lb = Math.min(1, Math.max((space?.warp ?? 0) * 1.4, space?.tunnel ?? 0, intro * 1.2));
  lbTop.style.transform = `scaleY(${lb.toFixed(3)})`;
  lbBot.style.transform = `scaleY(${lb.toFixed(3)})`;

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ------------------------------------------------------------------ */
/*  Opening                                                            */
/* ------------------------------------------------------------------ */

const begin = () => {
  if (started) return;
  started = true;
  document.body.classList.add('ready');
  setTimeout(() => $('#loader')?.remove(), 2600);
};
Promise.race([
  (document as Document & { fonts?: FontFaceSet }).fonts?.ready ?? Promise.resolve(),
  new Promise((r) => setTimeout(r, 1200)),
]).then(() => setTimeout(begin, 250));
