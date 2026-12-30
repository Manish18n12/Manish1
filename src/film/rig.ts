import * as THREE from 'three';
import { clamp } from './shared';

// The camera's flight plan. Beats are places where the camera slows to let a page be read
// (each beat has an arrive and a leave pose, so it keeps drifting while you read); legs are
// the flights between them, through optional via points. One Catmull-Rom curve runs through
// everything, so the whole film is a single unbroken shot.

export interface Pose { pos: THREE.Vector3; target: THREE.Vector3; fov: number; roll?: number }
export interface Beat {
  id: string;
  chapter: number;
  arrive: Pose;
  leave?: Pose; // defaults to a small push toward the target
  dwell: number; // in screens of scroll
}
export interface Leg { via: Pose[]; len: number }

export interface RigState {
  pos: THREE.Vector3; target: THREE.Vector3; fov: number; roll: number;
  beat: number; // nearest beat index
  inDwell: boolean;
  legT: number; // 0..1 progress through the current leg (or 0 in dwell)
  leg: number; // leg index (-1 in dwell)
  speed: number; // world units per screen of scroll at this point
}

const P = (pos: [number, number, number], target: [number, number, number], fov: number, roll = 0): Pose => ({
  pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target), fov, roll,
});
export { P as pose };

interface Seg { kind: 'dwell' | 'leg'; index: number; s0: number; s1: number; u0: number; u1: number; table?: Float32Array; length?: number }

export class Rig {
  beats: Beat[];
  legs: Leg[];
  posCurve: THREE.CatmullRomCurve3;
  tgtCurve: THREE.CatmullRomCurve3;
  fovs: number[] = [];
  rolls: number[] = [];
  segs: Seg[] = [];
  total = 0;
  beatS: number[] = []; // scroll position (screens) of the middle of each beat's dwell
  private n = 0;
  constructor(beats: Beat[], legs: Leg[]) {
    this.beats = beats;
    this.legs = legs;
    const pts: THREE.Vector3[] = [], tgs: THREE.Vector3[] = [];
    const idx: { arrive: number; leave: number }[] = [];
    const legIdx: number[][] = [];
    beats.forEach((b, i) => {
      const leave = b.leave || leavePose(b.arrive);
      b.leave = leave;
      const a = pts.length;
      pts.push(b.arrive.pos.clone()); tgs.push(b.arrive.target.clone()); this.fovs.push(b.arrive.fov); this.rolls.push(b.arrive.roll || 0);
      pts.push(leave.pos.clone()); tgs.push(leave.target.clone()); this.fovs.push(leave.fov); this.rolls.push(leave.roll || 0);
      idx.push({ arrive: a, leave: a + 1 });
      if (i < beats.length - 1) {
        const leg = legs[i] || { via: [], len: 1 };
        const ids: number[] = [];
        for (const v of leg.via) { ids.push(pts.length); pts.push(v.pos.clone()); tgs.push(v.target.clone()); this.fovs.push(v.fov); this.rolls.push(v.roll || 0); }
        legIdx.push(ids);
      }
    });
    this.n = pts.length;
    this.posCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    this.tgtCurve = new THREE.CatmullRomCurve3(tgs, false, 'centripetal');
    const U = (k: number) => k / (this.n - 1);
    let s = 0;
    beats.forEach((b, i) => {
      const d = { kind: 'dwell' as const, index: i, s0: s, s1: s + b.dwell, u0: U(idx[i].arrive), u1: U(idx[i].leave) };
      this.segs.push(d);
      this.beatS.push(s + b.dwell * 0.5);
      s += b.dwell;
      if (i < beats.length - 1) {
        const len = legs[i]?.len ?? 1;
        const seg: Seg = { kind: 'leg', index: i, s0: s, s1: s + len, u0: U(idx[i].leave), u1: U(idx[i + 1].arrive) };
        // arc-length table so the flight moves at an even pace between its eased ends
        const N = 160, table = new Float32Array(N + 1);
        let prev = this.posCurve.getPoint(seg.u0), acc = 0;
        for (let k = 1; k <= N; k++) {
          const p = this.posCurve.getPoint(seg.u0 + (seg.u1 - seg.u0) * (k / N));
          acc += p.distanceTo(prev); prev = p; table[k] = acc;
        }
        seg.table = table; seg.length = acc;
        this.segs.push(seg);
        s += len;
      }
    });
    this.total = s;
  }
  private uAt(seg: Seg, t: number): number {
    if (!seg.table || !seg.length) return seg.u0 + (seg.u1 - seg.u0) * t;
    const target = t * seg.length, tb = seg.table, N = tb.length - 1;
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tb[m] < target) lo = m; else hi = m; }
    const f = tb[hi] > tb[lo] ? (target - tb[lo]) / (tb[hi] - tb[lo]) : 0;
    return seg.u0 + (seg.u1 - seg.u0) * ((lo + f) / N);
  }
  private interp(arr: number[], u: number) {
    const x = u * (this.n - 1), i = Math.floor(clamp(x, 0, this.n - 1)), f = x - i;
    const a = arr[i], b = arr[Math.min(this.n - 1, i + 1)];
    const k = f * f * (3 - 2 * f);
    return a + (b - a) * k;
  }
  evaluate(s: number, out: RigState): RigState {
    s = clamp(s, 0, this.total - 1e-6);
    let seg = this.segs[this.segs.length - 1];
    for (const g of this.segs) if (s < g.s1) { seg = g; break; }
    const local = clamp((s - seg.s0) / Math.max(1e-6, seg.s1 - seg.s0), 0, 1);
    let u: number;
    if (seg.kind === 'dwell') {
      u = seg.u0 + (seg.u1 - seg.u0) * (0.5 - 0.5 * Math.cos(Math.PI * local));
      out.inDwell = true; out.leg = -1; out.legT = 0; out.beat = seg.index;
      out.speed = ((this.posCurve.getPoint(seg.u1).distanceTo(this.posCurve.getPoint(seg.u0))) / Math.max(1e-3, seg.s1 - seg.s0));
    } else {
      // cinematic ease: slow out of the beat, cruise, slow into the next
      const e = local < 0.5 ? 0.5 * Math.pow(2 * local, 2.2) : 1 - 0.5 * Math.pow(2 * (1 - local), 2.2);
      u = this.uAt(seg, e);
      out.inDwell = false; out.leg = seg.index; out.legT = local; out.beat = local < 0.5 ? seg.index : seg.index + 1;
      const de = 2.2 * Math.pow(2 * Math.min(local, 1 - local), 1.2);
      out.speed = ((seg.length || 0) * de) / Math.max(1e-3, seg.s1 - seg.s0);
    }
    out.pos.copy(this.posCurve.getPoint(u));
    out.target.copy(this.tgtCurve.getPoint(u));
    out.fov = this.interp(this.fovs, u);
    out.roll = this.interp(this.rolls, u);
    return out;
  }
  /** where in scroll (screens) each beat is best read */
  beatScroll(i: number) { return this.beatS[clamp(i, 0, this.beatS.length - 1)]; }
  /** progress of scroll s relative to beat i: <0 before arrival, 0..1 during dwell, >1 after */
  beatPhase(i: number, s: number) {
    const d = this.segs.find((g) => g.kind === 'dwell' && g.index === i)!;
    return (s - d.s0) / Math.max(1e-6, d.s1 - d.s0);
  }
  dwellRange(i: number): [number, number] {
    const d = this.segs.find((g) => g.kind === 'dwell' && g.index === i)!;
    return [d.s0, d.s1];
  }
  legRange(i: number): [number, number] {
    const d = this.segs.find((g) => g.kind === 'leg' && g.index === i);
    return d ? [d.s0, d.s1] : [0, 0];
  }
}

