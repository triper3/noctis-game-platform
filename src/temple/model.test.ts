import assert from "node:assert/strict";
import { test } from "node:test";
import { getLegacyTempleLevel, TEMPLE_LEVELS } from "./levels.ts";
import type { TempleLevel } from "./levels.ts";
import {
  createTempleSave,
  dispatchTempleAction,
  getCompletedCount,
  getInventory,
  getLevelState,
  getSceneInteractionStatus,
  getSceneProgress,
  getUnlockedLevel,
  isAdventureComplete,
  loadTempleSave,
  parseTempleSave,
  saveTempleSave,
  TEMPLE_BACKUP_KEY,
  TEMPLE_RECOVERY_KEY,
  TEMPLE_SAVE_KEY,
} from "./model.ts";
import type { TempleAction, TempleSave, TempleStorage } from "./model.ts";

class MemoryStorage implements TempleStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

function act(save: TempleSave, action: TempleAction): TempleSave {
  const result = dispatchTempleAction(save, action);
  assert.equal(result.ok, true, `${JSON.stringify(action)}: ${result.message}`);
  return result.save;
}

function acquireRequired(save: TempleSave, level: TempleLevel): TempleSave {
  for (const hotspot of level.hotspots) {
    save = act(save, { type: "inspect", hotspotId: hotspot.id });
    for (const stepId of hotspot.requiredSteps ?? []) {
      const step = level.sceneInteractions.find((entry) => entry.id === stepId)!;
      for (const earlier of step.requires.steps ?? []) {
        if (!getLevelState(save).sceneSteps.includes(earlier)) save = act(save, { type: "interact", interactionId: earlier });
      }
      save = act(save, { type: "interact", interactionId: stepId });
    }
    if (hotspot.item)
      save = act(save, { type: "collect", hotspotId: hotspot.id });
  }
  return save;
}

function reachMechanism(save: TempleSave, level: TempleLevel, target: string[]): TempleSave {
  switch (level.mechanism.kind) {
    case "key": break;
    case "sequence": {
      const current = getLevelState(save).mechanism;
      if (!current.every((entry, index) => target[index] === entry)) save = act(save, { type: "clearMechanism" });
      for (const controlId of target.slice(getLevelState(save).mechanism.length))
        save = act(save, { type: "operate", controlId });
      break;
    }
    case "selection":
      for (const control of level.mechanism.controls) {
        if (getLevelState(save).mechanism.includes(control.id) !== target.includes(control.id)) save = act(save, { type: "operate", controlId: control.id });
      }
      break;
    case "dials":
    case "arrangement":
      for (let index = 0; index < level.mechanism.controls.length; index++) {
        const control = level.mechanism.controls[index];
        let turns = 0;
        while (getLevelState(save).mechanism[index] !== target[index]) {
          assert.ok(turns++ < (control.options?.length ?? 0), "转盘必须在有限次操作内达到目标");
          save = act(save, { type: "operate", controlId: control.id });
        }
      }
      break;
    case "toggle": {
      save = act(save, { type: "clearMechanism" });
      const queue: { state: TempleSave; path: string[] }[] = [{ state: save, path: [] }];
      const seen = new Set<string>();
      let path: string[] | undefined;
      while (queue.length) {
        const candidate = queue.shift()!;
        const values = getLevelState(candidate.state).mechanism;
        const key = [...values].sort().join(",");
        if (seen.has(key)) continue;
        seen.add(key);
        if (values.length === target.length && target.every((id) => values.includes(id))) { path = candidate.path; break; }
        for (const control of level.mechanism.controls) queue.push({ state: dispatchTempleAction(candidate.state, { type: "operate", controlId: control.id }).save, path: [...candidate.path, control.id] });
      }
      assert.ok(path, "联灯中间状态与终态必须可达");
      for (const controlId of path) save = act(save, { type: "operate", controlId });
      break;
    }
  }
  return save;
}

