import assert from "node:assert/strict";
import { test } from "node:test";
import { Group, Scene } from "three";
import type { BufferGeometry, Points, InstancedMesh, ShaderMaterial } from "three";
import { clampVfxDelta, getVfxBudget, TempleVfx, VFX_EFFECTS } from "./vfx.ts";
import type { VfxKind, VfxQuality } from "./vfx.ts";

const origin = { x: 0, y: 1, z: -2 };
const target = { x: 1.5, y: 1.1, z: 1.5 };

function advance(vfx: TempleVfx, seconds: number): void {
  for (let index = 0; index < Math.ceil(seconds / 0.025); index++) vfx.update(0.025);
}

function points(vfx: TempleVfx): Points<BufferGeometry, ShaderMaterial> {
  return vfx.group.getObjectByName("pooled-temple-sparks") as Points<BufferGeometry, ShaderMaterial>;
}

test("quality and reduced-motion budgets cap active particles, ring instances, beams and torches", () => {
  let previous = 0;
  for (const quality of ["low", "medium", "high"] as VfxQuality[]) {
    const normal = getVfxBudget(quality);
    const reduced = getVfxBudget(quality, true);
    assert.ok(normal.particles > previous);
    assert.ok(normal.ambient < normal.particles);
    assert.ok(reduced.ambient < normal.ambient);
    assert.ok(reduced.pointSize <= 32);
    assert.equal(reduced.particles, normal.particles);
    assert.ok(Object.isFrozen(normal));
    assert.ok(Object.isFrozen(reduced));
    previous = normal.particles;
  }
  assert.equal(previous, 1440);
});

test("frame suspension and malformed delta never fast-forward effect lifetimes", () => {
  assert.equal(clampVfxDelta(-1), 0);
  assert.equal(clampVfxDelta(NaN), 0);
  assert.equal(clampVfxDelta(Infinity), 0);
  assert.equal(clampVfxDelta(5), 0.05);
  assert.equal(clampVfxDelta(1 / 60), 1 / 60);
  const scene = new Scene();
  const vfx = new TempleVfx(scene);
  assert.ok(vfx.emit("success", origin));
  vfx.update(50);
  assert.equal(vfx.stats().elapsed, 0.05);
  assert.ok(vfx.stats().transientParticles > 0);
  vfx.dispose();
});

test("burst lifetime drains pooled objects and scene reset never mutates unrelated scene content", () => {
  const scene = new Scene();
  const unrelated = new Group();
  scene.add(unrelated);
  const vfx = new TempleVfx(scene);
  assert.equal(vfx.group.children.length, 5);
  assert.equal(vfx.stats().particles, getVfxBudget("medium").ambient);
  assert.ok(vfx.emit("pickup", origin, target));
  assert.ok(vfx.stats().transientParticles > 0);
  assert.ok(vfx.stats().rings > 0);
  advance(vfx, 3.5);
  assert.equal(vfx.stats().transientParticles, 0);
  assert.equal(vfx.stats().rings, 0);
  assert.equal(vfx.stats().particles, getVfxBudget("medium").ambient);
  assert.equal(vfx.group.children.length, 5);
  vfx.clear();
  assert.equal(vfx.stats().particles, 0);
  assert.equal(vfx.stats().rings, 0);
  assert.equal(scene.children.includes(unrelated), true);
  vfx.dispose();
});

test("rapid overlapping effects use fixed batches and never exceed the quality hard cap", () => {
  const kinds = Object.keys(VFX_EFFECTS) as VfxKind[];
  const scene = new Scene();
  const vfx = new TempleVfx(scene, { quality: "low" });
  let rejected = 0;
  for (let index = 0; index < 180; index++) {
    for (const kind of kinds) if (!vfx.emit(kind, origin, target)) rejected++;
    vfx.update(0.01);
    const stats = vfx.stats();
    assert.ok(stats.particles <= stats.budget.particles);
    assert.ok(stats.rings <= stats.budget.rings);
  }
  assert.ok(rejected > 0, "rapid duplicate events are suppressed rather than spawning unlimited effects");
  assert.equal(vfx.group.children.length, 5);
  assert.equal(vfx.stats().drawCallCeiling, 5);
  advance(vfx, 4);
  assert.equal(vfx.stats().transientParticles, 0);
  vfx.dispose();
});

test("pause freezes age, uniforms and world coordinates; effects cannot be queued while paused", () => {
  const vfx = new TempleVfx(new Scene());
  vfx.emit("pickup", origin, target);
  vfx.update(0.05);
  const geometry = points(vfx).geometry;
  const positions = Array.from(geometry.getAttribute("position").array);
  const elapsed = vfx.stats().elapsed;
  const counts = vfx.stats().transientParticles;
  vfx.setPaused(true);
  advance(vfx, 3);
  assert.equal(vfx.stats().elapsed, elapsed);
  assert.equal(vfx.stats().transientParticles, counts);
  assert.deepEqual(Array.from(geometry.getAttribute("position").array), positions);
  assert.equal(vfx.emit("success", origin), false);
  vfx.setPaused(false);
  advance(vfx, 3);
  assert.equal(vfx.stats().transientParticles, 0);
  vfx.dispose();
});

