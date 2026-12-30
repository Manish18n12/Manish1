import * as THREE from 'three';
import type { Inscription } from '../text';
import type { Frame, RigState } from '../rig';
import type { Clickable } from '../input';

export interface Tick {
  dt: number;
  time: number;
  s: number; // playhead in screens
  state: RigState;
  cam: THREE.PerspectiveCamera;
  /** progress through leg i (0 before it, 1 after it) */
  legProgress: (i: number) => number;
  /** scroll position relative to the start of a beat's dwell, in screens (negative while approaching) */
  rel: (id: string) => number;
}

export interface WorldModule {
  group: THREE.Group;
  texts: Inscription[];
  clickables: Clickable[];
  layout: (frames: (id: string) => Frame) => void;
  update: (t: Tick) => void;
  /** optional: start loading heavy assets */
  warm?: () => void;
}

/** reveal curve for text that writes itself as the camera arrives at its beat */
export function arrive(rel: number, delay = 0) {
  const x = (rel + 0.62 - delay) / 0.7;
  return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
}
