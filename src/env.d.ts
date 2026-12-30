/// <reference types="vite/client" />

declare module 'troika-three-text' {
  import { Mesh, Material, ColorRepresentation } from 'three';
  export class Text extends Mesh {
    text: string;
    font: string | null;
    fontSize: number;
    letterSpacing: number;
    lineHeight: number | 'normal';
    maxWidth: number;
    textAlign: 'left' | 'right' | 'center' | 'justify';
    anchorX: number | string;
    anchorY: number | string;
    color: ColorRepresentation | null;
    outlineWidth: number | string;
    outlineBlur: number | string;
    outlineColor: ColorRepresentation;
    outlineOpacity: number;
    curveRadius: number;
    sdfGlyphSize: number;
    gpuAccelerateSDF: boolean;
    depthOffset: number;
    material: Material;
    textRenderInfo: { blockBounds: number[]; visibleBounds: number[] } | null;
    sync(cb?: () => void): void;
    dispose(): void;
  }
  export function preloadFont(opts: { font?: string; characters?: string | string[]; sdfGlyphSize?: number }, cb: () => void): void;
}
declare module 'troika-three-utils' {
  import { Material } from 'three';
  export function createDerivedMaterial<T extends Material>(base: T, opts: Record<string, unknown>): T;
}
