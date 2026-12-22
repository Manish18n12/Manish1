import * as THREE from 'three';
import type { WorldObj } from './worlds';

const OWN = 'https://cdn.jsdelivr.net/gh/Manish18n12/portfolio-assets@main/photos/';
export const HUBBLE = 'https://cdn.esahubble.org/archives/images/screen/';
export const WEBB = 'https://cdn.esawebb.org/archives/images/screen/';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const FRAG = /* glsl */ `
  uniform sampler2D tMap;
  uniform float uFade;
  uniform float uGain;
  uniform float uGrade;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tMap, vUv).rgb;
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float m = smoothstep(0.98, 0.45, r);
    c = max(c - vec3(0.035), 0.0) * uGain;
    if (uGrade > 0.5) {
      c = vec3(c.r * 0.9 + c.b * 0.2, c.g * 0.8 + c.b * 0.08, c.b * 1.15 + c.r * 0.14);
      c = max(c - vec3(0.03), 0.0) * 1.1;
    }
    gl_FragColor = vec4(c * m * uFade, 1.0);
  }
`;

const loader = new THREE.TextureLoader();
loader.setCrossOrigin('anonymous');
const load = (url: string) => new Promise<THREE.Texture>((res, rej) => loader.load(url, res, undefined, rej));

export class GalaxyDisk {
  fade = 0;
  ready: Promise<void>;
  private loaded = false;
  private mat: THREE.ShaderMaterial;
  private world: WorldObj;
  private mesh: THREE.Mesh;

  constructor(world: WorldObj, file: string, fallback: string, size: number, gain: number, aniso: number, face?: THREE.Vector3, back = 0, grade = false) {
    this.world = world;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { tMap: { value: new THREE.Texture() }, uFade: { value: 0 }, uGain: { value: gain }, uGrade: { value: grade ? 1 : 0 } },
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    if (face) {
      world.group.updateMatrixWorld(true);
      const dir = face.clone().sub(world.group.position).normalize();
      this.mesh.position.copy(dir).multiplyScalar(-back);
      world.group.add(this.mesh);
      this.mesh.lookAt(face);
    } else {
      this.mesh.rotation.x = -Math.PI / 2;
    }
    this.mesh.renderOrder = 1;
    this.mesh.visible = false;
    world.group.add(this.mesh);

    this.ready = load(OWN + file).catch(() => load(fallback)).then((t) => {
      t.anisotropy = aniso;
      t.colorSpace = THREE.NoColorSpace;
      t.needsUpdate = true;
      const img = t.image as { width: number; height: number };
      const a = img.width / img.height;
      const w = a >= 1 ? size : size * a;
      const h = a >= 1 ? size / a : size;
      this.mesh.scale.set(w, h, 1);
      this.mat.uniforms.tMap.value = t;
      this.mesh.visible = true;
      this.loaded = true;
    }).catch(() => undefined);
  }

    settle() {
    if (!this.loaded) return;
    this.fade = 1;
    this.apply();
  }

  update(dt: number) {
    if (!this.loaded || this.fade >= 1) return;
    this.fade = Math.min(1, this.fade + dt / 1.2);
    this.apply();
  }

  private apply() {
    this.mat.uniforms.uFade.value = this.fade;
    if (this.fade >= 1) this.world.group.children.forEach((c) => { if (c !== this.mesh) c.visible = false; });
  }
}
