import { getLegacyTempleLevel, getTempleLevel, TEMPLE_LEVELS } from "./levels.ts";
import type { TempleItem, TempleLevel, TempleSceneInteraction } from "./levels.ts";

export const TEMPLE_SAVE_KEY = "noctis.temple.progress.v1";
export const TEMPLE_BACKUP_KEY = `${TEMPLE_SAVE_KEY}.backup`;
export const TEMPLE_RECOVERY_KEY = `${TEMPLE_SAVE_KEY}.recovery`;
const MAX_SAVE_BYTES = 100 * 1024;

export interface TempleRoomState {
  levelId: number;
  inspected: string[];
  collected: string[];
  mechanism: string[];
  solved: boolean;
  cleared: boolean;
  hintsUsed: number;
  sceneSteps: string[];
}

export interface TempleSave {
  version: 2;
  currentLevel: number;
  /** 已完成关卡的连续前缀；重玩某关不会删除这段历史。 */
  completedLevels: number[];
  rooms: TempleRoomState[];
}

export type TempleAction =
  | { type: "inspect" | "collect"; hotspotId: string }
  | { type: "operate"; controlId: string }
  | { type: "interact"; interactionId: string }
  | { type: "setMechanism"; values: string[] }
  | { type: "enterLevel"; levelId: number }
  | { type: "clearMechanism" | "solve" | "openDoor" | "hint" | "resetLevel" | "resetAll" };

export interface TempleActionResult {
  save: TempleSave;
  ok: boolean;
  changed: boolean;
  message: string;
}

export type TempleStorage = Pick<Storage, "getItem" | "setItem">;

function freshRoom(level: TempleLevel): TempleRoomState {
  return {
    levelId: level.id,
    inspected: [],
    collected: [],
    mechanism: [...level.mechanism.initial],
    solved: false,
    cleared: false,
    hintsUsed: 0,
    sceneSteps: [],
  };
}

export function createTempleSave(): TempleSave {
  return { version: 2, currentLevel: 1, completedLevels: [], rooms: TEMPLE_LEVELS.map(freshRoom) };
}

export function getLevelState(save: TempleSave, levelId = save.currentLevel): TempleRoomState {
  const room = save.rooms.find((entry) => entry.levelId === levelId);
  if (!room) throw new Error("关卡进度不存在。");
  return room;
}

export function getInventory(save: TempleSave, levelId = save.currentLevel): TempleItem[] {
  const collected = getLevelState(save, levelId).collected;
  return getTempleLevel(levelId).hotspots.flatMap((hotspot) =>
    hotspot.item && collected.includes(hotspot.item.id) ? [{ ...hotspot.item }] : [],
  );
}

export function getUnlockedLevel(save: TempleSave): number {
  return Math.min(save.completedLevels.length + 1, TEMPLE_LEVELS.length);
}

export function getCompletedCount(save: TempleSave): number {
  return save.completedLevels.length;
}

export function isAdventureComplete(save: TempleSave): boolean {
  return getCompletedCount(save) === TEMPLE_LEVELS.length;
}

function cloneSave(save: TempleSave): TempleSave {
  return {
    ...save,
    completedLevels: [...save.completedLevels],
    rooms: save.rooms.map((room) => ({ ...room, inspected: [...room.inspected], collected: [...room.collected], mechanism: [...room.mechanism], sceneSteps: [...room.sceneSteps] })),
  };
}

const sameValues = (left: string[], right: string[]) => left.length === right.length && left.every((entry, index) => entry === right[index]);
const sameSet = (left: string[], right: string[]) => left.length === right.length && left.every((entry) => right.includes(entry));

function canonicalSelection(level: TempleLevel, values: string[]): string[] {
  return level.mechanism.options.filter((entry) => values.includes(entry.value)).map((entry) => entry.value);
}

