import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { canStand, findGroundPath, moveOnGround } from './navigation.ts';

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
