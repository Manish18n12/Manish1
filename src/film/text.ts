import * as THREE from 'three';
import { Text, preloadFont } from 'troika-three-text';
import { createDerivedMaterial } from 'troika-three-utils';

// In-world type. Every line of the film is an SDF text mesh living in the scene: it is
// depth-tested, fogged, lit by its world's colour and written on by a sweep of light.

export const FONTS = {
  display: '/fonts/cinzel-latin-600-normal.woff',
  displayBold: '/fonts/cinzel-latin-700-normal.woff',
  body: '/fonts/manrope-latin-500-normal.woff',
  semi: '/fonts/manrope-latin-600-normal.woff',
  bold: '/fonts/manrope-latin-700-normal.woff',
};

export function preloadFonts(): Promise<void> {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;!?\'"’‘“”()[]/&+-–—·•@#%*_|<>=éÉ×›';
  const fonts = Object.values(FONTS);
  // every glyph the film uses lives in these two fonts, so no fallback font is ever fetched
  return Promise.all(fonts.map((font) => new Promise<void>((res) => {
    const t = setTimeout(res, 9000);
    try { preloadFont({ font, characters: chars }, () => { clearTimeout(t); res(); }); } catch { res(); }
  }))).then(() => undefined);
}

export type Style = 'hero' | 'title' | 'kicker' | 'body' | 'label' | 'small' | 'carve' | 'plaque';

interface StyleDef { font: string; spacing: number; line: number; color: THREE.Color; glow: THREE.Color; upper?: boolean; halo: number }
const STYLES: Record<Style, StyleDef> = {
  hero: { font: FONTS.display, spacing: 0.1, line: 1.0, color: new THREE.Color(1.06, 1.02, 1.16), glow: new THREE.Color(0.5, 0.9, 1.3), upper: true, halo: 0.5 },
  title: { font: FONTS.display, spacing: 0.04, line: 1.08, color: new THREE.Color(1.04, 1.0, 1.12), glow: new THREE.Color(0.6, 0.9, 1.3), halo: 0.55 },
  kicker: { font: FONTS.bold, spacing: 0.32, line: 1.2, color: new THREE.Color(0.55, 1.05, 1.35), glow: new THREE.Color(0.8, 1.6, 2.0), upper: true, halo: 0.5 },
  body: { font: FONTS.body, spacing: 0.005, line: 1.48, color: new THREE.Color(0.93, 0.91, 1.0), glow: new THREE.Color(1.1, 1.3, 1.8), halo: 0.62 },
  label: { font: FONTS.semi, spacing: 0.02, line: 1.3, color: new THREE.Color(1.0, 0.97, 1.05), glow: new THREE.Color(1.0, 1.4, 2.0), halo: 0.6 },
  small: { font: FONTS.semi, spacing: 0.16, line: 1.4, color: new THREE.Color(0.78, 0.76, 0.9), glow: new THREE.Color(0.9, 1.2, 1.6), upper: true, halo: 0.55 },
  // engraved in stone: warm light filling a cut
  // a lacquered plaque: clear capitals (Cinzel's 1 reads as an I, so names use the sans)
  plaque: { font: FONTS.bold, spacing: 0.16, line: 1.1, color: new THREE.Color(1.55, 1.2, 0.75), glow: new THREE.Color(2.4, 1.7, 0.9), upper: true, halo: 0.0 },
  carve: { font: FONTS.displayBold, spacing: 0.08, line: 1.15, color: new THREE.Color(1.5, 1.2, 0.8), glow: new THREE.Color(2.4, 1.7, 0.9), upper: true, halo: 0.0 },
};

const REVEAL_VERT_DEFS = 'varying vec2 vRUV;';
const REVEAL_VERT = 'vRUV = uv;';
const REVEAL_FRAG_DEFS = /* glsl */ `
uniform float uReveal;
uniform float uFade;
uniform vec3 uGlow;
uniform vec3 uTint;
varying vec2 vRUV;`;
// A diagonal sweep of light writes the text on; the leading edge flares.
const REVEAL_FRAG = /* glsl */ `
float rkey = vRUV.x * 0.78 + (1.0 - vRUV.y) * 0.22;
float rk = uReveal * 1.32 - rkey;
float ra = smoothstep(0.0, 0.1, rk);
float re = (rk - 0.04) / 0.05;
float redge = exp(-re * re) * (1.0 - smoothstep(0.92, 1.0, uReveal));
gl_FragColor.rgb = gl_FragColor.rgb * uTint + uGlow * redge * 0.55;
gl_FragColor.a *= ra * uFade;
`;

