import { getTempleLevel, TEMPLE_LEVELS } from '../levels.ts';
import type { TempleLevel } from '../levels.ts';
import type { TempleRoomState } from '../model.ts';

export interface GatePhase { readonly id: string; readonly from: number; readonly to: number; readonly feedback: string }
export interface MechanicalConfig {
  readonly levelId: number;
  readonly gateName: string;
  readonly gateDuration: number;
  readonly gate: { readonly name: string; readonly duration: number; readonly phases: readonly GatePhase[] };
  readonly stepFeedback: Readonly<Record<string, { readonly label: string; readonly pending: string; readonly complete: string }>>;
}

function immutable<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) immutable(child);
  }
  return value;
}

const GATES: readonly [name: string, seconds: number, release: string, movement: string, settle: string][] = [
  ['苔痕齿锁门', 4.6, '石钥带动三枚锁舌逐次退回。', '厚石门绕侧铰链展开。', '门铰落入限位，地面通路已清空。'],
  ['三盘共鸣门', 4.8, '三重门盘与完整回声同频，锁扣退出。', '门盘分别退入上、左、右三个门龛。', '共鸣止息，门盘固定在开启位置。'],
  ['棱镜虹膜门', 4.5, '镜光触及虹纹锁，六枚棱镜光闸解除。', '六枚棱镜闸片径向退开并扭转。', '折光闸片锁定，入口完整显露。'],
  ['配重升闸门', 5.2, '七重秤销抽出，链轮释放配重。', '配重下降，链条拉起竖向闸门。', '闸门落入上部卡座，底部净空完成。'],
  ['月水压闸门', 5.6, '月水进入压力槽，活塞抽出锁栓。', '圆形水闸绕侧轴缓缓旋开。', '压力稳定，水闸扣入开启限位。'],
  ['四符折栅门', 4.8, '棱光核释放日月守门图，四栅解扣。', '四片光栅依次折叠收入门侧。', '符灯稳定，折栅避开地面通路。'],
  ['星仪滚盘门', 5.4, '三重航向咬合驱动齿轮。', '巨型星盘沿门前平轨旋转滚向侧龛。', '轮齿入位，圆盘离开中央入口。'],
  ['四象祭翼门', 5.2, '四象祭火解开四道金属锁链。', '四片祭翼依次折起收入门楣。', '锁链垂落，祭翼停止转动。'],
  ['神谕拼片门', 5.4, '完整叙文解开各片隐藏卡扣。', '拼片分列退入门框的上下凹槽。', '碎片固定，金色接缝勾出开放通路。'],
  ['星渊螺旋归门', 6, '五重齿环依次咬合，机械心启动。', '八片螺旋闸瓣退入外环槽。', '归门环槽锁定，中央地面通路开启。'],
];

export const MECHANICAL_CONFIGS: readonly MechanicalConfig[] = immutable(TEMPLE_LEVELS.map((level, index) => {
  const [name, duration, release, movement, settle] = GATES[index];
  return {
    levelId: level.id, gateName: name, gateDuration: duration,
    gate: { name, duration, phases: [
      { id: 'release', from: 0, to: 0.28, feedback: release },
      { id: 'movement', from: 0.28, to: 0.92, feedback: movement },
      { id: 'settle', from: 0.92, to: 1, feedback: settle },
    ] },
    stepFeedback: Object.fromEntries(level.sceneInteractions.map(step => [step.id, { label: step.label, pending: step.description, complete: step.result }])),
  };
}));

export function getMechanicalConfig(levelId: number): MechanicalConfig {
  const config = MECHANICAL_CONFIGS.find(entry => entry.levelId === levelId);
  if (!config) throw new RangeError('机械关卡不存在。');
  return config;
}

/** Seconds, including final settling. Never remove collision before all moving parts finish. */
export function gateTimeline(duration: number, elapsed: number): { progress: number; passable: boolean; finished: boolean } {
  if (!Number.isFinite(duration) || duration <= 0) throw new RangeError('门动画时长必须为正数。');
  const progress = Number.isFinite(elapsed) ? Math.max(0, Math.min(1, elapsed / duration)) : 0;
  const finished = progress === 1;
  return { progress, passable: finished, finished };
}
export const deriveGateTimeline = gateTimeline;

export type WaterPort = 'north' | 'east' | 'south' | 'west';
export type WaterChannelValue = 'straight' | 'vertical' | 'right' | 'left';
export type WaterRoute = 'forward' | 'reverse';
export type WaterPoint = readonly [x: number, y: number, z: number];
type PortPair = readonly [WaterPort, WaterPort];

