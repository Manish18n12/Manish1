import { Layout } from './shared';

// The only HTML over the film: a slim top bar, a chapter rail (laptop) or chapter bar (phone).
// Everything the film says is in the world itself.

interface Ch { id: string; numeral: string; name: string }

export class Hud {
  onSound: () => boolean | void = () => {};
  onBegin: () => void = () => {};
  private rail: HTMLElement;
  private flashT = 0;
  private items: HTMLElement[] = [];
  private bar: HTMLElement | null = null;
  private fill: HTMLElement[] = [];
  private active = -1;
  constructor(private layout: Layout, private chapters: Ch[], jump: (i: number) => void) {
    this.rail = document.getElementById('rail')!;
    this.rail.innerHTML = chapters.map((c, i) => `<button type="button" data-i="${i}" aria-label="${c.numeral}: ${c.name}"><i></i><span><em>${c.numeral}</em>${c.name}</span></button>`).join('');
    this.items = Array.from(this.rail.querySelectorAll('button'));
    this.items.forEach((b) => b.addEventListener('click', () => jump(+b.dataset.i!)));
    if (layout === 'ph') {
      this.bar = document.getElementById('chbar');
      if (this.bar) {
        this.bar.innerHTML = chapters.map((_, i) => `<i data-i="${i}"><b></b></i>`).join('');
        this.fill = Array.from(this.bar.querySelectorAll('b'));
        this.bar.addEventListener('click', (e) => {
          const r = this.bar!.getBoundingClientRect();
          jump(Math.min(chapters.length - 1, Math.floor(((e.clientX - r.left) / r.width) * chapters.length)));
        });
      }
    }
    const snd = document.getElementById('snd');
    snd?.addEventListener('click', () => {
      const on = this.onSound();
      if (typeof on === 'boolean') { snd.setAttribute('aria-pressed', String(on)); snd.classList.toggle('on', on); }
    });
    document.getElementById('begin')?.addEventListener('click', () => this.onBegin());
  }
  ready() { document.body.classList.add('hud-in'); }
  update(progress: number, chapter: number, atStart: boolean) {
    if (chapter !== this.active) {
      this.active = chapter;
      this.items.forEach((b, i) => b.classList.toggle('on', i === chapter));
      // the chapter's name shows for a moment, then gets out of the way of the scene
      this.rail.classList.add('flash');
      clearTimeout(this.flashT);
      this.flashT = window.setTimeout(() => this.rail.classList.remove('flash'), 2400);
    }
    document.body.classList.toggle('at-start', atStart);
    if (this.fill.length) {
      const n = this.chapters.length;
      this.fill.forEach((f, i) => { f.style.transform = `scaleX(${Math.max(0, Math.min(1, progress * n - i))})`; });
    }
  }
}
