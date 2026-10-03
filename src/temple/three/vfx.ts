import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from "three";
import type { Scene } from "three";

export type VfxQuality = "low" | "medium" | "high";
export type VfxKind = "inspect" | "activate" | "pickup" | "success" | "failure" | "door" | "transition";
export type TempleEffectKind = VfxKind;
export interface WorldPosition { x: number; y: number; z: number }
export interface VfxOptions { quality?: VfxQuality; reducedMotion?: boolean; seed?: number }
export interface VfxAmbient {
  color: string | number;
  /** 1–10: dust, spores, ash, droplets, glyphs, embers, stars, mist, ice, heart. */
  stage: number;
  door?: WorldPosition;
  torches?: readonly WorldPosition[];
}
export interface VfxAuraOptions {
  color?: string | number;
  radius?: number;
  /** A vertical aura lies in XY, facing the temple entrance along +Z. */
  vertical?: boolean;
  active?: boolean;
}
export interface VfxBudget {
  readonly particles: number;
  readonly ambient: number;
  readonly rings: number;
  readonly beams: number;
  readonly torches: number;
  readonly pointSize: number;
}

const BUDGETS: Readonly<Record<VfxQuality, VfxBudget>> = Object.freeze({
  low: Object.freeze({ particles: 320, ambient: 48, rings: 6, beams: 2, torches: 2, pointSize: 32 }),
  medium: Object.freeze({ particles: 800, ambient: 128, rings: 12, beams: 4, torches: 4, pointSize: 56 }),
  high: Object.freeze({ particles: 1440, ambient: 256, rings: 18, beams: 6, torches: 6, pointSize: 72 }),
});

export function getVfxBudget(quality: VfxQuality, reducedMotion = false): VfxBudget {
  const budget = BUDGETS[quality];
  return reducedMotion
    ? Object.freeze({ ...budget, ambient: Math.floor(budget.ambient / 3), pointSize: Math.min(32, budget.pointSize) })
    : budget;
}

/** Tab suspension cannot fast-forward a pickup, doorway animation, or emitter. */
export function clampVfxDelta(dt: number): number {
  return Number.isFinite(dt) ? Math.min(0.05, Math.max(0, dt)) : 0;
}

/**
 * Meaning stays legible at a distance: gold = accepted, red = retry, cyan = interaction.
 * Each trigger owns a short lifetime; persistent auras/beams belong to the scene owner.
 * Particle counts are per trigger before the quality multiplier and the global hard cap.
 * Reduced motion substitutes stationary sparks + a local, slowly fading seal; no zoom,
 * shake, screen flash, travelling particles, or rotating runes are introduced here.
 */
export const VFX_EFFECTS = Object.freeze({
  inspect: { duration: 0.75, particles: 18, color: 0x69e7ff, rings: 1, meaning: "可交互目标回应" },
  activate: { duration: 1.0, particles: 38, color: 0x83e8ff, rings: 1, meaning: "机关输入已经接受" },
  pickup: { duration: 1.35, particles: 54, color: 0xffd990, rings: 1, meaning: "实体道具收入背包" },
  success: { duration: 1.8, particles: 132, color: 0xffd077, rings: 3, meaning: "机关完整解锁" },
  failure: { duration: 0.85, particles: 24, color: 0xff526b, rings: 1, meaning: "当前解法未通过，可重试" },
  door: { duration: 2.8, particles: 166, color: 0x9bf0ff, rings: 3, meaning: "下一道门已经开启" },
  transition: { duration: 1.65, particles: 190, color: 0xe2caff, rings: 3, meaning: "穿门进入下一层" },
});

const MAX = BUDGETS.high;
const PARTICLE_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  attribute float aSize;
  attribute float aKind;
  uniform float uPointScale;
  uniform float uMaxSize;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;
  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = clamp(aSize * uPointScale / max(1.0, -viewPosition.z), 1.0, uMaxSize);
    vColor = aColor; vAlpha = aAlpha; vKind = aKind;
  }
`;
const PARTICLE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0 || vAlpha < 0.001) discard;
    float halo = pow(max(0.0, 1.0 - d), 2.5);
    float core = exp(-d * d * 45.0);
    float cross = pow(max(0.0, 1.0 - abs(p.x) * 22.0), 3.0)
                + pow(max(0.0, 1.0 - abs(p.y) * 22.0), 3.0);
    float shape = halo * 0.6 + core * 1.6;
    if (vKind > 0.5 && vKind < 1.5) shape += cross * (1.0 - d) * 0.25;
    if (vKind > 2.5) shape = pow(max(0.0, 1.0 - d), 3.0) * 0.18;
    gl_FragColor = vec4(vColor * (0.8 + core * 1.7), min(0.95, shape * vAlpha));
  }
`;