/** Authored Blender d05 geometry: north is -Z, centers are 0.8m apart. */
export const WATER_TOPOLOGY = immutable({
  waterY: 0.84,
  bayCenters: [[-0.8, 0.82, 0], [0, 0.82, 0], [0.8, 0.82, 0]] as readonly WaterPoint[],
  ports: { north: [0, 0, -0.36], east: [0.36, 0, 0], south: [0, 0, 0.36], west: [-0.36, 0, 0] } as Readonly<Record<WaterPort, WaterPoint>>,
  bridgeLength: 0.08,
  channels: [
    { straight: ['west', 'east'], vertical: ['north', 'south'], right: ['north', 'east'], left: ['south', 'east'] },
    { straight: ['west', 'east'], vertical: ['north', 'south'], right: ['north', 'east'], left: ['west', 'south'] },
    { straight: ['west', 'east'], vertical: ['north', 'south'], right: ['west', 'north'], left: ['west', 'south'] },
  ] as readonly Readonly<Record<WaterChannelValue, PortPair>>[],
  routes: {
    forward: { order: [0, 1, 2], entry: ['north', 'west', 'west'], exit: ['east', 'east', 'south'], source: [-0.8, 0.84, -0.72], sink: [0.8, 0.84, 0.72] },
    reverse: { order: [2, 1, 0], entry: ['east', 'east', 'north'], exit: ['south', 'west', 'west'], source: [0.8, 0.84, -0.72], sink: [-0.8, 0.84, 0.72] },
  } as Readonly<Record<WaterRoute, { order: readonly number[]; entry: readonly WaterPort[]; exit: readonly WaterPort[]; source: WaterPoint; sink: WaterPoint }>>,
});

export interface WaterConnection {
  channelId: string;
  value: string;
  ports: WaterPort[];
  entry: WaterPort;
  exit: WaterPort;
  reachable: boolean;
}
export interface WaterConnectivity {
  route: WaterRoute | 'broken';
  sourceRoute: WaterRoute;
  /** World order channel-1, channel-2, channel-3; not traversal order. */
  connectedSegments: [boolean, boolean, boolean];
  /** Zero-based world bay index of the first disconnection. */
  firstBreak: number | null;
  connections: WaterConnection[];
  /** Only the continuous, reachable prefix; never jumps across a broken bay. */
  points: WaterPoint[];
}

function portPosition(bay: number, port: WaterPort): WaterPoint {
  const center = WATER_TOPOLOGY.bayCenters[bay], offset = WATER_TOPOLOGY.ports[port];
  return [center[0] + offset[0], WATER_TOPOLOGY.waterY, center[2] + offset[2]];
}

function traceWaterRoute(values: readonly string[], route: WaterRoute): WaterConnectivity {
  const authored = WATER_TOPOLOGY.routes[route];
  const connectedSegments: [boolean, boolean, boolean] = [false, false, false];
  const connections = WATER_TOPOLOGY.channels.map((shapes, index) => ({
    channelId: `channel-${index + 1}`, value: values[index] ?? 'empty',
    ports: [...(shapes[values[index] as WaterChannelValue] ?? [])],
    entry: authored.entry[index], exit: authored.exit[index], reachable: false,
  }));
  const points: WaterPoint[] = [[...authored.source]];
  let firstBreak: number | null = null;
  for (const index of authored.order) {
    const connection = connections[index];
    const reachesNext = firstBreak === null && connection.ports.includes(connection.entry) && connection.ports.includes(connection.exit);
    if (!reachesNext) { if (firstBreak === null) firstBreak = index; continue; }
    connection.reachable = true; connectedSegments[index] = true;
    const center = WATER_TOPOLOGY.bayCenters[index];
    points.push(portPosition(index, connection.entry), [center[0], WATER_TOPOLOGY.waterY, center[2]], portPosition(index, connection.exit));
  }
  if (firstBreak === null) points.push([...authored.sink]);
  return { route: firstBreak === null ? route : 'broken', sourceRoute: route, connectedSegments, firstBreak, connections, points };
}

export function deriveWaterConnectivity(values: readonly string[], preferredRoute: WaterRoute = 'forward'): WaterConnectivity {
  const forward = traceWaterRoute(values, 'forward');
  if (forward.firstBreak === null) return forward;
  const reverse = traceWaterRoute(values, 'reverse');
  if (reverse.firstBreak === null) return reverse;
  return preferredRoute === 'reverse' ? reverse : forward;
}

export interface WaterVisualState extends WaterConnectivity {
  wheelInstalled: boolean;
  flushed: boolean;
  valveOpen: boolean;
  flowMode: WaterRoute | 'stopped';
  direction: -1 | 0 | 1;
}
export interface RoomVisualState {
  levelId: number;
  checkpoints: Record<string, boolean>;
  checkpointCount: number;
  values: string[];
  controlValues: Record<string, string>;
  dialAngles: Record<string, number>;
  selectedItems: string[];
  weightTotal: number;
  lamps: Record<string, boolean>;
  sequencePrefix: string[];
  sequenceMatchedPrefix: number;
  installedSlots: Record<string, string | null>;
  installedItems: string[];
  gate: { name: string; duration: number; solved: boolean; cleared: boolean };
  water: WaterVisualState | null;
}