function valuesAreValid(level: Pick<TempleLevel, "mechanism">, values: unknown): values is string[] {
  if (!Array.isArray(values) || values.some((value) => typeof value !== "string")) return false;
  const mechanism = level.mechanism;
  switch (mechanism.kind) {
    case "key": return values.length === 0;
    case "sequence": return values.length <= (mechanism.length ?? 0) && values.every((value) => mechanism.options.some((entry) => entry.value === value));
    case "dials": return values.length === mechanism.controls.length && values.every((value, index) => mechanism.controls[index].options?.some((entry) => entry.value === value));
    case "arrangement": return values.length === mechanism.controls.length && values.every((value, index) => mechanism.controls[index].options?.some((entry) => entry.value === value)) && new Set(values.filter((value) => value !== "empty")).size === values.filter((value) => value !== "empty").length;
    case "selection":
    case "toggle": return new Set(values).size === values.length && values.every((value) => mechanism.options.some((entry) => entry.value === value));
  }
}

function matchesSolution(level: Pick<TempleLevel, "mechanism"> & { sceneInteractions?: TempleSceneInteraction[] }, room: TempleRoomState): boolean {
  if (!level.mechanism.requiredItems.every((id) => room.collected.includes(id))) return false;
  if (level.sceneInteractions && !level.sceneInteractions.every((step) => room.sceneSteps.includes(step.id))) return false;
  if (level.mechanism.kind === "selection" || level.mechanism.kind === "toggle")
    return sameSet(room.mechanism, level.mechanism.solution);
  return sameValues(room.mechanism, level.mechanism.solution);
}

function matchesMechanism(level: TempleLevel, room: TempleRoomState, expected: string[]): boolean {
  return level.mechanism.kind === "selection" || level.mechanism.kind === "toggle"
    ? sameSet(room.mechanism, expected) : sameValues(room.mechanism, expected);
}

export interface TempleSceneInteractionStatus { ready: boolean; completed: boolean; message: string; }

/** 供场景热点、背包与机关面板显示缺失步骤；状态转换仍在 dispatch 内重新检查。 */
export function getSceneInteractionStatus(save: TempleSave, interactionId: string): TempleSceneInteractionStatus {
  const level = getTempleLevel(save.currentLevel);
  const room = getLevelState(save);
  const interaction = level.sceneInteractions.find((entry) => entry.id === interactionId);
  if (!interaction) return { ready: false, completed: false, message: "没有找到这个场景装置。" };
  if (room.sceneSteps.includes(interaction.id)) return { ready: true, completed: true, message: interaction.result };
  const requires = interaction.requires;
  const missingStep = level.sceneInteractions.find((entry) => requires.steps?.includes(entry.id) && !room.sceneSteps.includes(entry.id));
  if (missingStep) return { ready: false, completed: false, message: `先完成「${missingStep.label}」。` };
  const missingHotspot = level.hotspots.find((entry) => requires.inspected?.includes(entry.id) && !room.inspected.includes(entry.id));
  if (missingHotspot) return { ready: false, completed: false, message: `先观察「${missingHotspot.label}」，找到装置的操作依据。` };
  const missingItem = level.hotspots.find((entry) => entry.item && requires.items?.includes(entry.item.id) && !room.collected.includes(entry.item.id));
  if (missingItem?.item) return { ready: false, completed: false, message: `背包中缺少${missingItem.item.name}，先找到并拾取。` };
  if (requires.mechanism && !matchesMechanism(level, room, requires.mechanism))
    return { ready: false, completed: false, message: `装置的当前状态尚不符合「${interaction.label}」的条件。${interaction.description}` };
  return { ready: true, completed: false, message: interaction.description };
}

export function getSceneProgress(save: TempleSave): { completed: number; total: number } {
  return { completed: getLevelState(save).sceneSteps.length, total: getTempleLevel(save.currentLevel).sceneInteractions.length };
}

function missingItems(level: TempleLevel, room: TempleRoomState): TempleItem[] {
  return level.hotspots.flatMap((hotspot) =>
    hotspot.item && level.mechanism.requiredItems.includes(hotspot.item.id) && !room.collected.includes(hotspot.item.id) ? [hotspot.item] : [],
  );
}