function leavePose(a: Pose): Pose {
  const dir = a.target.clone().sub(a.pos);
  const d = dir.length();
  return { pos: a.pos.clone().addScaledVector(dir.normalize(), Math.min(1.6, d * 0.06)), target: a.target.clone(), fov: a.fov, roll: a.roll };
}

/** A camera frame for laying things out: where a screen point at a given depth sits in the world. */
export class Frame {
  pos = new THREE.Vector3();
  quat = new THREE.Quaternion();
  right = new THREE.Vector3();
  up = new THREE.Vector3();
  fwd = new THREE.Vector3();
  tanY = 1;
  aspect = 1;
  hpx = 900; // viewport height in CSS px
  constructor(p?: Pose, aspect?: number, hpx?: number) { if (p) this.set(p, aspect || 1, hpx || 900); }
  set(p: Pose, aspect: number, hpx: number) {
    this.pos.copy(p.pos);
    const m = new THREE.Matrix4().lookAt(p.pos, p.target, new THREE.Vector3(0, 1, 0));
    this.quat.setFromRotationMatrix(m);
    if (p.roll) this.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), p.roll));
    this.right.set(1, 0, 0).applyQuaternion(this.quat);
    this.up.set(0, 1, 0).applyQuaternion(this.quat);
    this.fwd.set(0, 0, -1).applyQuaternion(this.quat);
    this.tanY = Math.tan(THREE.MathUtils.degToRad(p.fov) / 2);
    this.aspect = aspect;
    this.hpx = hpx;
    return this;
  }
  /** world point for normalised screen coords (x,y in -1..1) at distance d */
  at(x: number, y: number, d: number, out = new THREE.Vector3()) {
    return out.copy(this.pos).addScaledVector(this.fwd, d).addScaledVector(this.right, x * d * this.tanY * this.aspect).addScaledVector(this.up, y * d * this.tanY);
  }
  /** world units per CSS pixel at distance d */
  unit(d: number) { return (2 * d * this.tanY) / this.hpx; }
  /** half width / height of the view at distance d, in world units */
  halfW(d: number) { return d * this.tanY * this.aspect; }
  halfH(d: number) { return d * this.tanY; }
}
