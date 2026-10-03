import assert from "node:assert/strict";
import { test } from "node:test";
import { TEMPLE_LEVELS } from "./levels.ts";
import { DECORATION_FOOTPRINTS, getDecorationCollision, getTempleSpatialLevel, TEMPLE_SPATIAL_LEVELS } from "./spatial-levels.ts";
import type { TemplePosition, TempleSpatialLevel } from "./spatial-levels.ts";
import { canStand, findGroundPath } from "./three/navigation.ts";

const PLAYER_RADIUS = 0.38;

function traversable(level: TempleSpatialLevel, x: number, z: number): boolean {
  if (Math.abs(x) > level.size.width / 2 - PLAYER_RADIUS || Math.abs(z) > level.size.depth / 2 - PLAYER_RADIUS) return false;
  return !level.collisions.some((box) => x > box.minX - PLAYER_RADIUS && x < box.maxX + PLAYER_RADIUS && z > box.minZ - PLAYER_RADIUS && z < box.maxZ + PLAYER_RADIUS);
}

function reachableFloor(level: TempleSpatialLevel): Set<string> {
  const step = 0.5;
  const start = [Math.round(level.spawn[0] / step), Math.round(level.spawn[2] / step)];
  const queue = [start];
  const visited = new Set<string>();
  for (let index = 0; index < queue.length; index++) {
    const [x, z] = queue[index];
    const key = `${x},${z}`;
    if (visited.has(key) || !traversable(level, x * step, z * step)) continue;
    visited.add(key);
    queue.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
  }
  return visited;
}

test("十个三维关卡具有不同建筑主题，所有游戏锚点在同一可行走平面", () => {
  assert.equal(TEMPLE_SPATIAL_LEVELS.length, 10);
  assert.equal(new Set(TEMPLE_SPATIAL_LEVELS.map((level) => level.theme)).size, 10);
  assert.equal(new Set(TEMPLE_SPATIAL_LEVELS.map((level) => level.palette.accent)).size, 10);
  for (const spatial of TEMPLE_SPATIAL_LEVELS) {
    const puzzle = TEMPLE_LEVELS[spatial.levelId - 1];
    assert.deepEqual(Object.keys(spatial.hotspots).sort(), puzzle.hotspots.map((entry) => entry.id).sort());
    assert.equal(getTempleSpatialLevel(spatial.levelId), spatial);
    const anchors = [spatial.spawn, spatial.exit, spatial.mechanism, ...Object.values(spatial.hotspots)];
    for (const [x, y, z] of anchors) {
      assert.equal(y, 0, "禁止高处拾取或垂直过门");
      assert.ok(Number.isFinite(x) && Number.isFinite(z));
      assert.ok(Math.abs(x) < spatial.size.width / 2 && Math.abs(z) < spatial.size.depth / 2, "实体锚点须在房间里");
    }
    assert.ok(traversable(spatial, spatial.spawn[0], spatial.spawn[2]));
    assert.ok(traversable(spatial, spatial.exit[0], spatial.exit[2]));
    for (const box of spatial.collisions) {
      assert.ok(box.maxX > box.minX && box.maxZ > box.minZ);
      assert.ok(Math.max(Math.abs(box.minX), Math.abs(box.maxX)) < spatial.size.width / 2);
      assert.ok(Math.max(Math.abs(box.minZ), Math.abs(box.maxZ)) < spatial.size.depth / 2);
    }
  }
  assert.throws(() => getTempleSpatialLevel(0));
});

test("考虑人物半径的平面洪泛可抵达十层全部关键和可选交互点", () => {
  for (const spatial of TEMPLE_SPATIAL_LEVELS) {
    const visited = reachableFloor(spatial);
    const anchors: [string, TemplePosition][] = [["exit", spatial.exit], ["mechanism", spatial.mechanism], ...Object.entries(spatial.hotspots)];
    for (const [id, point] of anchors) {
      const approach: TemplePosition = id === "exit" ? point : [point[0], 0, point[2] + 1.25];
      assert.ok(traversable(spatial, approach[0], approach[2]), `第${spatial.levelId}层${id}前方交互站位被挡住`);
      const reachable = [...visited].some((key) => {
        const [x, z] = key.split(",").map(Number);
        return Math.hypot(x * 0.5 - approach[0], z * 0.5 - approach[2]) < 0.48;
      });
      assert.ok(reachable, `第${spatial.levelId}层${id}被碰撞阻隔`);
    }
    for (let z = spatial.exit[2]; z <= spatial.spawn[2]; z += 0.25) {
      assert.ok(traversable(spatial, -1.55, z) && traversable(spatial, 1.55, z), "中央装置两侧必须留出完整绕行线路");
    }
  }
});