const RING_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  attribute float aPhase;
  attribute float aMode;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vPhase;
  varying float vMode;
  void main() {
    vUv = uv; vColor = aColor; vAlpha = aAlpha; vPhase = aPhase; vMode = aMode;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const RING_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vPhase;
  varying float vMode;
  void main() {
    if (vAlpha < 0.001) discard;
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 0.99) discard;
    float angle = atan(p.y, p.x) + vPhase;
    float outer = exp(-pow((r - 0.86) * 100.0, 2.0));
    float inner = exp(-pow((r - 0.67) * 140.0, 2.0));
    float halo = exp(-pow((r - 0.85) * 19.0, 2.0)) * 0.25;
    float glyphArc = step(0.47, sin(angle * 12.0));
    float glyph = step(0.72, r) * (1.0 - step(0.79, r)) * glyphArc;
    float spokes = pow(max(0.0, cos(angle * 6.0)), 38.0)
      * step(0.36, r) * (1.0 - step(0.66, r)) * 0.55;
    float sigil = outer + inner * 0.6 + glyph * 0.65 + spokes;
    if (vMode > 0.5) sigil += exp(-pow((r - 0.42) * 80.0, 2.0)) * 0.5;
    float alpha = (sigil + halo) * vAlpha;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColor * (1.25 + sigil), min(0.9, alpha));
  }
`;

const BEAM_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  uniform float uWidth;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec3 p = position; p.xz *= uWidth;
    vUv = uv; vColor = aColor; vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  }
`;
const BEAM_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uMotion;
  uniform float uHalo;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    if (vAlpha < 0.001) discard;
    float ends = smoothstep(0.0, 0.04, vUv.y) * (1.0 - smoothstep(0.96, 1.0, vUv.y));
    float streak = 0.65 + 0.35 * sin(vUv.y * 45.0 - uTime * 6.0 * uMotion);
    float ribs = 0.6 + 0.4 * pow(abs(sin(vUv.x * 25.13)), 4.0);
    float alpha = ends * vAlpha * mix(0.82, 0.12, uHalo) * streak * ribs;
    gl_FragColor = vec4(vColor * mix(2.4, 1.2, uHalo), alpha);
  }
