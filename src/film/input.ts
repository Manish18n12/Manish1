import * as THREE from 'three';
import { clamp } from './shared';

// Scroll is the film's playhead. The page keeps a tall native scroller (so trackpads, wheels
// and phone momentum all feel native); we read it, smooth it, and settle into beats when the
// viewer stops between them. Pointer and gyro add a little parallax; taps hit in-world links.

export interface Clickable { mesh: THREE.Object3D; label: string; href?: string; action?: () => void; hover?: (on: boolean) => void; download?: string }

export class Input {
  s = 0; // smoothed playhead, in screens
  target = 0; // raw scroll, in screens
  vel = 0;
  unit = 1; // px per screen of scroll
  total = 1;
  ptr = new THREE.Vector2(); // -1..1 parallax input, smoothed
  private ptrT = new THREE.Vector2();
  private touch: boolean;
  private travel: { from: number; to: number; t: number; dur: number } | null = null;
  private lastScrollAt = 0;
  private dir = 1;
  private settleTo: ((s: number, dir: number) => number | null) | null = null;
  private settling: { from: number; to: number; t: number; dur: number } | null = null;
  clickables: Clickable[] = [];
  private ray = new THREE.Raycaster();
  private hovered: Clickable | null = null;
  private down: { x: number; y: number; t: number } | null = null;
  onUserMove: (() => void)[] = [];
  constructor(private scroller: HTMLElement, private camera: THREE.Camera, touch: boolean) {
    this.touch = touch;
    window.addEventListener('scroll', () => this.read(), { passive: true });
    if (!touch) {
      window.addEventListener('pointermove', (e) => {
        this.ptrT.set((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1));
        this.hoverAt(e.clientX, e.clientY);
      }, { passive: true });
    } else {
      this.gyro();
    }
    window.addEventListener('pointerdown', (e) => { this.down = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true });
    window.addEventListener('pointerup', (e) => {
      if (!this.down) return;
      const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
      const quick = performance.now() - this.down.t < 500;
      this.down = null;
      if (moved < 10 && quick) this.tap(e.clientX, e.clientY);
    });
  }
  setLength(totalScreens: number, unitPx: number) {
    this.total = totalScreens;
    this.unit = unitPx;
    this.scroller.style.height = `${Math.round(totalScreens * unitPx + innerHeight)}px`;
    this.read();
  }
  setSettle(fn: (s: number, dir: number) => number | null) { this.settleTo = fn; }
  /** debug and deep links: put the playhead somewhere at once, without settling away from it */
  hold = false;
  jump(s: number, hold = true) {
    s = clamp(s, 0, this.total);
    this.travel = null; this.settling = null; this.hold = hold;
    window.scrollTo({ top: s * this.unit, behavior: 'auto' });
    this.target = this.s = s; this.vel = 0;
  }
  private read() {
    const t = clamp(window.scrollY / this.unit, 0, this.total);
    // scrollTo lands on whole device pixels; a read-back that differs by a pixel or two is
    // our own write, not the viewer moving, and must not flip the direction of travel
    if (Math.abs(t - this.target) > 2.5 / this.unit) {
      this.dir = t > this.target ? 1 : -1;
      this.lastScrollAt = performance.now();
      this.hold = false;
      if (!this.settling) for (const f of this.onUserMove) f();
    }
    this.target = t;
  }
  /** fly to a playhead position: a real flight, not a cut */
  flyTo(s: number, dur?: number) {
    s = clamp(s, 0, this.total);
    const d = Math.abs(s - this.s);
    const D = dur ?? clamp(0.9 + d * 0.22, 0.9, 3.2);
    this.travel = { from: this.s, to: s, t: 0, dur: D };
    this.settling = null;
    window.scrollTo({ top: s * this.unit, behavior: 'auto' });
    this.target = s;
  }
  update(dt: number, now: number) {
    this.ptr.lerp(this.ptrT, 1 - Math.exp(-dt * 3.5));
    if (this.travel) {
      const tr = this.travel;
      tr.t += dt / tr.dur;
      const k = tr.t >= 1 ? 1 : tr.t < 0.5 ? 4 * tr.t ** 3 : 1 - (-2 * tr.t + 2) ** 3 / 2;
      const prev = this.s;
      this.s = tr.from + (tr.to - tr.from) * k;
      this.vel = (this.s - prev) / Math.max(dt, 1e-3);
      if (tr.t >= 1) this.travel = null;
      return;
    }
    // settle into the nearest beat after the viewer stops between beats
    if (!this.hold && !this.settling && this.settleTo && now - this.lastScrollAt > 420 && Math.abs(this.target - this.s) < 0.02) {
      const to = this.settleTo(this.target, this.dir);
      if (to !== null && Math.abs(to - this.target) > 0.01) {
        this.settling = { from: this.target, to, t: 0, dur: clamp(0.7 + Math.abs(to - this.target) * 0.5, 0.7, 1.8) };
      }
    }
    if (this.settling) {
      const st = this.settling;
      st.t += dt / st.dur;
      const k = st.t >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * st.t);
      const y = st.from + (st.to - st.from) * k;
      window.scrollTo({ top: y * this.unit, behavior: 'auto' });
      this.target = y;
      this.lastScrollAt = now - 1000;
      if (st.t >= 1) this.settling = null;
    }
    // critically damped follow of the native scroll
    const k = 1 - Math.exp(-dt * (this.touch ? 9 : 7));
    const prev = this.s;
    this.s += (this.target - this.s) * k;
    if (Math.abs(this.target - this.s) < 1e-5) this.s = this.target;
    this.vel = (this.s - prev) / Math.max(dt, 1e-3);
  }
  cancelSettle() { this.settling = null; }
  private gyro() {
    let base: { b: number; g: number } | null = null;
    const on = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      if (!base) base = { b: e.beta, g: e.gamma };
      base.b += (e.beta - base.b) * 0.006; base.g += (e.gamma - base.g) * 0.006;
      this.ptrT.set(clamp((e.gamma - base.g) / 20, -1, 1), clamp(-(e.beta - base.b) / 20, -1, 1));
    };
    const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === 'function') {
      window.addEventListener('touchend', () => { DOE.requestPermission!().then((r) => { if (r === 'granted') window.addEventListener('deviceorientation', on); }).catch(() => {}); }, { once: true });
    } else window.addEventListener('deviceorientation', on);
  }
  private pick(x: number, y: number): Clickable | null {
    const ndc = new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const vis = this.clickables.filter((c) => c.mesh.visible && isShown(c.mesh));
    const hits = this.ray.intersectObjects(vis.map((c) => c.mesh), false);
    if (!hits.length) return null;
    return vis.find((c) => c.mesh === hits[0].object) || null;
  }
  private hoverAt(x: number, y: number) {
    const c = this.pick(x, y);
    if (c !== this.hovered) {
      this.hovered?.hover?.(false);
      c?.hover?.(true);
      this.hovered = c;
      document.body.style.cursor = c ? 'pointer' : '';
    }
  }
  private tap(x: number, y: number) {
    const c = this.pick(x, y);
    if (!c) return;
    if (c.action) { c.action(); return; }
    if (c.href) {
      if (c.download) {
        const a = document.createElement('a'); a.href = c.href; a.download = c.download; document.body.appendChild(a); a.click(); a.remove();
      } else if (/^(https?:)/.test(c.href)) window.open(c.href, '_blank', 'noopener');
      else location.href = c.href;
    }
  }
}

function isShown(o: THREE.Object3D) {
  let p: THREE.Object3D | null = o;
  while (p) { if (!p.visible) return false; p = p.parent; }
  return (o.userData.alpha ?? 1) > 0.3;
}