test("所有局部灯有对应可见灯源，装饰与碰撞使用稳定引用", () => {
  for (const spatial of TEMPLE_SPATIAL_LEVELS) {
    assert.equal(new Set(spatial.emitters.map((entry) => entry.id)).size, spatial.emitters.length);
    assert.equal(new Set(spatial.emitters.map((entry) => entry.emitterId)).size, spatial.emitters.length);
    for (const emitter of spatial.emitters) {
      assert.ok(emitter.emitterId.length > 0);
      assert.ok(emitter.intensity > 0 && emitter.range > 0);
      assert.match(emitter.color, /^#[0-9a-f]{6}$/i);
      assert.ok(Math.abs(emitter.position[0]) < spatial.size.width / 2 && Math.abs(emitter.position[2]) < spatial.size.depth / 2);
      assert.ok(emitter.position[1] > 0 && emitter.position[1] < spatial.size.height, "灯源可以高于行走平面，但必须在室内");
    }
    for (const decoration of spatial.decorations) {
      assert.equal(decoration.position[1], 0, "装饰放在平地，不能引入行走高度");
      assert.ok(decoration.scale.every((component) => component > 0));
      assert.ok(spatial.collisions.some((box) => box.id === decoration.id), "非行走装饰须有独立简化碰撞");
    }
    assert.ok(spatial.collisions.some((box) => box.id === "mechanism-body"));
    for (const [id, [x, , z]] of Object.entries(spatial.hotspots)) {
      const central = Math.abs(x) < 1 && Math.abs(z + 2.8) < 1;
      assert.ok(central || spatial.collisions.some((box) => box.id === `hotspot-${id}`), "所有独立交互实体须有明确碰撞");
      assert.equal(traversable(spatial, x, z), false, "人物不能穿过物件实体");
    }
  }
});

test("书架碰撞覆盖真实2.4×0.76模型经缩放旋转后的四角，角色不能穿过两端", () => {
  assert.deepEqual(DECORATION_FOOTPRINTS.bookshelf, [2.4, 0.76]);
  const room = getTempleSpatialLevel(6);
  const shelf = room.decorations.find(decoration => decoration.kind === "bookshelf")!;
  const collider = room.collisions.find(box => box.id === shelf.id)!;
  // Transform the known authored asset corners independently of collision code.
  for (const x of [-1.2, 1.2]) for (const z of [-0.38, 0.38]) {
    const sx = x * shelf.scale[0], sz = z * shelf.scale[2];
    const worldX = shelf.position[0] + sx * Math.cos(shelf.rotation) + sz * Math.sin(shelf.rotation);
    const worldZ = shelf.position[2] - sx * Math.sin(shelf.rotation) + sz * Math.cos(shelf.rotation);
    assert.ok(worldX >= collider.minX - 1e-9 && worldX <= collider.maxX + 1e-9);
    assert.ok(worldZ >= collider.minZ - 1e-9 && worldZ <= collider.maxZ + 1e-9);
  }
  const nav = { width: room.size.width, depth: room.size.depth, obstacles: room.collisions };
  // The former +/-0.45 m collider allowed this solid shelf end to be entered.
  assert.equal(canStand(nav, { x: shelf.position[0] + 1.1, z: shelf.position[2] - 0.3 }), false);
  const unrotated = getDecorationCollision({ ...shelf, rotation: 0 });
  const quarterTurn = getDecorationCollision({ ...shelf, rotation: Math.PI / 2 });
  assert.ok(Math.abs((unrotated.maxX - unrotated.minX) - 2.88) < 1e-9);
  assert.ok(Math.abs((unrotated.maxZ - unrotated.minZ) - 0.76) < 1e-9);
  assert.ok(Math.abs((quarterTurn.maxX - quarterTurn.minX) - 0.76) < 1e-9);
  assert.ok(Math.abs((quarterTurn.maxZ - quarterTurn.minZ) - 2.88) < 1e-9);
});

test("实际navigation能绕真实装饰抵达十关全部交互接近点", () => {
  for (const room of TEMPLE_SPATIAL_LEVELS) {
    const nav = { width: room.size.width, depth: room.size.depth, obstacles: room.collisions };
    const anchors: [string, TemplePosition][] = [["@exit", room.exit], ["@mechanism", room.mechanism], ...Object.entries(room.hotspots)];
    for (const [id, [x, , z]] of anchors) {
      const target = { x, z: z + (id === "@exit" ? 1.7 : 1.25) };
      assert.ok(canStand(nav, target), `第${room.levelId}关 ${id} 实际接近点被装饰挡住`);
      const route = findGroundPath(nav, { x: room.spawn[0], z: room.spawn[2] }, target);
      assert.ok(route.length, `第${room.levelId}关 ${id} 实际寻路没有路线`);
      assert.ok(route.every(point => canStand(nav, point)));
      assert.ok(Math.hypot(route.at(-1)!.x - target.x, route.at(-1)!.z - target.z) < 0.45);
    }
  }
});