test("reduced motion holds world positions and rune phase steady while feedback slowly fades", () => {
  const vfx = new TempleVfx(new Scene(), { reducedMotion: true, quality: "high" });
  vfx.emit("pickup", origin, target);
  vfx.update(0.05);
  const geometry = points(vfx).geometry;
  const first = Array.from(geometry.getAttribute("position").array);
  const rings = vfx.group.getObjectByName("pooled-sigil-seals") as InstancedMesh;
  const phases = Array.from(rings.geometry.getAttribute("aPhase").array);
  const core = vfx.group.getObjectByName("energy-beam-core") as InstancedMesh;
  vfx.update(0.05);
  assert.deepEqual(Array.from(geometry.getAttribute("position").array), first);
  assert.deepEqual(Array.from(rings.geometry.getAttribute("aPhase").array), phases);
  assert.equal((core.material as ShaderMaterial).uniforms.uMotion.value, 0);
  assert.equal(vfx.stats().rings, 1);
  assert.ok(vfx.stats().transientParticles < VFX_EFFECTS.pickup.particles);
  advance(vfx, 2);
  assert.equal(vfx.stats().transientParticles, 0);
  vfx.dispose();
});

test("beam ownership, zero-length rejection and reusable aura slots obey scene budgets", () => {
  const vfx = new TempleVfx(new Scene(), { quality: "low" });
  assert.equal(vfx.setBeam("bad", origin, origin), false);
  assert.equal(vfx.setBeam("bad", { x: NaN, y: 0, z: 0 }, target), false);
  assert.equal(vfx.stats().beams, 0);
  assert.equal(vfx.setBeam("A", origin, target), true);
  assert.equal(vfx.setBeam("B", target, origin), true);
  assert.equal(vfx.setBeam("C", origin, target), false);
  assert.equal(vfx.setBeam("A", target, origin), true, "updating a named beam reuses its existing slot");
  assert.equal(vfx.stats().beams, 2);
  vfx.removeBeam("A");
  assert.equal(vfx.setBeam("C", origin, target), true);
  for (let index = 0; index < 6; index++) assert.equal(vfx.setAura(`A${index}`, origin), true);
  assert.equal(vfx.setAura("extra", origin), false);
  assert.equal(vfx.setAura("A0", target, { radius: 0.6, vertical: true }), true);
  vfx.removeAura("A1");
  assert.equal(vfx.setAura("extra", origin), true);
  advance(vfx, 5);
  assert.equal(vfx.stats().rings, 6, "owner-set auras persist until removed or reset");
  vfx.dispose();
});

test("lowering quality discards excess effects and applies the visible instance/point limits", () => {
  const vfx = new TempleVfx(new Scene(), { quality: "high" });
  vfx.setAmbient({ color: "#ffdca1", stage: 6, torches: Array.from({ length: 8 }, (_, index) => ({ x: index, y: 1, z: -2 })) });
  for (let index = 0; index < 6; index++) vfx.setBeam(`B${index}`, origin, target);
  for (let index = 0; index < 18; index++) vfx.setAura(`A${index}`, origin);
  vfx.emit("transition", origin);
  assert.equal(vfx.stats().torches, 6);
  vfx.setOptions({ quality: "low", reducedMotion: true });
  const stats = vfx.stats();
  assert.ok(stats.particles <= 320);
  assert.equal(stats.beams, 2);
  assert.equal(stats.rings, 6);
  assert.equal(stats.torches, 2);
  assert.equal(points(vfx).geometry.drawRange.count, 320);
  assert.equal(points(vfx).material.uniforms.uMaxSize.value, 32);
  assert.equal((vfx.group.getObjectByName("crossed-torch-flames") as InstancedMesh).count, 4);
  assert.equal(vfx.group.children.length, 5);
  vfx.dispose();
});

test("dispose frees each unique resource once and later events cannot resurrect a detached group", () => {
  const scene = new Scene();
  const unrelated = new Group();
  scene.add(unrelated);
  const vfx = new TempleVfx(scene);
  vfx.emit("door", origin);
  const counts = new Map<object, number>();
  const owned = new Set<object>();
  for (const object of vfx.group.children as (Points | InstancedMesh)[]) {
    owned.add(object.geometry);
    if (Array.isArray(object.material)) for (const material of object.material) owned.add(material);
    else owned.add(object.material);
  }
  for (const resource of owned) {
    counts.set(resource, 0);
    (resource as BufferGeometry).addEventListener("dispose", () => counts.set(resource, (counts.get(resource) ?? 0) + 1));
  }
  vfx.dispose();
  vfx.dispose();
  vfx.clear();
  vfx.setAmbient({ color: 0xffcc44, stage: 10, door: origin });
  vfx.update(0.05);
  assert.equal(vfx.emit("success", origin), false);
  assert.equal(vfx.setAura("dead", origin), false);
  assert.equal(vfx.setBeam("dead", origin, target), false);
  assert.deepEqual([...counts.values()], Array.from({ length: 9 }, () => 1));
  assert.deepEqual(scene.children, [unrelated]);
  assert.equal(vfx.group.children.length, 0);
  assert.equal(vfx.stats().particles, 0);
  assert.equal(vfx.stats().drawCallCeiling, 0);
});