/** 纯状态转换：错误操作保留原存档；门解锁与进入下一关是两个明确动作。 */
export function dispatchTempleAction(save: TempleSave, action: TempleAction): TempleActionResult {
  const failure = (message: string): TempleActionResult => ({ save, ok: false, changed: false, message });
  const unchanged = (message: string): TempleActionResult => ({ save, ok: true, changed: false, message });
  if (!action || typeof action !== "object") return failure("操作无效，请重新选择。");
  const next = cloneSave(save);
  const room = getLevelState(next);
  const level = getTempleLevel(next.currentLevel);
  const success = (message: string): TempleActionResult => ({ save: next, ok: true, changed: true, message });

  switch (action.type) {
    case "resetAll": return { save: createTempleSave(), ok: true, changed: true, message: "旅程已重新开始，十道门等待你的探索。" };
    case "resetLevel": {
      next.rooms[next.currentLevel - 1] = freshRoom(level);
      return success("本关已重置，可以重新探索；已解锁的后续关卡保留。" );
    }
    case "enterLevel": {
      if (!Number.isInteger(action.levelId) || action.levelId < 1 || action.levelId > getUnlockedLevel(save)) return failure("这道门还未解锁，请先完成前面的关卡。" );
      if (action.levelId === next.currentLevel) return unchanged("你已经在这一层。" );
      next.currentLevel = action.levelId;
      return success(`进入第 ${action.levelId} 层：${getTempleLevel(action.levelId).title}。`);
    }
    case "inspect": {
      const hotspot = level.hotspots.find((entry) => entry.id === action.hotspotId);
      if (!hotspot) return failure("这里没有可探索的物件。" );
      if (room.inspected.includes(hotspot.id)) return unchanged(hotspot.description);
      room.inspected.push(hotspot.id);
      return success(hotspot.description);
    }
    case "collect": {
      const hotspot = level.hotspots.find((entry) => entry.id === action.hotspotId);
      if (!hotspot?.item) return failure("这个位置没有可收取的物品。" );
      if (room.collected.includes(hotspot.item.id)) return unchanged(`${hotspot.item.name}已经在背包中。`);
      const blocked = hotspot.requiredSteps?.find((id) => !room.sceneSteps.includes(id));
      if (blocked) return failure(`物品还没有显露。先完成「${level.sceneInteractions.find((entry) => entry.id === blocked)?.label ?? "场景装置"}」。`);
      if (!room.inspected.includes(hotspot.id)) room.inspected.push(hotspot.id);
      room.collected.push(hotspot.item.id);
      return success(`已收取${hotspot.item.name}。${hotspot.item.description}`);
    }
    case "interact": {
      const status = getSceneInteractionStatus(save, action.interactionId);
      if (status.completed) return unchanged(status.message);
      if (!status.ready) return failure(status.message);
      const interaction = level.sceneInteractions.find((entry) => entry.id === action.interactionId)!;
      room.sceneSteps.push(interaction.id);
      return success(interaction.result);
    }
    case "hint": {
      if (room.hintsUsed >= level.hints.length) return unchanged(level.hints[level.hints.length - 1]);
      const message = level.hints[room.hintsUsed];
      room.hintsUsed += 1;
      return success(message);
    }
    case "openDoor": {
      if (!room.solved) return failure("门仍被机关锁住。先探索房间、取得物品并破解机关。" );
      if (room.cleared) return unchanged("门已经打开，可以穿过通路或重访其他层。" );
      room.cleared = true;
      if (!next.completedLevels.includes(level.id)) next.completedLevels.push(level.id);
      return success(level.id === TEMPLE_LEVELS.length ? "归门开启。你已穿行十层古庙，星渊回应了你的旅程。" : "石门已开启，通往更深一层的路出现了。" );
    }
    case "solve": {
      if (room.solved) return unchanged("机关已经解开，门正在等待你的开启。" );
      const missing = missingItems(level, room);
      if (missing.length) return failure(`机关缺少${missing.map((entry) => entry.name).join("、")}。继续探索房间并收取物品。`);
      const sceneStep = level.sceneInteractions.find((entry) => !room.sceneSteps.includes(entry.id));
      if (sceneStep) return failure(`场景装置尚未完成：${sceneStep.label}。靠近${level.hotspots.find((entry) => entry.id === sceneStep.hotspotId)?.label ?? "对应物件"}完成实物操作。`);
      if (!matchesSolution(level, room)) return failure(level.mechanism.kind === "sequence" && room.mechanism.length < (level.mechanism.length ?? 0)
        ? `符文尚未完整，需要 ${level.mechanism.length} 次回应。`
        : "机关没有回应。对照房间里的线索调整后再试；物品没有被消耗。" );
      room.solved = true;
      return success("机关发出低鸣，门锁已经松开。现在可以打开门。" );
    }
    case "clearMechanism": {
      if (room.solved) return failure("机关已解开。若想重新挑战，请重置本关。" );
      if (sameValues(room.mechanism, level.mechanism.initial)) return unchanged("机关已经回到初始状态。" );
      room.mechanism = [...level.mechanism.initial];
      return success("机关已回到初始状态，背包物品保留。" );
    }
    case "setMechanism": {
      if (room.solved) return failure("机关已解开。若想重新挑战，请重置本关。" );
      if (!valuesAreValid(level, action.values)) return failure("机关输入无效，请使用房间提供的符号与方向。" );
      if ((level.mechanism.kind === "selection" || level.mechanism.kind === "arrangement") && action.values.some((value) => value !== "empty" && !room.collected.includes(value))) return failure("先收取对应物品，再将它放入机关。" );
      const values = level.mechanism.kind === "selection" || level.mechanism.kind === "toggle" ? canonicalSelection(level, action.values) : [...action.values];
      if (sameValues(room.mechanism, values)) return unchanged("机关的位置没有改变。" );
      room.mechanism = values;
      return success("机关已调整，可继续修改或启动机关。" );
    }
    case "operate": {
      if (room.solved) return failure("机关已解开。若想重新挑战，请重置本关。" );
      const mechanism = level.mechanism;
      const index = mechanism.controls.findIndex((entry) => entry.id === action.controlId);
      if (index < 0) return failure("没有找到这个机关控件。" );
      const control = mechanism.controls[index];
      switch (mechanism.kind) {
        case "key": return failure("石锁没有旋转控件，请取得石钥后启动机关。" );
        case "sequence": {
          if (room.mechanism.length >= (mechanism.length ?? 0)) return failure("顺序已经填满。可以启动机关验证，或清空后重新输入。" );
          room.mechanism.push(control.id);
          return success(`已回应${control.label}（${room.mechanism.length}/${mechanism.length}）。`);
        }
        case "dials":
        case "arrangement": {
          const options = control.options ?? [];
          const currentIndex = options.findIndex((entry) => entry.value === room.mechanism[index]);
          let chosen = options[(currentIndex + 1) % options.length];
          if (mechanism.kind === "arrangement") {
            chosen = Array.from({ length: options.length }, (_, offset) => options[(currentIndex + offset + 1) % options.length]).find((entry) => entry.value === "empty" || room.collected.includes(entry.value)) ?? chosen;
            if (chosen.value === "empty" && room.mechanism[index] === "empty") return failure("先探索房间并收取壁画碎片。" );
            if (chosen.value !== "empty" && !room.collected.includes(chosen.value)) return failure("先探索房间并收取壁画碎片。" );
          }
          if (!chosen) return failure("这个控件暂时无法转动。" );
          if (room.mechanism[index] === chosen.value) return unchanged("背包中只有这一块可用碎片，继续寻找其他碎片。" );
          if (mechanism.kind === "arrangement" && chosen.value !== "empty") {
            const occupiedIndex = room.mechanism.findIndex((value, otherIndex) => otherIndex !== index && value === chosen.value);
            if (occupiedIndex !== -1) room.mechanism[occupiedIndex] = room.mechanism[index];
          }
          room.mechanism[index] = chosen.value;
          if (mechanism.kind === "dials") {
            for (const link of mechanism.dialLinks?.[control.id] ?? []) {
              const otherIndex = mechanism.controls.findIndex((entry) => entry.id === link.controlId);
              const otherOptions = mechanism.controls[otherIndex]?.options;
              if (!otherOptions?.length) continue;
              const oldIndex = otherOptions.findIndex((entry) => entry.value === room.mechanism[otherIndex]);
              room.mechanism[otherIndex] = otherOptions[(oldIndex + link.offset + otherOptions.length) % otherOptions.length].value;
            }
          }
          return success(`${control.label}已转到${chosen.label}。`);
        }
        case "selection": {
          if (!room.collected.includes(control.id)) return failure("先从房间中收取这枚刻度石。" );
          const selected = room.mechanism.includes(control.id);
          room.mechanism = canonicalSelection(level, selected ? room.mechanism.filter((entry) => entry !== control.id) : [...room.mechanism, control.id]);
          return success(`${control.label}已${selected ? "取回背包" : "放入秤盘"}。`);
        }
        case "toggle": {
          const links = mechanism.toggleLinks?.[control.id] ?? [control.id];
          const active = new Set(room.mechanism);
          for (const id of links) active.has(id) ? active.delete(id) : active.add(id);
          room.mechanism = canonicalSelection(level, [...active]);
          const lit = mechanism.options.filter((entry) => active.has(entry.value)).map((entry) => entry.label).join("、");
          return success(`已触碰${control.label}。当前点亮：${lit || "无，四灯全暗"}。`);
        }
      }
    }
    default: return failure("操作无效，请重新选择。" );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function uniqueKnownStrings(value: unknown, known: string[]): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string" && known.includes(entry)) && new Set(value).size === value.length;
}

/** 严格验证版本、范围、引用与机关状态，损坏数据不会产生幽灵物品或越级解锁。 */
export function parseTempleSave(raw: string): TempleSave {
  if (typeof raw !== "string" || new TextEncoder().encode(raw).byteLength > MAX_SAVE_BYTES) throw new Error("存档大小无效。");
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error("存档不是有效的 JSON。"); }
  if (!isRecord(value) || (value.version !== 1 && value.version !== 2)) throw new Error("存档版本不受支持。");
  const legacy = value.version === 1;
  if (!Array.isArray(value.completedLevels) || value.completedLevels.length > TEMPLE_LEVELS.length || value.completedLevels.some((entry, index) => entry !== index + 1)) throw new Error("关卡解锁记录损坏。");
  if (!Number.isInteger(value.currentLevel) || Number(value.currentLevel) < 1 || Number(value.currentLevel) > Math.min(value.completedLevels.length + 1, TEMPLE_LEVELS.length)) throw new Error("当前关卡无效或尚未解锁。");
  if (!Array.isArray(value.rooms) || value.rooms.length !== TEMPLE_LEVELS.length) throw new Error("关卡进度不完整。");
  const rooms: TempleRoomState[] = value.rooms.map((entry: unknown, index: number) => {
    const currentLevel = TEMPLE_LEVELS[index];
    const level = legacy ? getLegacyTempleLevel(currentLevel.id) : currentLevel;
    if (!isRecord(entry) || entry.levelId !== level.id) throw new Error(`第 ${index + 1} 关引用损坏。`);
    if (!uniqueKnownStrings(entry.inspected, level.hotspots.map((hotspot) => hotspot.id))) throw new Error(`第 ${index + 1} 关探索记录损坏。`);
    if (!uniqueKnownStrings(entry.collected, level.hotspots.flatMap((hotspot) => hotspot.item ? [hotspot.item.id] : []))) throw new Error(`第 ${index + 1} 关背包记录损坏。`);
    const inspected = entry.inspected;
    if (level.hotspots.some((hotspot) => hotspot.item && (entry.collected as string[]).includes(hotspot.item.id) && !inspected.includes(hotspot.id))) throw new Error(`第 ${index + 1} 关物品缺少来源。`);
    if (!valuesAreValid(level, entry.mechanism)) throw new Error(`第 ${index + 1} 关机关记录损坏。`);
    if ((level.mechanism.kind === "selection" || level.mechanism.kind === "arrangement") && entry.mechanism.some((id) => id !== "empty" && !(entry.collected as string[]).includes(id))) throw new Error(`第 ${index + 1} 关机关物品不在背包中。`);
    if (typeof entry.solved !== "boolean" || typeof entry.cleared !== "boolean" || !Number.isInteger(entry.hintsUsed) || Number(entry.hintsUsed) < 0 || Number(entry.hintsUsed) > level.hints.length) throw new Error(`第 ${index + 1} 关状态损坏。`);
    if (!legacy && !uniqueKnownStrings(entry.sceneSteps, currentLevel.sceneInteractions.map((step) => step.id))) throw new Error(`第 ${index + 1} 关场景装置记录损坏。`);
    const room: TempleRoomState = { levelId: level.id, inspected: [...entry.inspected], collected: [...entry.collected], mechanism: [...entry.mechanism], solved: entry.solved, cleared: entry.cleared, hintsUsed: Number(entry.hintsUsed), sceneSteps: legacy ? [] : [...entry.sceneSteps as string[]] };
    if (!legacy) {
      for (const interaction of currentLevel.sceneInteractions) {
        if (room.sceneSteps.includes(interaction.id) && interaction.requires.steps?.some((id) => !room.sceneSteps.includes(id))) throw new Error(`第 ${index + 1} 关装置依赖状态矛盾。`);
      }
      if (currentLevel.hotspots.some((hotspot) => hotspot.item && room.collected.includes(hotspot.item.id) && hotspot.requiredSteps?.some((id) => !room.sceneSteps.includes(id)))) throw new Error(`第 ${index + 1} 关物品尚未显露。`);
    }
    if (room.solved && !matchesSolution(level, room)) throw new Error(`第 ${index + 1} 关机关完成状态矛盾。`);
    if (room.cleared && (!room.solved || !(value.completedLevels as number[]).includes(level.id))) throw new Error(`第 ${index + 1} 关开门状态矛盾。`);
    if (level.id > Math.min((value.completedLevels as number[]).length + 1, TEMPLE_LEVELS.length) && (room.inspected.length || room.collected.length || room.solved || room.cleared || room.hintsUsed || room.sceneSteps.length || !sameValues(room.mechanism, level.mechanism.initial))) throw new Error(`第 ${index + 1} 关尚未解锁，不能有探索记录。`);
    if (legacy) {
      // 已通过的旧谜题授予新增场景步骤，不撤销旧通关。第二关旧三声补上新增的羽翼。
      if (room.solved) {
        room.sceneSteps = currentLevel.sceneInteractions.map((step) => step.id);
        if (level.id === 2) room.mechanism = [...currentLevel.mechanism.solution];
      } else if (level.id === 1 && room.collected.includes("gate-key")) {
        // 旧版已拿到的钥匙仍保留；显露步骤视作在旧版中完成，安装仍须玩家执行。
        room.sceneSteps = ["turn-guardian", "sweep-sand"];
      }
    }
    return room;
  });
  return { version: 2, currentLevel: Number(value.currentLevel), completedLevels: [...value.completedLevels] as number[], rooms };
}