/** 每个装置均通过观察、拾取、真实机关控件达到中间状态、场景按钮来完成。 */
function solveByControls(save: TempleSave, level: TempleLevel): TempleSave {
  save = acquireRequired(save, level);
  for (const interaction of level.sceneInteractions) {
    if (interaction.requires.mechanism) save = reachMechanism(save, level, interaction.requires.mechanism);
    save = act(save, { type: "interact", interactionId: interaction.id });
  }
  save = reachMechanism(save, level, level.mechanism.solution);
  return act(save, { type: "solve" });
}

function acquireKey(save: TempleSave): TempleSave { return acquireRequired(save, TEMPLE_LEVELS[0]); }

function finishThrough(lastLevel: number): TempleSave {
  let save = createTempleSave();
  for (let levelId = 1; levelId <= lastLevel; levelId++) {
    const level = TEMPLE_LEVELS[levelId - 1];
    save = solveByControls(save, level);
    save = act(save, { type: "openDoor" });
    if (levelId < lastLevel) save = act(save, { type: "enterLevel", levelId: levelId + 1 });
  }
  return save;
}

test("十层具有独立场景与可读线索，机关与物品引用完整", () => {
  assert.equal(TEMPLE_LEVELS.length, 10);
  assert.equal(new Set(TEMPLE_LEVELS.map((level) => level.background)).size, 10);
  assert.equal(new Set(TEMPLE_LEVELS.map((level) => level.title)).size, 10);
  assert.equal(new Set(TEMPLE_LEVELS.map((level) => level.mechanism.kind)).size, 6);
  assert.equal(new Set(TEMPLE_LEVELS.map((level) => JSON.stringify([level.mechanism.kind, level.mechanism.solution]))).size, 10);
  for (const [index, level] of TEMPLE_LEVELS.entries()) {
    assert.equal(level.id, index + 1);
    assert.match(level.background, new RegExp(`/images/temple/room-${String(index + 1).padStart(2, "0")}\\.webp$`));
    assert.ok(level.hotspots.length >= 3 && level.hotspots.length <= 5);
    assert.equal(new Set(level.hotspots.map((hotspot) => hotspot.id)).size, level.hotspots.length);
    for (const hotspot of level.hotspots) {
      assert.ok(hotspot.x >= 0 && hotspot.x <= 100 && hotspot.y >= 0 && hotspot.y <= 100);
      assert.ok(hotspot.description.length > 4);
    }
    assert.equal(level.hints.length, 3);
    const items = level.hotspots.flatMap((hotspot) => hotspot.item ? [hotspot.item.id] : []);
    assert.equal(new Set(items).size, items.length);
    assert.ok(level.mechanism.requiredItems.every((id) => items.includes(id)));
    assert.equal(level.sceneInteractions.length, 3);
    assert.equal(new Set(level.sceneInteractions.map((entry) => entry.id)).size, level.sceneInteractions.length);
    for (const step of level.sceneInteractions) {
      assert.ok(level.hotspots.some((entry) => entry.id === step.hotspotId));
      assert.ok((step.requires.items ?? []).every((id) => items.includes(id)));
      assert.ok((step.requires.inspected ?? []).every((id) => level.hotspots.some((hotspot) => hotspot.id === id)));
      const prior = level.sceneInteractions.slice(0, level.sceneInteractions.indexOf(step)).map((entry) => entry.id);
      assert.ok((step.requires.steps ?? []).every((id) => prior.includes(id)), "装置依赖必须向前，不能循环或引用后续步骤");
    }
  }
});

