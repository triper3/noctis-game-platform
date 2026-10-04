import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { advanceGroundWaypoint, canStand, findGroundPath, moveOnGround } from './navigation.ts';

test('movement stays inside the ground room and cannot tunnel through a solid pillar', () => {
  const room = { width: 12, depth: 12, obstacles: [{ minX: -0.8, maxX: 0.8, minZ: -1.2, maxZ: 1.2 }] };
  assert.equal(canStand(room, { x: 0, z: 0 }), false);
  const moved = moveOnGround(room, { x: -3, z: 0 }, 8, 0);
  assert.ok(moved.x < -1.1 && canStand(room, moved));
  assert.ok(moveOnGround(room, { x: 3, z: 3 }, 100, 100).x < 6);
  assert.equal(canStand(room, { x: NaN, z: 0 }), false);
});

test('click navigation finds a real flat route around an obstacle and refuses a sealed destination', () => {
  const room = { width: 12, depth: 12, obstacles: [{ minX: -0.8, maxX: 0.8, minZ: -1.2, maxZ: 1.2 }] };
  const path = findGroundPath(room, { x: -3, z: 0 }, { x: 3, z: 0 });
  assert.ok(path.length > 10);
  assert.ok(path.every(p => canStand(room, p)));
  assert.ok(path.some(p => Math.abs(p.z) > 1.5));
  const sealed = { ...room, obstacles: [{ minX: -0.4, maxX: 0.4, minZ: -6, maxZ: 6 }] };
  assert.equal(findGroundPath(sealed, { x: -3, z: 0 }, { x: 3, z: 0 }).length, 0);
});

test('guided approach actually walks the final centimetres to its validated endpoint', () => {
  const room = { width: 16, depth: 18, obstacles: [{ minX: -0.65, maxX: 0.65, minZ: -3.3, maxZ: -2.3 }] };
  // Room-2 mechanism approach: the former 8 cm tolerance stopped at z=-1.97,
  // although the A* cell with clear sight lies at z=-2.025.
  const from = { x: 1.22, z: -1.97 }, endpoint = { x: 1.225, z: -2.025 };
  assert.ok(Math.hypot(endpoint.x - from.x, endpoint.z - from.z) < 0.08);
  const first = advanceGroundWaypoint(room, from, endpoint, 0.02);
  assert.equal(first.reached, false);
  assert.ok(Math.hypot(first.position.x - from.x, first.position.z - from.z) <= 0.020001);
  const arrival = advanceGroundWaypoint(room, first.position, endpoint, 0.05);
  assert.equal(arrival.reached, true);
  assert.equal(arrival.blocked, false);
  assert.ok(canStand(room, arrival.position));
  assert.ok(Math.hypot(arrival.position.x - endpoint.x, arrival.position.z - endpoint.z) < 1e-6);
});

test('a blocked guided waypoint reports the obstruction instead of skipping it or teleporting', () => {
  const room = { width: 12, depth: 12, obstacles: [{ minX: -0.65, maxX: 0.65, minZ: -1, maxZ: 1 }] };
  const from = { x: -1, z: 0 }, endpoint = { x: 1, z: 0 };
  const waiting = advanceGroundWaypoint(room, from, endpoint, 0);
  assert.equal(waiting.reached, false);
  assert.equal(waiting.blocked, false);
  const obstructed = advanceGroundWaypoint(room, from, endpoint, 0.2);
  assert.deepEqual(obstructed.position, from);
  assert.equal(obstructed.reached, false);
  assert.equal(obstructed.blocked, true);
});