`;

const FLAME_VERTEX = /* glsl */ `
  attribute float aPhase;
  varying vec2 vUv;
  varying float vPhase;
  void main() {
    vUv = uv; vPhase = aPhase;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const FLAME_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uMotion;
  varying vec2 vUv;
  varying float vPhase;
  void main() {
    float h = vUv.y;
    float t = uTime * uMotion + vPhase;
    float sway = sin(h * 8.0 - t * 3.0) * 0.07 * h * uMotion;
    float x = abs(vUv.x - 0.5 - sway);
    float width = 0.36 * pow(max(0.0, 1.0 - h), 0.8);
    float body = 1.0 - smoothstep(width * 0.45, max(0.005, width), x);
    float edge = smoothstep(0.0, 0.06, h) * (1.0 - smoothstep(0.83, 1.0, h));
    float flicker = 0.92 + 0.08 * sin(t * 2.4 + h * 14.0);
    float alpha = body * edge * flicker * 0.66;
    if (alpha < 0.008) discard;
    vec3 color = mix(vec3(2.0, 0.2, 0.025), vec3(2.5, 1.4, 0.4), body * (1.0 - h * 0.65));
    gl_FragColor = vec4(color, alpha);
  }
`;

interface Particle {
  active: boolean; mode: number; age: number; life: number;
  x: number; y: number; z: number;
  ox: number; oy: number; oz: number;
  vx: number; vy: number; vz: number;
  tx: number; ty: number; tz: number;
  phase: number; size: number; radius: number;
  r: number; g: number; b: number; kind: number;
}
interface Ring {
  active: boolean; id: string; age: number; life: number;
  x: number; y: number; z: number; radius: number;
  r: number; g: number; b: number; vertical: boolean; mode: number; phase: number;
}
interface Beam { active: boolean; id: string }

function makeShader(vertexShader: string, fragmentShader: string): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false,
    depthTest: true, blending: AdditiveBlending, toneMapped: false, side: DoubleSide,
    forceSinglePass: true,
  });
}

function dynamicAttribute(data: Float32Array, itemSize: number): BufferAttribute {
  return new BufferAttribute(data, itemSize).setUsage(DynamicDrawUsage);
}

/** Five bounded batches, no textures/network requests, no per-frame object creation. */
export class TempleVfx {
  readonly group = new Group();
  private quality: VfxQuality;
  private reducedMotion: boolean;
  private budget: VfxBudget;
  private paused = false;
  private disposed = false;
  private elapsed = 0;
  private seed: number;
  private stage = 1;
  private ambientColor = new Color(0x78d9ff);
  private scratchColor = new Color();
  private matrix = new Matrix4();
  private quaternion = new Quaternion();
  private position = new Vector3();
  private scale = new Vector3();
  private direction = new Vector3();
  private up = new Vector3(0, 1, 0);
  private torchAnchors = Array.from({ length: MAX.torches }, () => new Vector3());
  private torchCount = 0;
  private particles: Particle[];
  private rings: Ring[];
  private beams: Beam[];
  private nextEmission: Record<VfxKind, number> = {
    inspect: 0, activate: 0, pickup: 0, success: 0, failure: 0, door: 0, transition: 0,
  };
  private particlePositions = new Float32Array(MAX.particles * 3);
  private particleColors = new Float32Array(MAX.particles * 3);
  private particleAlphas = new Float32Array(MAX.particles);
  private particleSizes = new Float32Array(MAX.particles);
  private particleKinds = new Float32Array(MAX.particles);
  private particleGeometry = new BufferGeometry();
  private particleMaterial = makeShader(PARTICLE_VERTEX, PARTICLE_FRAGMENT);
  private points: Points;
  private ringGeometry = new PlaneGeometry(2, 2);
  private ringMaterial = makeShader(RING_VERTEX, RING_FRAGMENT);
  private ringColors = new Float32Array(MAX.rings * 3);
  private ringAlphas = new Float32Array(MAX.rings);
  private ringPhases = new Float32Array(MAX.rings);
  private ringModes = new Float32Array(MAX.rings);
  private ringMesh: InstancedMesh;
  private beamGeometry = new CylinderGeometry(1, 1, 1, 8, 1, true);
  private beamCoreMaterial = makeShader(BEAM_VERTEX, BEAM_FRAGMENT);
  private beamHaloMaterial = makeShader(BEAM_VERTEX, BEAM_FRAGMENT);
  private beamColors = new Float32Array(MAX.beams * 3);
  private beamAlphas = new Float32Array(MAX.beams);
  private beamCore: InstancedMesh;
  private beamHalo: InstancedMesh;
  private flameGeometry = new PlaneGeometry(0.56, 0.85);
  private flameMaterial = makeShader(FLAME_VERTEX, FLAME_FRAGMENT);
  private flameMesh: InstancedMesh;

  constructor(scene: Scene, options: VfxOptions = {}) {
    this.quality = options.quality ?? "medium";
    this.reducedMotion = options.reducedMotion ?? false;
    this.budget = getVfxBudget(this.quality, this.reducedMotion);
    this.seed = (options.seed ?? 0x51a7a) >>> 0;
    this.group.name = "temple-interaction-vfx";
    this.particles = Array.from({ length: MAX.particles }, () => ({
      active: false, mode: 0, age: 0, life: 0, x: 0, y: 0, z: 0,
      ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, tx: 0, ty: 0, tz: 0,
      phase: 0, size: 0, radius: 0, r: 0, g: 0, b: 0, kind: 0,
    }));
    this.rings = Array.from({ length: MAX.rings }, () => ({
      active: false, id: "", age: 0, life: 0, x: 0, y: 0, z: 0,
      radius: 1, r: 0, g: 0, b: 0, vertical: false, mode: 0, phase: 0,
    }));
    this.beams = Array.from({ length: MAX.beams }, () => ({ active: false, id: "" }));
    this.particleGeometry.setAttribute("position", dynamicAttribute(this.particlePositions, 3));
    this.particleGeometry.setAttribute("aColor", dynamicAttribute(this.particleColors, 3));
    this.particleGeometry.setAttribute("aAlpha", dynamicAttribute(this.particleAlphas, 1));
    this.particleGeometry.setAttribute("aSize", dynamicAttribute(this.particleSizes, 1));
    this.particleGeometry.setAttribute("aKind", dynamicAttribute(this.particleKinds, 1));
    this.particleMaterial.uniforms = { uPointScale: { value: 640 }, uMaxSize: { value: this.budget.pointSize } };
    this.points = new Points(this.particleGeometry, this.particleMaterial);
    this.points.frustumCulled = false;
    this.points.name = "pooled-temple-sparks";
    this.ringGeometry.setAttribute("aColor", new InstancedBufferAttribute(this.ringColors, 3).setUsage(DynamicDrawUsage));
    this.ringGeometry.setAttribute("aAlpha", new InstancedBufferAttribute(this.ringAlphas, 1).setUsage(DynamicDrawUsage));
    this.ringGeometry.setAttribute("aPhase", new InstancedBufferAttribute(this.ringPhases, 1).setUsage(DynamicDrawUsage));
    this.ringGeometry.setAttribute("aMode", new InstancedBufferAttribute(this.ringModes, 1).setUsage(DynamicDrawUsage));
    this.ringMesh = new InstancedMesh(this.ringGeometry, this.ringMaterial, MAX.rings);
    this.ringMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.ringMesh.frustumCulled = false;
    this.ringMesh.name = "pooled-sigil-seals";
    this.beamGeometry.setAttribute("aColor", new InstancedBufferAttribute(this.beamColors, 3).setUsage(DynamicDrawUsage));
    this.beamGeometry.setAttribute("aAlpha", new InstancedBufferAttribute(this.beamAlphas, 1).setUsage(DynamicDrawUsage));
    this.beamCoreMaterial.uniforms = {
      uTime: { value: 0 }, uMotion: { value: this.reducedMotion ? 0 : 1 }, uWidth: { value: 0.018 }, uHalo: { value: 0 },
    };
    this.beamHaloMaterial.uniforms = {
      uTime: { value: 0 }, uMotion: { value: this.reducedMotion ? 0 : 1 }, uWidth: { value: 0.105 }, uHalo: { value: 1 },
    };
    this.beamCore = new InstancedMesh(this.beamGeometry, this.beamCoreMaterial, MAX.beams);
    this.beamHalo = new InstancedMesh(this.beamGeometry, this.beamHaloMaterial, MAX.beams);
    this.beamCore.name = "energy-beam-core";
    this.beamHalo.name = "energy-beam-halo";
    this.beamCore.instanceMatrix.setUsage(DynamicDrawUsage);
    this.beamHalo.instanceMatrix.setUsage(DynamicDrawUsage);
    this.beamCore.frustumCulled = this.beamHalo.frustumCulled = false;
    this.flameGeometry.setAttribute("aPhase", new InstancedBufferAttribute(
      Float32Array.from({ length: MAX.torches * 2 }, (_, index) => index * 0.71), 1,
    ));
    this.flameMaterial.uniforms = { uTime: { value: 0 }, uMotion: { value: this.reducedMotion ? 0 : 1 } };
    this.flameMesh = new InstancedMesh(this.flameGeometry, this.flameMaterial, MAX.torches * 2);
    this.flameMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.flameMesh.frustumCulled = false;
    this.flameMesh.name = "crossed-torch-flames";
    this.group.add(this.points, this.ringMesh, this.beamCore, this.beamHalo, this.flameMesh);
    scene.add(this.group);
    this.clear();
    this.seedAmbient();
    this.applyBudgets();
    this.update(0);
  }

  private random(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private validPosition(value: WorldPosition): boolean {
    return Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z);
  }

  setViewport(height: number, pixelRatio = 1): void {
    if (this.disposed) return;
    if (!Number.isFinite(height) || !Number.isFinite(pixelRatio)) return;
    this.particleMaterial.uniforms.uPointScale.value = Math.max(1, Math.min(2048, height))
      * Math.max(1, Math.min(2, pixelRatio));
  }

  setPaused(paused: boolean): void { if (!this.disposed) this.paused = paused; }

  setOptions(options: Pick<VfxOptions, "quality" | "reducedMotion">): void {
    if (this.disposed) return;
    const quality = options.quality ?? this.quality;
    const reducedMotion = options.reducedMotion ?? this.reducedMotion;
    if (quality === this.quality && reducedMotion === this.reducedMotion) return;
    this.quality = quality;
    this.reducedMotion = reducedMotion;
    this.budget = getVfxBudget(quality, reducedMotion);
    for (let index = this.budget.particles; index < MAX.particles; index++) this.particles[index].active = false;
    for (let index = this.budget.rings; index < MAX.rings; index++) this.rings[index].active = false;
    for (let index = this.budget.beams; index < MAX.beams; index++) {
      this.beams[index].active = false;
      this.beams[index].id = "";
      this.beamAlphas[index] = 0;
    }
    this.beamCoreMaterial.uniforms.uMotion.value = reducedMotion ? 0 : 1;
    this.beamHaloMaterial.uniforms.uMotion.value = reducedMotion ? 0 : 1;
    this.flameMaterial.uniforms.uMotion.value = reducedMotion ? 0 : 1;
    this.seedAmbient();
    this.applyBudgets();
    this.update(0);
  }

  private applyBudgets(): void {
    this.particleGeometry.setDrawRange(0, this.budget.particles);
    this.particleMaterial.uniforms.uMaxSize.value = this.budget.pointSize;
    this.ringMesh.count = this.budget.rings;
    this.beamCore.count = this.beamHalo.count = this.budget.beams;
    this.beamGeometry.getAttribute("aAlpha").needsUpdate = true;
    this.updateTorches();
  }

  setAmbient(ambient: VfxAmbient): void {
    if (this.disposed) return;
    this.stage = Math.max(1, Math.min(10, Math.floor(ambient.stage) || 1));
    this.ambientColor.set(ambient.color);
    this.torchCount = 0;
    if (ambient.torches) {
      for (const anchor of ambient.torches) {
        if (this.torchCount === MAX.torches) break;
        if (!this.validPosition(anchor)) continue;
        this.torchAnchors[this.torchCount++].set(anchor.x, anchor.y, anchor.z);
      }
    }
    this.seedAmbient();
    this.updateTorches();
    if (ambient.door) this.setAura("__temple-door", ambient.door, { radius: 1.65, vertical: true, color: ambient.color });
    else this.removeAura("__temple-door");
    this.update(0);
  }

  private seedAmbient(): void {
    for (let index = 0; index < MAX.particles; index++) {
      const particle = this.particles[index];
      if (index >= this.budget.ambient) {
        if (particle.mode === 0) particle.active = false;
        continue;
      }
      particle.active = true;
      particle.mode = 0;
      particle.age = 0;
      particle.ox = this.random() * 8.2 - 4.1;
      particle.oy = this.random() * 4.7 + 0.12;
      particle.oz = this.random() * 10.0 - 6.0;
      particle.phase = this.random() * Math.PI * 2;
      particle.size = 0.035 + this.random() * 0.07;
      particle.radius = 0.07 + this.random() * 0.1;
      particle.r = this.ambientColor.r;
      particle.g = this.ambientColor.g;
      particle.b = this.ambientColor.b;
      particle.kind = this.stage === 5 || this.stage === 7 || this.stage === 9 ? 1 : 0;
      // Sparse, soft ground wisps use the same bounded batch, with very low opacity.
      if (index % (this.stage === 8 ? 5 : 12) === 0) {
        particle.kind = 3; particle.size = 1.15; particle.oy = 0.12 + this.random() * 0.35;
      }
    }
  }

  private updateTorches(): void {
    const count = Math.min(this.torchCount, this.budget.torches);
    for (let index = 0; index < count; index++) {
      const anchor = this.torchAnchors[index];
      for (let side = 0; side < 2; side++) {
        this.quaternion.setFromAxisAngle(this.up, side * Math.PI / 2);
        this.position.set(anchor.x, anchor.y + 0.38, anchor.z);
        this.scale.set(1, 1, 1);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.flameMesh.setMatrixAt(index * 2 + side, this.matrix);
      }
    }
    this.flameMesh.count = count * 2;
    this.flameMesh.instanceMatrix.needsUpdate = true;
    this.flameMesh.visible = count > 0;
  }

  /** Returns false if the beam budget is occupied or input is invalid. */
  setBeam(id: string, from: WorldPosition, to: WorldPosition, color: string | number = 0x7cdfff, active = true): boolean {
    if (this.disposed || !id || !this.validPosition(from) || !this.validPosition(to)) return false;
    if (!active) { this.removeBeam(id); return true; }
    let slot = this.beams.findIndex((beam, index) => index < this.budget.beams && beam.id === id);
    if (slot < 0) slot = this.beams.findIndex((beam, index) => index < this.budget.beams && !beam.active);
    if (slot < 0) return false;
    this.direction.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const length = this.direction.length();
    if (length < 0.01) { this.removeBeam(id); return false; }
    this.direction.multiplyScalar(1 / length);
    this.quaternion.setFromUnitVectors(this.up, this.direction);
    this.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    this.scale.set(1, length, 1);
    this.matrix.compose(this.position, this.quaternion, this.scale);
    this.beamCore.setMatrixAt(slot, this.matrix);
    this.beamHalo.setMatrixAt(slot, this.matrix);
    this.scratchColor.set(color);
    this.beamColors[slot * 3] = this.scratchColor.r;
    this.beamColors[slot * 3 + 1] = this.scratchColor.g;
    this.beamColors[slot * 3 + 2] = this.scratchColor.b;
    this.beamAlphas[slot] = 1;
    this.beams[slot].id = id;
    this.beams[slot].active = true;
    this.beamGeometry.getAttribute("aColor").needsUpdate = true;
    this.beamGeometry.getAttribute("aAlpha").needsUpdate = true;
    this.beamCore.instanceMatrix.needsUpdate = this.beamHalo.instanceMatrix.needsUpdate = true;
    return true;
  }

  removeBeam(id: string): void {
    if (this.disposed) return;
    for (let index = 0; index < MAX.beams; index++) {
      if (this.beams[index].id !== id) continue;
      this.beams[index].active = false;
      this.beams[index].id = "";
      this.beamAlphas[index] = 0;
      this.beamGeometry.getAttribute("aAlpha").needsUpdate = true;
    }
  }

  setAura(id: string, position: WorldPosition, options: VfxAuraOptions = {}): boolean {
    if (this.disposed || !id || !this.validPosition(position)) return false;
    if (options.active === false) { this.removeAura(id); return true; }
    let slot = this.rings.findIndex((ring, index) => index < this.budget.rings && ring.id === id);
    if (slot < 0) slot = this.rings.findIndex((ring, index) => index < this.budget.rings && !ring.active);
    if (slot < 0) return false;
    const ring = this.rings[slot];
    this.scratchColor.set(options.color ?? this.ambientColor);
    ring.active = true;
    ring.id = id;
    ring.age = 0;
    ring.life = Infinity;
    ring.x = position.x; ring.y = position.y; ring.z = position.z;
    ring.radius = Number.isFinite(options.radius) ? Math.max(0.08, Math.min(4, options.radius!)) : 0.65;
    ring.r = this.scratchColor.r; ring.g = this.scratchColor.g; ring.b = this.scratchColor.b;
    ring.vertical = options.vertical ?? false;
    ring.mode = 0;
    ring.phase = slot * 0.4;
    this.updateRings(0);
    return true;
  }

  removeAura(id: string): void {
    if (this.disposed) return;
    for (const ring of this.rings) if (ring.id === id) { ring.active = false; ring.id = ""; }
    this.updateRings(0);
  }

  /** Local feedback only. Authoritative inventory/puzzle state stays with the game. */
  emit(kind: VfxKind, position: WorldPosition, target?: WorldPosition): boolean {
    if (this.disposed || this.paused || !this.validPosition(position) || (target && !this.validPosition(target))) return false;
    if (this.elapsed < this.nextEmission[kind]) return false;
    this.nextEmission[kind] = this.elapsed + 0.08;
    const spec = VFX_EFFECTS[kind];
    this.scratchColor.set(spec.color);
    const factor = this.quality === "high" ? 1 : this.quality === "medium" ? 0.65 : 0.28;
    const count = Math.max(5, Math.floor(spec.particles * factor * (this.reducedMotion ? 0.2 : 1)));
    let spawned = 0;
    for (let index = this.budget.ambient; index < this.budget.particles && spawned < count; index++) {
      const particle = this.particles[index];
      if (particle.active) continue;
      particle.active = true;
      particle.mode = kind === "pickup" ? 2 : kind === "door" || kind === "transition" ? 3 : 1;
      particle.age = 0;
      particle.life = spec.duration * (0.75 + this.random() * 0.25);
      particle.ox = position.x; particle.oy = position.y; particle.oz = position.z;
      particle.phase = this.random() * Math.PI * 2;
      particle.radius = 0.12 + this.random() * (kind === "door" || kind === "transition" ? 1.35 : 0.6);
      const spread = kind === "success" ? 1.5 : kind === "failure" ? 0.45 : 0.85;
      particle.vx = Math.cos(particle.phase) * spread * (0.5 + this.random());
      particle.vy = 0.45 + this.random() * (kind === "success" ? 1.8 : 1.15);
      particle.vz = Math.sin(particle.phase) * spread * (0.5 + this.random());
      particle.tx = target?.x ?? position.x;
      particle.ty = target?.y ?? position.y + 1.4;
      particle.tz = target?.z ?? position.z;
      particle.r = this.scratchColor.r; particle.g = this.scratchColor.g; particle.b = this.scratchColor.b;
      particle.size = 0.06 + this.random() * 0.1;
      particle.kind = kind === "success" || kind === "pickup" ? 1 : 0;
      spawned++;
    }
    const ringCount = this.reducedMotion ? 1 : spec.rings;
    for (let layer = 0; layer < ringCount; layer++) {
      const slot = this.rings.findIndex((ring, index) => index < this.budget.rings && !ring.active);
      if (slot < 0) break;
      const ring = this.rings[slot];
      ring.active = true; ring.id = ""; ring.age = -layer * 0.12; ring.life = spec.duration;
      ring.x = position.x; ring.y = position.y; ring.z = position.z;
      ring.radius = kind === "door" || kind === "transition" ? 1.9 : kind === "success" ? 1.3 : 0.55;
      ring.r = this.scratchColor.r; ring.g = this.scratchColor.g; ring.b = this.scratchColor.b;
      ring.vertical = kind === "door" || kind === "transition";
      if (!ring.vertical) ring.y = Math.max(0.04, position.y + layer * 0.035);
      ring.mode = kind === "success" || kind === "door" || kind === "transition" ? 1 : 0;
      ring.phase = layer * 0.5;
    }
    this.update(0);
    return spawned > 0;
  }

  update(dt: number, _time?: number): void {
    if (this.disposed || this.paused) return;
    const delta = clampVfxDelta(dt);
    this.elapsed += delta;
    const motionTime = this.reducedMotion ? 0 : this.elapsed;
    this.beamCoreMaterial.uniforms.uTime.value = motionTime;
    this.beamHaloMaterial.uniforms.uTime.value = motionTime;
    this.flameMaterial.uniforms.uTime.value = motionTime;
    for (let index = 0; index < this.budget.particles; index++) {
      const particle = this.particles[index];
      if (!particle.active) { this.particleAlphas[index] = 0; continue; }
      if (particle.mode === 0) this.updateAmbientParticle(particle, index, motionTime);
      else {
        particle.age += delta;
        if (particle.age >= particle.life) { particle.active = false; this.particleAlphas[index] = 0; continue; }
        const progress = particle.age / particle.life;
        if (this.reducedMotion) {
          particle.x = particle.ox + Math.cos(particle.phase) * particle.radius;
          particle.y = particle.oy + 0.12 + particle.radius * 0.5;
          particle.z = particle.oz + Math.sin(particle.phase) * particle.radius;
        } else if (particle.mode === 2) {
          // Spiral upwards, then gather into the character's chest rather than the UI.
          const approach = Math.max(0, (progress - 0.44) / 0.56);
          const ease = approach * approach * (3 - 2 * approach);
          const radius = particle.radius * (1 - progress);
          const angle = particle.phase + progress * 15;
          particle.x = (particle.ox + Math.cos(angle) * radius) * (1 - ease) + particle.tx * ease;
          particle.y = (particle.oy + progress * 1.5) * (1 - ease) + particle.ty * ease;
          particle.z = (particle.oz + Math.sin(angle) * radius) * (1 - ease) + particle.tz * ease;
        } else if (particle.mode === 3) {
          const radius = particle.radius * (0.4 + progress * 1.3);
          const angle = particle.phase + progress * 7;
          particle.x = particle.ox + Math.cos(angle) * radius;
          particle.y = particle.oy + Math.sin(angle) * radius;
          particle.z = particle.oz + progress * 1.2;
        } else {
          particle.x = particle.ox + particle.vx * particle.age * (1 - progress * 0.35);
          particle.y = particle.oy + particle.vy * particle.age - particle.age * particle.age * 0.38;
          particle.z = particle.oz + particle.vz * particle.age * (1 - progress * 0.35);
        }
        this.particleAlphas[index] = Math.min(1, particle.age * 12) * (1 - progress) * (this.reducedMotion ? 0.48 : 0.95);
      }
      this.particlePositions[index * 3] = particle.x;
      this.particlePositions[index * 3 + 1] = particle.y;
      this.particlePositions[index * 3 + 2] = particle.z;
      this.particleColors[index * 3] = particle.r;
      this.particleColors[index * 3 + 1] = particle.g;
      this.particleColors[index * 3 + 2] = particle.b;
      this.particleSizes[index] = particle.size;
      this.particleKinds[index] = particle.kind;
    }
    this.particleGeometry.getAttribute("position").needsUpdate = true;
    this.particleGeometry.getAttribute("aColor").needsUpdate = true;
    this.particleGeometry.getAttribute("aAlpha").needsUpdate = true;
    this.particleGeometry.getAttribute("aSize").needsUpdate = true;
    this.particleGeometry.getAttribute("aKind").needsUpdate = true;
    this.updateRings(delta);
  }

  private updateAmbientParticle(particle: Particle, index: number, time: number): void {
    const drift = particle.kind === 3 ? 0.08 : 0.13;
    const wave = time * drift + particle.phase;
    particle.x = particle.ox + Math.sin(wave) * 0.32;
    particle.y = particle.oy + Math.sin(wave * 0.7) * 0.14;
    particle.z = particle.oz + Math.cos(wave * 0.8) * 0.28;
    let alpha = particle.kind === 3 ? 0.12 : 0.12 + Math.sin(wave * 1.4) * 0.055;
    if (!this.reducedMotion && particle.kind !== 3) {
      if (this.stage === 2) {
        particle.x += Math.sin(time * 0.24 + particle.phase) * 0.3;
        particle.y += Math.sin(time * 0.15 + particle.phase) * 0.4;
      }
      if (this.stage === 3) {
        particle.y = 0.2 + (particle.oy - time * 0.08 % 4.4 + 4.4) % 4.4;
        alpha *= 0.65;
      }
      if (this.stage === 4) particle.y = 0.25 + (particle.oy + time * 0.18) % 3.8;
      if (this.stage === 5) alpha *= 0.5 + Math.pow(Math.max(0, Math.sin(time * 0.3 + particle.phase)), 2);
      if (this.stage === 6) {
        particle.y = 0.4 + (particle.oy + time * 0.36) % 4.3;
        particle.r = 1; particle.g = 0.32; particle.b = 0.05;
      }
      if (this.stage === 7) {
        particle.y = 0.15 + (particle.oy + time * 0.1) % 4.8;
        alpha *= 1.4;
      }
      if (this.stage === 9) {
        particle.y = 0.2 + (particle.oy - time * 0.1 % 4.7 + 4.7) % 4.7;
        particle.x += Math.sin(time * 0.4 + particle.phase) * 0.3;
        alpha *= 1.2;
      }
      if (this.stage === 10) {
        const angle = particle.phase + time * 0.12;
        const radius = 1.4 + particle.radius * 11;
        particle.x = Math.cos(angle) * radius;
        particle.z = -3 + Math.sin(angle) * radius;
        alpha *= 1.5;
      }
      // Visible sparks above physical torch sockets; no additional particle objects.
      if (this.torchCount > 0 && index < Math.min(this.torchCount, this.budget.torches) * 5) {
        const anchor = this.torchAnchors[Math.floor(index / 5)];
        const rise = (time * 0.55 + particle.phase / 6.28) % 1;
        particle.x = anchor.x + Math.sin(wave * 5) * rise * 0.11;
        particle.y = anchor.y + rise * 1.1;
        particle.z = anchor.z + Math.cos(wave * 5) * rise * 0.11;
        particle.r = 1; particle.g = 0.38; particle.b = 0.06;
        alpha = (1 - rise) * 0.42;
      }
    }
    this.particleAlphas[index] = alpha * (this.reducedMotion ? 0.55 : 1);
  }

  private updateRings(dt: number): void {
    for (let index = 0; index < this.budget.rings; index++) {
      const ring = this.rings[index];
      if (!ring.active) { this.ringAlphas[index] = 0; continue; }
      ring.age += dt;
      if (ring.age >= ring.life) { ring.active = false; ring.id = ""; this.ringAlphas[index] = 0; continue; }
      const persistent = ring.life === Infinity;
      const progress = persistent ? 0 : Math.max(0, ring.age / ring.life);
      const radius = ring.radius * (persistent || this.reducedMotion ? 1 : 0.2 + progress * 1.2);
      this.matrix.makeRotationX(ring.vertical ? 0 : -Math.PI / 2);
      this.matrix.scale(this.scale.set(radius, radius, radius));
      this.matrix.setPosition(ring.x, ring.y, ring.z);
      this.ringMesh.setMatrixAt(index, this.matrix);
      this.ringColors[index * 3] = ring.r;
      this.ringColors[index * 3 + 1] = ring.g;
      this.ringColors[index * 3 + 2] = ring.b;
      this.ringPhases[index] = ring.phase + (this.reducedMotion ? 0 : this.elapsed * (persistent ? 0.12 : 0.65));
      this.ringModes[index] = ring.mode;
      this.ringAlphas[index] = ring.age < 0 ? 0 : persistent ? 0.26 : (1 - progress) * 0.78;
      if (this.reducedMotion) this.ringAlphas[index] *= 0.55;
    }
    this.ringMesh.instanceMatrix.needsUpdate = true;
    this.ringGeometry.getAttribute("aColor").needsUpdate = true;
    this.ringGeometry.getAttribute("aAlpha").needsUpdate = true;
    this.ringGeometry.getAttribute("aPhase").needsUpdate = true;
    this.ringGeometry.getAttribute("aMode").needsUpdate = true;
  }

  /** Clears transient and owner-set effects. Ambient styling survives scene reset. */
  clear(): void {
    if (this.disposed) return;
    for (const particle of this.particles) particle.active = false;
    for (const ring of this.rings) { ring.active = false; ring.id = ""; }
    for (const beam of this.beams) { beam.active = false; beam.id = ""; }
    this.particleAlphas.fill(0);
    this.ringAlphas.fill(0);
    this.beamAlphas.fill(0);
    this.elapsed = 0;
    for (const kind of Object.keys(this.nextEmission) as VfxKind[]) this.nextEmission[kind] = 0;
    this.particleGeometry.getAttribute("aAlpha").needsUpdate = true;
    this.ringGeometry.getAttribute("aAlpha").needsUpdate = true;
    this.beamGeometry.getAttribute("aAlpha").needsUpdate = true;
  }

  stats(): {
    quality: VfxQuality; reducedMotion: boolean; paused: boolean; disposed: boolean;
    particles: number; transientParticles: number; rings: number; beams: number; torches: number;
    elapsed: number; budget: VfxBudget; drawCallCeiling: number;
  } {
    let particles = 0, transientParticles = 0, rings = 0, beams = 0;
    if (!this.disposed) {
      for (let index = 0; index < this.budget.particles; index++) {
        if (!this.particles[index].active) continue;
        particles++;
        if (this.particles[index].mode !== 0) transientParticles++;
      }
      for (let index = 0; index < this.budget.rings; index++) if (this.rings[index].active) rings++;
      for (let index = 0; index < this.budget.beams; index++) if (this.beams[index].active) beams++;
    }
    return {
      quality: this.quality, reducedMotion: this.reducedMotion, paused: this.paused, disposed: this.disposed,
      particles, transientParticles, rings, beams, torches: this.disposed ? 0 : Math.min(this.torchCount, this.budget.torches),
      elapsed: this.elapsed, budget: this.budget, drawCallCeiling: this.disposed ? 0 : 5,
    };
  }

  /** Renderer ownership remains with the caller; only this group's resources are freed. */
  dispose(): void {
    if (this.disposed) return;
    this.clear();
    this.disposed = true;
    this.group.removeFromParent();
    this.group.clear();
    this.particleGeometry.dispose();
    this.ringGeometry.dispose();
    this.beamGeometry.dispose();
    this.flameGeometry.dispose();
    this.particleMaterial.dispose();
    this.ringMaterial.dispose();
    this.beamCoreMaterial.dispose();
    this.beamHaloMaterial.dispose();
    this.flameMaterial.dispose();
    this.ringMesh.dispose();
    this.beamCore.dispose();
    this.beamHalo.dispose();
    this.flameMesh.dispose();
  }
}