export interface InscriptionOpts {
  text: string;
  style: Style;
  size: number; // world units (cap height-ish)
  maxWidth?: number; // world units
  align?: 'left' | 'center' | 'right';
  anchorX?: 'left' | 'center' | 'right';
  anchorY?: 'top' | 'middle' | 'bottom' | 'top-baseline' | 'bottom-baseline';
  color?: THREE.ColorRepresentation;
  spacing?: number;
  line?: number;
  font?: string;
  halo?: number;
}

export class Inscription extends Text {
  ru: { uReveal: { value: number }; uFade: { value: number }; uGlow: { value: THREE.Color }; uTint: { value: THREE.Color } };
  constructor(o: InscriptionOpts) {
    super();
    const st = STYLES[o.style];
    const base = new THREE.MeshBasicMaterial({ color: o.color !== undefined ? new THREE.Color(o.color) : st.color.clone(), transparent: true, depthWrite: false, toneMapped: false, fog: false });
    this.ru = {
      uReveal: { value: 0 },
      uFade: { value: 1 },
      uGlow: { value: st.glow.clone() },
      uTint: { value: new THREE.Color(1, 1, 1) },
    };
    const mat = createDerivedMaterial(base, {
      uniforms: this.ru,
      vertexDefs: REVEAL_VERT_DEFS,
      vertexTransform: REVEAL_VERT,
      fragmentDefs: REVEAL_FRAG_DEFS,
      fragmentColorTransform: REVEAL_FRAG,
    });
    this.material = mat;
    this.text = st.upper ? o.text.toUpperCase() : o.text;
    this.font = o.font || st.font;
    this.fontSize = o.size;
    this.letterSpacing = o.spacing ?? st.spacing;
    this.lineHeight = o.line ?? st.line;
    this.maxWidth = o.maxWidth ?? Infinity;
    this.textAlign = o.align || 'left';
    this.anchorX = o.anchorX || (o.align === 'center' ? 'center' : o.align === 'right' ? 'right' : 'left');
    this.anchorY = o.anchorY || 'top';
    this.sdfGlyphSize = 64;
    this.gpuAccelerateSDF = true;
    const halo = o.halo ?? st.halo;
    if (halo > 0) {
      // a soft dark halo keeps light text readable over bright nebula
      this.outlineWidth = '9%';
      this.outlineBlur = '42%';
      this.outlineColor = 0x05030c;
      this.outlineOpacity = halo;
    }
    this.renderOrder = 10;
    this.frustumCulled = true;
  }
  set reveal(v: number) { this.ru.uReveal.value = v; }
  get reveal() { return this.ru.uReveal.value; }
  set fade(v: number) { this.ru.uFade.value = v; this.visible = v > 0.002; }
  get fade() { return this.ru.uFade.value; }
  /** width and height of the laid-out block, in world units (after sync) */
  bounds(): [number, number, number, number] {
    const b = this.textRenderInfo?.blockBounds;
    return b ? [b[0], b[1], b[2], b[3]] : [0, 0, 0, 0];
  }
}

/** run fn once the text's layout is ready (troika only calls back when a sync was pending) */
export function afterSync(t: Text, fn: () => void) {
  const a = t as unknown as { _needsSync: boolean; _isSyncing: boolean };
  if (a._needsSync) { t.sync(() => fn()); return; }
  if (a._isSyncing) {
    const h = () => { t.removeEventListener('synccomplete' as never, h); fn(); };
    t.addEventListener('synccomplete' as never, h);
    return;
  }
  fn();
}
export function syncAll(list: Text[]): Promise<void> {
  return Promise.all(list.map((t) => new Promise<void>((res) => afterSync(t, res)))).then(() => undefined);
}