const INSTALLATIONS: Readonly<Record<number, readonly [slot: string, item: string, step: string][]>> = immutable({
  1: [['key-lock', 'gate-key', 'insert-key']],
  2: [['resonance-seat', 'resonance-stone', 'mount-resonance']],
  3: [['focus-seat', 'focus-crystal', 'seat-crystal']],
  5: [['valve-wheel', 'water-wheel', 'fit-wheel']],
  6: [['light-seat', 'light-core', 'socket-core']],
  7: [['chart-clamp', 'star-chart', 'mount-chart']],
  8: [['fire-seat', 'ritual-flint', 'place-flint']],
  10: [['heart-seat', 'echo-seal', 'mount-seal']],
});
const WEIGHTS: Readonly<Record<string, number>> = immutable({ 'weight-one': 1, 'weight-two': 2, 'weight-three': 3, 'weight-five': 5 });

/** Projection only: never consumes an item, grants a step, or modifies puzzle input. */
export function deriveRoomVisualState(levelId: number, room: TempleRoomState): RoomVisualState {
  const level = getTempleLevel(levelId), config = getMechanicalConfig(levelId);
  if (room.levelId !== levelId) throw new RangeError('机械状态与关卡不一致。');
  const checkpoints = Object.fromEntries(level.sceneInteractions.map(step => [step.id, room.sceneSteps.includes(step.id)]));
  const values = [...room.mechanism], kind = level.mechanism.kind;
  const itemIds = level.hotspots.flatMap(hotspot => hotspot.item ? [hotspot.item.id] : []);
  const selectedItems = kind === 'selection' ? values.filter(id => itemIds.includes(id) && room.collected.includes(id)) : [];
  const controlValues: Record<string, string> = {}, dialAngles: Record<string, number> = {}, lamps: Record<string, boolean> = {};
  for (const [index, control] of level.mechanism.controls.entries()) {
    controlValues[control.id] = kind === 'dials' || kind === 'arrangement' ? values[index] ?? 'empty' : values.includes(control.id) ? control.id : 'empty';
    if (kind === 'dials') {
      const options = control.options ?? [];
      dialAngles[control.id] = Math.max(0, options.findIndex(option => option.value === values[index])) / Math.max(1, options.length) * Math.PI * 2;
    }
    if (kind === 'toggle') lamps[control.id] = values.includes(control.id);
  }
  const installedSlots: Record<string, string | null> = {};
  for (const [slot, item, step] of INSTALLATIONS[levelId] ?? []) installedSlots[slot] = checkpoints[step] && room.collected.includes(item) ? item : null;
  if (kind === 'selection') for (const control of level.mechanism.controls) installedSlots[control.id] = selectedItems.includes(control.id) ? control.id : null;
  if (kind === 'arrangement') for (const [index, control] of level.mechanism.controls.entries()) installedSlots[control.id] = values[index] !== 'empty' && room.collected.includes(values[index]) ? values[index] : null;
  const sequencePrefix = kind === 'sequence' ? [...values] : [];
  let sequenceMatchedPrefix = 0;
  while (sequenceMatchedPrefix < sequencePrefix.length && sequencePrefix[sequenceMatchedPrefix] === level.mechanism.solution[sequenceMatchedPrefix]) sequenceMatchedPrefix++;
  let water: WaterVisualState | null = null;
  if (levelId === 5) {
    const wheelInstalled = installedSlots['valve-wheel'] === 'water-wheel';
    const flushed = checkpoints['flush-outlet'], valveOpen = checkpoints['release-water'];
    const topology = deriveWaterConnectivity(values, valveOpen || flushed ? 'forward' : 'reverse');
    const flowMode = wheelInstalled && topology.route === 'forward' && valveOpen ? 'forward'
      : wheelInstalled && topology.route === 'reverse' && flushed ? 'reverse' : 'stopped';
    water = { ...topology, wheelInstalled, flushed, valveOpen, flowMode, direction: flowMode === 'forward' ? 1 : flowMode === 'reverse' ? -1 : 0 };
  }
  return {
    levelId, checkpoints, checkpointCount: Object.values(checkpoints).filter(Boolean).length,
    values, controlValues, dialAngles, selectedItems,
    weightTotal: selectedItems.reduce((total, id) => total + (WEIGHTS[id] ?? 0), 0), lamps,
    sequencePrefix, sequenceMatchedPrefix, installedSlots,
    installedItems: [...new Set(Object.values(installedSlots).filter((id): id is string => id !== null))],
    gate: { name: config.gate.name, duration: config.gate.duration, solved: room.solved, cleared: room.cleared }, water,
  };
}

export function deriveMechanicalState(level: TempleLevel | number, room: TempleRoomState): RoomVisualState {
  return deriveRoomVisualState(typeof level === 'number' ? level : level.id, room);
}