test("十关可完全通过实际按钮动作抵达结局，开门与换关分离", () => {
  let save = createTempleSave();
  for (const level of TEMPLE_LEVELS) {
    assert.equal(save.currentLevel, level.id);
    assert.equal(getCompletedCount(save), level.id - 1);
    assert.equal(dispatchTempleAction(save, { type: "openDoor" }).ok, false);
    save = solveByControls(save, level);
    assert.equal(getLevelState(save).solved, true);
    assert.equal(getLevelState(save).cleared, false);
    save = act(save, { type: "openDoor" });
    assert.equal(save.currentLevel, level.id, "开门不能自动跳走，UI需要过门动画");
    assert.equal(getCompletedCount(save), level.id);
    assert.equal(getUnlockedLevel(save), Math.min(level.id + 1, 10));
    assert.deepEqual(parseTempleSave(JSON.stringify(save)), save);
    if (level.id < 10) save = act(save, { type: "enterLevel", levelId: level.id + 1 });
  }
  assert.equal(isAdventureComplete(save), true);
  assert.deepEqual(save.completedLevels, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test("错序、不完整、缺少物品及越级输入都不会误开门", () => {
  let save = createTempleSave();
  assert.equal(dispatchTempleAction(save, { type: "solve" }).ok, false);
  for (const levelId of [0, 2, 10, 11, NaN, 1.5])
    assert.equal(dispatchTempleAction(save, { type: "enterLevel", levelId }).ok, false);
  save = finishThrough(1);
  save = act(save, { type: "enterLevel", levelId: 2 });
  save = act(save, { type: "operate", controlId: "moon" });
  assert.equal(dispatchTempleAction(save, { type: "solve" }).ok, false);
  save = acquireRequired(save, TEMPLE_LEVELS[1]);
  save = act(save, { type: "operate", controlId: "moon" });
  save = act(save, { type: "operate", controlId: "moon" });
  save = act(save, { type: "operate", controlId: "moon" });
  const failure = dispatchTempleAction(save, { type: "solve" });
  assert.equal(failure.ok, false);
  assert.equal(failure.changed, false);
  assert.equal(failure.save, save);
  assert.equal(getLevelState(save).solved, false);
  assert.equal(dispatchTempleAction(save, { type: "openDoor" }).ok, false);
  assert.equal(dispatchTempleAction(save, { type: "operate", controlId: "star" }).ok, false, "输入填满后需清空，不能静默挤出旧值");
  for (const values of [["unknown"], ["dawn", "feather", "star", "moon", "star"], [1] as unknown as string[], null as unknown as string[]])
    assert.equal(dispatchTempleAction(save, { type: "setMechanism", values }).ok, false);
  save = act(save, { type: "clearMechanism" });
  save = solveByControls(save, TEMPLE_LEVELS[1]);
  assert.equal(getLevelState(save).solved, true);
});

test("场景装置不能跳步骤或以最终答案绕过中间机关状态", () => {
  const initial = createTempleSave();
  assert.equal(dispatchTempleAction(initial, { type: "collect", hotspotId: "sand" }).ok, false);
  assert.equal(dispatchTempleAction(initial, { type: "interact", interactionId: "sweep-sand" }).ok, false);
  assert.equal(dispatchTempleAction(initial, { type: "interact", interactionId: "turn-guardian" }).ok, false, "须先观察机关依据");
  const key = acquireKey(initial);
  assert.deepEqual(getSceneProgress(key), { completed: 2, total: 3 });
  assert.equal(dispatchTempleAction(key, { type: "solve" }).ok, false, "持有钥匙仍须到实物锁安装");
  assert.equal(getSceneInteractionStatus(key, "insert-key").ready, true);
  const inserted = act(key, { type: "interact", interactionId: "insert-key" });
  assert.equal(dispatchTempleAction(inserted, { type: "interact", interactionId: "insert-key" }).changed, false);
  assert.deepEqual(getSceneProgress(inserted), { completed: 3, total: 3 });
  let scale = finishThrough(3);
  scale = act(scale, { type: "enterLevel", levelId: 4 });
  scale = acquireRequired(scale, TEMPLE_LEVELS[3]);
  scale = act(scale, { type: "interact", interactionId: "release-scale" });
  scale = reachMechanism(scale, TEMPLE_LEVELS[3], ["weight-two", "weight-five"]);
  assert.equal(dispatchTempleAction(scale, { type: "interact", interactionId: "zero-scale" }).ok, false);
  assert.equal(dispatchTempleAction(scale, { type: "interact", interactionId: "latch-scale" }).ok, false);
  const restored = parseTempleSave(JSON.stringify(scale));
  assert.deepEqual(restored, scale, "错误操作及刷新保留物品和实际机关状态");
  scale = reachMechanism(scale, TEMPLE_LEVELS[3], ["weight-one", "weight-five"]);
  scale = act(scale, { type: "interact", interactionId: "zero-scale" });
  scale = act(scale, { type: "clearMechanism" });
  assert.ok(getLevelState(scale).sceneSteps.includes("zero-scale"), "重新调秤不会丢失已经完成的校零");
  scale = reachMechanism(scale, TEMPLE_LEVELS[3], ["weight-two", "weight-five"]);
  scale = act(scale, { type: "interact", interactionId: "latch-scale" });
  assert.equal(dispatchTempleAction(scale, { type: "solve" }).ok, true);
});

test("镜阵和星盘有真实机械联动，外圈可独立修正", () => {
  let save = finishThrough(2);
  save = act(save, { type: "enterLevel", levelId: 3 });
  save = act(save, { type: "operate", controlId: "mirror-2" });
  assert.deepEqual(getLevelState(save).mechanism, ["north", "east", "east"]);
  save = act(save, { type: "operate", controlId: "mirror-3" });
  assert.deepEqual(getLevelState(save).mechanism, ["north", "east", "south"]);
  save = finishThrough(6);
  save = act(save, { type: "enterLevel", levelId: 7 });
  save = act(save, { type: "operate", controlId: "inner" });
  assert.deepEqual(getLevelState(save).mechanism, ["north", "north", "west"]);
  save = act(save, { type: "operate", controlId: "middle" });
  assert.deepEqual(getLevelState(save).mechanism, ["north", "east", "north"]);
  save = solveByControls(save, TEMPLE_LEVELS[6]);
  assert.equal(getLevelState(save).solved, true);
});

test("schema1迁移保留通关、当前层、背包与输入，不回退旧通关", () => {
  const legacy = JSON.parse(JSON.stringify(createTempleSave()));
  legacy.version = 1;
  legacy.currentLevel = 4;
  legacy.completedLevels = [1, 2, 3];
  for (const room of legacy.rooms) delete room.sceneSteps;
  for (let index = 0; index < 3; index++) {
    const level = getLegacyTempleLevel(index + 1);
    const room = legacy.rooms[index];
    room.collected = [...level.mechanism.requiredItems];
    room.inspected = level.hotspots.filter((hotspot) => hotspot.item && room.collected.includes(hotspot.item.id)).map((hotspot) => hotspot.id);
    room.mechanism = [...level.mechanism.solution];
    room.solved = true;
    room.cleared = true;
  }
  legacy.rooms[3].inspected = ["stone-one"];
  legacy.rooms[3].collected = ["weight-one"];
  legacy.rooms[3].mechanism = ["weight-one"];
  const upgraded = parseTempleSave(JSON.stringify(legacy));
  assert.equal(upgraded.version, 2);
  assert.equal(upgraded.currentLevel, 4);
  assert.deepEqual(upgraded.completedLevels, [1, 2, 3]);
  assert.deepEqual(upgraded.rooms[1].mechanism, ["dawn", "feather", "star", "feather"]);
  assert.equal(upgraded.rooms[1].sceneSteps.length, 3);
  assert.deepEqual(upgraded.rooms[3].collected, ["weight-one"]);
  assert.deepEqual(upgraded.rooms[3].mechanism, ["weight-one"]);
  assert.deepEqual(upgraded.rooms[3].sceneSteps, []);
  assert.deepEqual(parseTempleSave(JSON.stringify(upgraded)), upgraded);
  const storage = new MemoryStorage();
  storage.setItem(TEMPLE_SAVE_KEY, JSON.stringify(legacy));
  assert.match(loadTempleSave(storage).warning ?? "", /升级/);
  assert.equal(saveTempleSave(upgraded, storage).ok, true);
  assert.equal(storage.getItem(TEMPLE_BACKUP_KEY), JSON.stringify(legacy), "升级写入前保存旧版原文");
  const oldKey = JSON.parse(JSON.stringify(createTempleSave()));
  oldKey.version = 1;
  for (const room of oldKey.rooms) delete room.sceneSteps;
  oldKey.rooms[0].inspected = ["sand"];
  oldKey.rooms[0].collected = ["gate-key"];
  const preserved = parseTempleSave(JSON.stringify(oldKey));
  assert.deepEqual(preserved.rooms[0].sceneSteps, ["turn-guardian", "sweep-sand"]);
  assert.equal(getInventory(preserved)[0].id, "gate-key");
  assert.equal(preserved.rooms[0].solved, false);
  assert.equal(dispatchTempleAction(preserved, { type: "solve" }).ok, false);
});

test("schema2拒绝孤立装置步骤、重复步骤、未知装置和提前显露物品", () => {
  for (const sceneSteps of [["insert-key"], ["turn-guardian", "turn-guardian"], ["unknown"]]) {
    const save = createTempleSave();
    save.rooms[0].sceneSteps = sceneSteps;
    assert.throws(() => parseTempleSave(JSON.stringify(save)));
  }
  const save = createTempleSave();
  save.rooms[0].inspected = ["sand"];
  save.rooms[0].collected = ["gate-key"];
  assert.throws(() => parseTempleSave(JSON.stringify(save)));
});

test("拾取与开门幂等，输入与返回存档不会修改调用方对象", () => {
  const original = createTempleSave();
  const before = JSON.stringify(original);
  let save = acquireKey(original);
  assert.equal(JSON.stringify(original), before);
  assert.equal(getInventory(save).length, 1);
  const duplicate = dispatchTempleAction(save, { type: "collect", hotspotId: "sand" });
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.changed, false);
  assert.equal(duplicate.save, save);
  assert.equal(getInventory(duplicate.save).length, 1);
  assert.equal(dispatchTempleAction(save, { type: "collect", hotspotId: "guardian" }).ok, false);
  assert.equal(dispatchTempleAction(save, { type: "inspect", hotspotId: "not-a-hotspot" }).ok, false);
  save = solveByControls(save, TEMPLE_LEVELS[0]);
  save = act(save, { type: "openDoor" });
  const reopened = dispatchTempleAction(save, { type: "openDoor" });
  assert.equal(reopened.changed, false);
  assert.equal(getCompletedCount(reopened.save), 1);
  const fresh = createTempleSave();
  fresh.rooms[0].inspected.push("guardian");
  assert.deepEqual(createTempleSave().rooms[0].inspected, []);
});

test("联灯确实同步翻转相邻灯，可逆且可清空，无消耗软锁", () => {
  let save = finishThrough(5);
  save = act(save, { type: "enterLevel", levelId: 6 });
  save = act(save, { type: "operate", controlId: "sun" });
  assert.deepEqual(getLevelState(save).mechanism, ["sun", "river"]);
  save = act(save, { type: "operate", controlId: "sun" });
  assert.deepEqual(getLevelState(save).mechanism, []);
  save = act(save, { type: "collect", hotspotId: "prism" });
  save = act(save, { type: "operate", controlId: "mountain" });
  assert.equal(dispatchTempleAction(save, { type: "solve" }).ok, false);
  save = act(save, { type: "clearMechanism" });
  assert.equal(getInventory(save)[0].id, "light-core");
  save = solveByControls(save, TEMPLE_LEVELS[5]);
  assert.equal(getLevelState(save).solved, true);
});

test("称重必须用已拾取物品，错误组合不通过，碎片可反复调整", () => {
  let save = finishThrough(3);
  save = act(save, { type: "enterLevel", levelId: 4 });
  assert.equal(dispatchTempleAction(save, { type: "operate", controlId: "weight-two" }).ok, false);
  assert.equal(dispatchTempleAction(save, { type: "setMechanism", values: ["weight-two", "weight-five"] }).ok, false);
  for (const hotspot of TEMPLE_LEVELS[3].hotspots) if (hotspot.item) save = act(save, { type: "collect", hotspotId: hotspot.id });
  for (const controlId of ["weight-one", "weight-two", "weight-three"]) save = act(save, { type: "operate", controlId });
  assert.equal(dispatchTempleAction(save, { type: "solve" }).ok, false);
  save = act(save, { type: "clearMechanism" });
  save = act(save, { type: "setMechanism", values: ["weight-five", "weight-two"] });
  assert.equal(dispatchTempleAction(save, { type: "solve" }).ok, false, "只有最终重量但未校零，仍不能开门");
  save = solveByControls(save, TEMPLE_LEVELS[3]);
  assert.deepEqual(getLevelState(save).mechanism, ["weight-two", "weight-five"]);
  assert.equal(getInventory(save).length, 4);
  save = finishThrough(8);
  save = act(save, { type: "enterLevel", levelId: 9 });
  assert.deepEqual(getLevelState(save).mechanism, ["empty", "empty", "empty", "empty"]);
  assert.equal(dispatchTempleAction(save, { type: "operate", controlId: "slot-1" }).ok, false);
  save = act(save, { type: "collect", hotspotId: "gate-shard" });
  save = act(save, { type: "operate", controlId: "slot-1" });
  save = act(save, { type: "operate", controlId: "slot-2" });
  assert.deepEqual(getLevelState(save).mechanism, ["empty", "shard-gate", "empty", "empty"], "同一物品移动到新槽，不生成副本");
  save = act(save, { type: "clearMechanism" });
  save = solveByControls(save, TEMPLE_LEVELS[8]);
  assert.equal(getLevelState(save).solved, true);
  assert.equal(getInventory(save).length, 4);
});

test("分层提示有界，重置本关保留历史解锁，重置旅程彻底恢复初始", () => {
  let save = finishThrough(3);
  save = act(save, { type: "enterLevel", levelId: 1 });
  save = act(save, { type: "resetLevel" });
  assert.equal(getLevelState(save).solved, false);
  assert.deepEqual(getInventory(save), []);
  assert.equal(getUnlockedLevel(save), 4);
  assert.equal(getCompletedCount(save), 3);
  assert.deepEqual(parseTempleSave(JSON.stringify(save)), save);
  for (const hint of TEMPLE_LEVELS[0].hints) {
    const result = dispatchTempleAction(save, { type: "hint" });
    assert.equal(result.message, hint);
    save = result.save;
  }
  const fourth = dispatchTempleAction(save, { type: "hint" });
  assert.equal(fourth.changed, false);
  assert.equal(getLevelState(fourth.save).hintsUsed, 3);
  save = solveByControls(save, TEMPLE_LEVELS[0]);
  save = act(save, { type: "openDoor" });
  assert.equal(getCompletedCount(save), 3, "重玩不重复增加历史记录");
  save = act(save, { type: "resetAll" });
  assert.deepEqual(save, createTempleSave());
});

test("restore拒绝坏JSON、版本、越级记录、幽灵物品和伪机关完成状态", () => {
  const invalid: unknown[] = [null, [], {}, { version: 3 }, "json"];
  for (const value of invalid) assert.throws(() => parseTempleSave(JSON.stringify(value)));
  assert.throws(() => parseTempleSave("{truncated"));
  assert.throws(() => parseTempleSave(" ".repeat(102401)));
  const mutate = (change: (save: TempleSave) => void) => {
    const save = createTempleSave();
    change(save);
    assert.throws(() => parseTempleSave(JSON.stringify(save)));
  };
  mutate((save) => { save.currentLevel = 10; });
  mutate((save) => { save.completedLevels = [1, 3]; });
  mutate((save) => { save.rooms[0].collected.push("ghost"); });
  mutate((save) => { save.rooms[0].collected.push("gate-key"); });
  mutate((save) => { save.rooms[0].solved = true; });
  mutate((save) => { save.rooms[0].cleared = true; });
  mutate((save) => { save.rooms[1].inspected.push("mural"); });
  mutate((save) => { save.rooms[0].hintsUsed = 4; });
  mutate((save) => { save.rooms[0].inspected = ["guardian", "guardian"]; });
  mutate((save) => { save.rooms.pop(); });
  mutate((save) => { save.rooms[0].mechanism = ["unknown"]; });
});

test("刷新恢复关内探索与机关输入，前一有效存档保留在独立备份", () => {
  const storage = new MemoryStorage();
  const original = createTempleSave();
  assert.deepEqual(loadTempleSave(storage), { save: original });
  assert.equal(saveTempleSave(original, storage).ok, true);
  const next = acquireKey(original);
  assert.equal(saveTempleSave(next, storage).ok, true);
  assert.deepEqual(loadTempleSave(storage), { save: next });
  assert.deepEqual(parseTempleSave(storage.getItem(TEMPLE_BACKUP_KEY) ?? ""), original);
  let midway = finishThrough(1);
  midway = act(midway, { type: "enterLevel", levelId: 2 });
  midway = act(midway, { type: "collect", hotspotId: "root" });
  midway = act(midway, { type: "operate", controlId: "dawn" });
  assert.equal(saveTempleSave(midway, storage).ok, true);
  const resumed = loadTempleSave(storage).save;
  assert.deepEqual(getLevelState(resumed).mechanism, ["dawn"]);
  assert.equal(getInventory(resumed)[0].id, "resonance-stone");
  assert.equal(getUnlockedLevel(resumed), 2);
});

test("坏档保留原文并恢复有效备份，备份失败不能覆盖原数据", () => {
  const storage = new MemoryStorage();
  const corrupt = "{bad save";
  const previous = act(createTempleSave(), { type: "inspect", hotspotId: "guardian" });
  storage.setItem(TEMPLE_SAVE_KEY, corrupt);
  storage.setItem(TEMPLE_BACKUP_KEY, JSON.stringify(previous));
  const loaded = loadTempleSave(storage);
  assert.deepEqual(loaded.save, previous);
  assert.match(loaded.warning ?? "", /备份/);
  assert.equal(storage.getItem(TEMPLE_SAVE_KEY), corrupt);
  const originalSet = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    if (key === TEMPLE_RECOVERY_KEY) throw new Error("storage full");
    originalSet(key, value);
  };
  assert.equal(saveTempleSave(loaded.save, storage).ok, false);
  assert.equal(storage.getItem(TEMPLE_SAVE_KEY), corrupt);
  storage.setItem = originalSet;
  assert.equal(saveTempleSave(loaded.save, storage).ok, true);
  assert.equal(storage.getItem(TEMPLE_RECOVERY_KEY), corrupt);
  assert.deepEqual(loadTempleSave(storage), { save: previous });
});

test("存储不可用与写入失败明确反馈，当前数据和已有平台key不受影响", () => {
  const blocked: TempleStorage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.match(loadTempleSave(blocked).warning ?? "", /不可用/);
  assert.equal(saveTempleSave(createTempleSave(), blocked).ok, false);
  const storage = new MemoryStorage();
  storage.setItem("noctis.catalog.v1", "platform catalog");
  storage.setItem("noctis.favorites.v1", "favorites");
  const original = createTempleSave();
  saveTempleSave(original, storage);
  const before = storage.getItem(TEMPLE_SAVE_KEY);
  const originalSet = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    if (key === TEMPLE_SAVE_KEY) throw new Error("quota exceeded");
    originalSet(key, value);
  };
  const unsaved = acquireKey(original);
  const result = saveTempleSave(unsaved, storage);
  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /保存失败/);
  assert.equal(storage.getItem(TEMPLE_SAVE_KEY), before);
  assert.equal(storage.getItem("noctis.catalog.v1"), "platform catalog");
  assert.equal(storage.getItem("noctis.favorites.v1"), "favorites");
  assert.equal(getInventory(unsaved).length, 1);
});