function browserStorage(): TempleStorage {
  return globalThis.localStorage;
}

export function loadTempleSave(storage?: TempleStorage): { save: TempleSave; warning?: string } {
  try {
    const target = storage ?? browserStorage();
    const raw = target.getItem(TEMPLE_SAVE_KEY);
    if (raw === null) return { save: createTempleSave() };
    try {
      const save = parseTempleSave(raw);
      return { save, ...(JSON.parse(raw).version === 1 ? { warning: "旧版进度已升级为三维探索存档；已通关记录、物品与当前关卡均保留。后续保存前会保留旧版原文。" } : {}) };
    }
    catch {
      const backup = target.getItem(TEMPLE_BACKUP_KEY);
      if (backup !== null) {
        try { return { save: parseTempleSave(backup), warning: "当前存档损坏，已读取上一次有效备份；原始数据仍保留，下次保存前会另行备份。" }; } catch { /* 保留损坏备份，开始新旅程。 */ }
      }
      return { save: createTempleSave(), warning: "存档损坏，已安全开始新旅程；原始数据仍保留，下次保存前会另行备份。" };
    }
  } catch {
    return { save: createTempleSave(), warning: "本地存储不可用。本次仍可游玩，进度可能无法在刷新后保留。" };
  }
}

/** localStorage 的单次写入是原子的。先保留旧有效数据或损坏原文，备份失败时拒绝覆盖。 */
export function saveTempleSave(save: TempleSave, storage?: TempleStorage): { ok: boolean; message?: string } {
  try {
    const raw = JSON.stringify(save);
    parseTempleSave(raw);
    const target = storage ?? browserStorage();
    const previous = target.getItem(TEMPLE_SAVE_KEY);
    if (previous === raw) return { ok: true };
    if (previous !== null) {
      let valid = true;
      try { parseTempleSave(previous); } catch { valid = false; }
      target.setItem(valid ? TEMPLE_BACKUP_KEY : TEMPLE_RECOVERY_KEY, previous);
    }
    target.setItem(TEMPLE_SAVE_KEY, raw);
    return { ok: true };
  } catch {
    return { ok: false, message: "进度保存失败，旧存档未被覆盖。当前游玩可继续，请勿关闭页面；检查浏览器存储空间或权限后重试。" };
  }
}
