import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH, acceleratedRaycast, disposeBoundsTree } from 'three-mesh-bvh';

/** Two actual indexed stone blocks in one material batch: one near, one far.
 * The world transform also exercises BVH local/world distance conversion. */
function staticStoneFixture() {
  const blocks = [3, 6].map(z => new THREE.BoxGeometry(2, 2, 1).translate(0, 0, -z));
  const geometry = mergeGeometries(blocks, false)!;
  blocks.forEach(block => block.dispose());
  const material = new THREE.MeshBasicMaterial();
  const native = new THREE.Mesh(geometry.clone(), material);
  const accelerated = new THREE.Mesh(geometry, material);
  for (const mesh of [native, accelerated]) {
    mesh.position.set(2, 1.1, -0.5);
    mesh.rotation.y = 0.31;
    mesh.scale.set(1.2, 0.8, 1.5);
    mesh.updateMatrixWorld(true);
  }
  accelerated.geometry.boundsTree = new MeshBVH(accelerated.geometry, { targetLeafSize: 16 });
  accelerated.raycast = acceleratedRaycast;
  const raycaster = new THREE.Raycaster(
    accelerated.localToWorld(new THREE.Vector3()),
    new THREE.Vector3(0, 0, -1).transformDirection(accelerated.matrixWorld),
    0.05,
    20,
  );
  raycaster.firstHitOnly = true;
  const release = () => {
    disposeBoundsTree.call(accelerated.geometry);
    accelerated.geometry.dispose();
    native.geometry.dispose();
    material.dispose();
  };
  return { native, accelerated, raycaster, release };
}

function assertSameNearestHit(raycaster: THREE.Raycaster, native: THREE.Mesh, accelerated: THREE.Mesh) {
  const expected = raycaster.intersectObject(native, false)[0];
  const actual = raycaster.intersectObject(accelerated, false)[0];
  assert.ok(expected && actual, 'both paths must return a physical surface');
  assert.ok(Math.abs(actual.distance - expected.distance) < 1e-6);
  assert.ok(actual.point.distanceTo(expected.point) < 1e-6);
  return actual;
}

test('local BVH returns the same nearest stone surface as native raycasting after world transforms', () => {
  const fixture = staticStoneFixture();
  try {
    const hit = assertSameNearestHit(fixture.raycaster, fixture.native, fixture.accelerated);
    assert.ok(Math.abs(hit.distance - 3.75) < 1e-6, 'front block is 2.5 local units away at 1.5 world scale');
    assert.equal(fixture.raycaster.intersectObject(fixture.accelerated, false).length, 1);
  } finally { fixture.release(); }
});

test('BVH preserves interaction far limits and skips a near block excluded by the near limit', () => {
  const fixture = staticStoneFixture();
  try {
    fixture.raycaster.far = 3.7;
    assert.deepEqual(fixture.raycaster.intersectObject(fixture.native, false), []);
    assert.deepEqual(fixture.raycaster.intersectObject(fixture.accelerated, false), []);
    fixture.raycaster.far = 3.8;
    assertSameNearestHit(fixture.raycaster, fixture.native, fixture.accelerated);
    fixture.raycaster.near = 5.4;
    fixture.raycaster.far = 9;
    const second = assertSameNearestHit(fixture.raycaster, fixture.native, fixture.accelerated);
    assert.ok(Math.abs(second.distance - 8.25) < 1e-6, 'second block becomes the nearest allowed surface');
  } finally { fixture.release(); }
});

test('BVH and native casting both miss when the eye ray points away from the stone batch', () => {
  const fixture = staticStoneFixture();
  try {
    fixture.raycaster.ray.direction.set(0, 1, 0);
    assert.deepEqual(fixture.raycaster.intersectObject(fixture.native, false), []);
    assert.deepEqual(fixture.raycaster.intersectObject(fixture.accelerated, false), []);
  } finally { fixture.release(); }
});

test('releasing a local BVH leaves global raycasting and unrelated mesh geometry intact', () => {
  const globalRaycast = THREE.Mesh.prototype.raycast;
  const fixture = staticStoneFixture();
  const unrelatedGeometry = new THREE.BoxGeometry(1, 1, 1);
  const unrelatedMaterial = new THREE.MeshBasicMaterial();
  const unrelated = new THREE.Mesh(unrelatedGeometry, unrelatedMaterial);
  unrelated.position.z = -2;
  unrelated.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 0, -1), 0.05, 3);
  const before = raycaster.intersectObject(unrelated, false)[0].distance;
  try {
    assert.ok(fixture.accelerated.geometry.boundsTree);
    disposeBoundsTree.call(fixture.accelerated.geometry);
    assert.equal(fixture.accelerated.geometry.boundsTree, null);
    assert.equal(THREE.Mesh.prototype.raycast, globalRaycast);
    assert.equal(unrelated.raycast, globalRaycast);
    assert.equal(unrelatedGeometry.boundsTree, undefined);
    assert.equal(raycaster.intersectObject(unrelated, false)[0].distance, before);
    assertSameNearestHit(fixture.raycaster, fixture.native, fixture.accelerated);
  } finally {
    fixture.release();
    unrelatedGeometry.dispose();
    unrelatedMaterial.dispose();
  }
});
