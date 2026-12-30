import * as THREE from 'three';
import { Post } from './post';
import { U, Layout } from './shared';

// Renderer, camera and the render loop, with resolution that adapts to keep frames smooth.

export interface EngineOpts { layout: Layout; touch: boolean }

export class Engine {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  post: Post;
  layout: Layout;
  touch: boolean;
  dpr = 1;
  maxDpr = 2;
  minDpr = 0.75;
  w = 1; h = 1;
  private frameTimes: number[] = [];
  private lastAdapt = 0;
  onResize: (() => void)[] = [];
  constructor(canvas: HTMLCanvasElement, o: EngineOpts) {
    this.layout = o.layout;
    this.touch = o.touch;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.autoClear = true;
    this.renderer.setClearColor(0x000000, 1);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 4000);
    const dev = window.devicePixelRatio || 1;
    // phones are sharp at 2x; laptops keep 2x on retina, adapting down if frames get slow
    this.maxDpr = Math.min(dev, o.touch ? 2.25 : 2);
    this.dpr = Math.min(this.maxDpr, o.touch ? 2 : 1.75);
    const samples = this.renderer.capabilities.isWebGL2 ? (o.touch ? 0 : 4) : 0;
    this.post = new Post(this.renderer, { samples, levels: o.touch ? 5 : 6 });
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  resize() {
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.renderer.setPixelRatio(1);
    const W = Math.round(this.w * this.dpr), H = Math.round(this.h * this.dpr);
    this.renderer.setSize(W, H, false);
    this.renderer.domElement.style.width = this.w + 'px';
    this.renderer.domElement.style.height = this.h + 'px';
    this.post.setSize(W, H);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    for (const f of this.onResize) f();
  }
  /** keep frame time near the budget by moving the render resolution */
  adapt(dtMs: number, now: number) {
    if (document.hidden) return;
    this.frameTimes.push(dtMs);
    if (this.frameTimes.length > 50) this.frameTimes.shift();
    if (now - this.lastAdapt < 1500 || this.frameTimes.length < 40) return;
    const sorted = [...this.frameTimes].sort((a, b) => a - b);
    const p80 = sorted[Math.floor(sorted.length * 0.8)];
    let next = this.dpr;
    if (p80 > 20.5) next = Math.max(this.minDpr, this.dpr * 0.85);
    else if (p80 < 13 && this.dpr < this.maxDpr) next = Math.min(this.maxDpr, this.dpr * 1.1);
    if (Math.abs(next - this.dpr) > 0.02) {
      this.dpr = next;
      this.lastAdapt = now;
      this.frameTimes.length = 0;
      this.resize();
    }
  }
  render() {
    U.uCamPos.value.copy(this.camera.position);
    this.post.render(this.scene, this.camera);
  }
}
