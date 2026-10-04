import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { getTempleLevel, TEMPLE_LEVELS } from '../levels.ts';
import { createTempleSave, dispatchTempleAction, getLevelState, parseTempleSave } from '../model.ts';
import type { TempleRoomState, TempleSave } from '../model.ts';
import { deriveMechanicalState, deriveRoomVisualState, deriveWaterConnectivity, gateTimeline, getMechanicalConfig, MECHANICAL_CONFIGS, WATER_TOPOLOGY } from './mechanics-state.ts';
import type { WaterPoint } from './mechanics-state.ts';

function freshRoom(levelId: number): TempleRoomState {
  return structuredClone(createTempleSave().rooms[levelId - 1]);
}
function saveAt(levelId: number, room: TempleRoomState): TempleSave {
  const save = createTempleSave();
  save.currentLevel = levelId;
  save.completedLevels = Array.from({ length: levelId - 1 }, (_, index) => index + 1);
  for (const previous of save.rooms.slice(0, levelId - 1)) {
    const level = getTempleLevel(previous.levelId);
    previous.inspected = level.hotspots.map(h => h.id);
    previous.collected = level.hotspots.flatMap(h => h.item ? [h.item.id] : []);
    previous.mechanism = [...level.mechanism.solution];
    previous.sceneSteps = level.sceneInteractions.map(step => step.id);
    previous.solved = true; previous.cleared = true;
  }
  save.rooms[levelId - 1] = structuredClone(room);
  return parseTempleSave(JSON.stringify(save));
}
function closePoint(actual: WaterPoint, expected: WaterPoint) {
  assert.ok(actual.every((value, index) => Math.abs(value - expected[index]) < 1e-10), `${actual} != ${expected}`);
}
function distance(a: WaterPoint, b: WaterPoint) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

test('ten gates have distinct names, complete phase coverage and authored 4–6 second durations', () => {
  assert.equal(MECHANICAL_CONFIGS.length, 10);
  assert.equal(new Set(MECHANICAL_CONFIGS.map(config => config.gateName)).size, 10);
  assert.equal(TEMPLE_LEVELS.flatMap(level => level.sceneInteractions).length, 30);
  assert.equal(TEMPLE_LEVELS.flatMap(level => level.hotspots.filter(h => h.item)).length, 16);
  for (const level of TEMPLE_LEVELS) {
    const config = getMechanicalConfig(level.id);
    assert.ok(config.gate.duration >= 4 && config.gate.duration <= 6);
    assert.equal(config.gateDuration, config.gate.duration);
    assert.deepEqual(Object.keys(config.stepFeedback), level.sceneInteractions.map(step => step.id));
    assert.equal(config.gate.phases[0].from, 0);
    assert.equal(config.gate.phases.at(-1)!.to, 1);
    for (const [index, phase] of config.gate.phases.entries()) {
      assert.ok(phase.to > phase.from && phase.feedback.length > 0);
      if (index) assert.equal(phase.from, config.gate.phases[index - 1].to);
    }
    assert.ok(Object.isFrozen(config.gate.phases));
  }
  assert.throws(() => getMechanicalConfig(11), RangeError);
});

test('forward and reverse water routes join the real Blender ports and both 8cm bridges', () => {
  const forward = deriveWaterConnectivity(['right', 'straight', 'left']);
  assert.equal(forward.route, 'forward');
  assert.deepEqual(forward.connectedSegments, [true, true, true]);
  assert.equal(forward.firstBreak, null);
  closePoint(forward.points[0], [-0.8, 0.84, -0.72]);
  closePoint(forward.points[1], [-0.8, 0.84, -0.36]);
  closePoint(forward.points.at(-1)!, [0.8, 0.84, 0.72]);
  assert.ok(Math.abs(distance(forward.points[3], forward.points[4]) - 0.08) < 1e-10);
  assert.ok(Math.abs(distance(forward.points[6], forward.points[7]) - 0.08) < 1e-10);
  const reverse = deriveWaterConnectivity(['left', 'straight', 'right']);
  assert.equal(reverse.route, 'reverse');
  closePoint(reverse.points[0], [0.8, 0.84, -0.72]);
  closePoint(reverse.points.at(-1)!, [-0.8, 0.84, 0.72]);
  assert.ok(reverse.points[1][0] > reverse.points[4][0], 'reverse traverses right bay before middle bay');
  assert.ok(Math.abs(distance(reverse.points[3], reverse.points[4]) - WATER_TOPOLOGY.bridgeLength) < 1e-10);
  assert.ok(forward.points.every(point => point[1] === 0.84));
});

test('all 64 legal water arrangements admit only the two authored through-routes', () => {
  const values = ['straight', 'vertical', 'right', 'left'];
  let connected = 0;
  for (const a of values) for (const b of values) for (const c of values) {
    const route = deriveWaterConnectivity([a, b, c]);
    const expected = a === 'right' && b === 'straight' && c === 'left' ? 'forward'
      : a === 'left' && b === 'straight' && c === 'right' ? 'reverse' : 'broken';
    assert.equal(route.route, expected, `${a}/${b}/${c}`);
    if (route.route !== 'broken') connected++;
  }
  assert.equal(connected, 2);
});

test('water stops at the first disconnected bay and never reaches a later visually connected segment', () => {
  const forward = deriveWaterConnectivity(['right', 'vertical', 'left'], 'forward');
  assert.equal(forward.route, 'broken');
  assert.equal(forward.firstBreak, 1);
  assert.deepEqual(forward.connectedSegments, [true, false, false]);
  assert.equal(forward.points.length, 4);
  closePoint(forward.points.at(-1)!, [-0.44, 0.84, 0]);
  const reverse = deriveWaterConnectivity(['left', 'vertical', 'right'], 'reverse');
  assert.equal(reverse.firstBreak, 1);
  assert.deepEqual(reverse.connectedSegments, [false, false, true]);
  assert.equal(reverse.connections[0].reachable, false);
  assert.equal(deriveWaterConnectivity(['right', 'straight', 'right']).firstBreak, 2);
  assert.deepEqual(deriveWaterConnectivity([], 'reverse').connectedSegments, [false, false, false]);
});

test('real model input changes preserve flushing while valve state and actual connectivity determine water flow', () => {
  const room = freshRoom(5);
  room.inspected = ['map', 'wheel', 'outlet', 'channels']; room.collected = ['water-wheel'];
  room.sceneSteps = ['fit-wheel', 'flush-outlet']; room.mechanism = ['left', 'straight', 'right'];
  let save = saveAt(5, room);
  const reverse = deriveRoomVisualState(5, getLevelState(save)).water!;
  assert.equal(reverse.flushed, true); assert.equal(reverse.flowMode, 'reverse'); assert.equal(reverse.direction, -1);
  const moved = dispatchTempleAction(save, { type: 'operate', controlId: 'channel-1' });
  assert.equal(moved.ok, true); save = moved.save;
  const changed = deriveRoomVisualState(5, getLevelState(save));
  assert.equal(changed.checkpoints['flush-outlet'], true);
  assert.equal(changed.water!.flushed, true); assert.equal(changed.water!.flowMode, 'stopped');
  save = dispatchTempleAction(save, { type: 'setMechanism', values: ['right', 'straight', 'left'] }).save;
  assert.equal(deriveRoomVisualState(5, getLevelState(save)).water!.flowMode, 'stopped', 'connected pipe does not open an unoperated valve');
  const opened = dispatchTempleAction(save, { type: 'interact', interactionId: 'release-water' });
  assert.equal(opened.ok, true); save = opened.save;
  const flowing = deriveRoomVisualState(5, getLevelState(save));
  assert.equal(flowing.water!.flowMode, 'forward'); assert.equal(flowing.water!.direction, 1);
  assert.equal(flowing.installedSlots['valve-wheel'], 'water-wheel');
  save = dispatchTempleAction(save, { type: 'setMechanism', values: ['right', 'vertical', 'left'] }).save;
  const blocked = deriveRoomVisualState(5, getLevelState(save));
  assert.equal(blocked.checkpointCount, 3); assert.equal(blocked.water!.valveOpen, true);
  assert.equal(blocked.water!.flowMode, 'stopped'); assert.deepEqual(blocked.water!.connectedSegments, [true, false, false]);
  assert.deepEqual(getLevelState(save).collected, ['water-wheel']);
  assert.deepEqual(parseTempleSave(JSON.stringify(save)), save, 'schema2 remains valid after post-checkpoint input changes');
});

test('six-weight calibration and recorded lamp pulse survive subsequent reversible inputs', () => {
  const balance = freshRoom(4);
  balance.inspected = ['scale', 'stone-one', 'stone-two', 'stone-five'];
  balance.collected = ['weight-one', 'weight-two', 'weight-five'];
  balance.sceneSteps = ['release-scale', 'zero-scale']; balance.mechanism = ['weight-one', 'weight-five'];
  let save = saveAt(4, balance);
  assert.equal(deriveRoomVisualState(4, getLevelState(save)).weightTotal, 6);
  save = dispatchTempleAction(save, { type: 'operate', controlId: 'weight-one' }).save;
  save = dispatchTempleAction(save, { type: 'operate', controlId: 'weight-two' }).save;
  const seven = deriveRoomVisualState(4, getLevelState(save));
  assert.equal(seven.weightTotal, 7); assert.equal(seven.checkpoints['zero-scale'], true);
  assert.equal(seven.installedSlots['weight-one'], null); assert.equal(seven.installedSlots['weight-two'], 'weight-two');
  const lights = freshRoom(6);
  lights.inspected = ['prism', 'rule', 'target']; lights.collected = ['light-core'];
  lights.sceneSteps = ['socket-core', 'record-pulse']; lights.mechanism = ['sun', 'river'];
  save = dispatchTempleAction(saveAt(6, lights), { type: 'clearMechanism' }).save;
  const dark = deriveRoomVisualState(6, getLevelState(save));
  assert.equal(dark.checkpoints['record-pulse'], true);
  assert.deepEqual(dark.lamps, { sun: false, river: false, moon: false, mountain: false });
  save = dispatchTempleAction(save, { type: 'setMechanism', values: ['sun', 'moon'] }).save;
  assert.deepEqual(deriveRoomVisualState(6, getLevelState(save)).lamps, { sun: true, river: false, moon: true, mountain: false });
});

test('dial angles, repeated sequence symbols and exact installed mural slots restore current inputs', () => {
  const mirrors = freshRoom(3); mirrors.mechanism = ['east', 'south', 'west'];
  assert.deepEqual(deriveRoomVisualState(3, mirrors).dialAngles, { 'mirror-1': Math.PI / 2, 'mirror-2': Math.PI, 'mirror-3': Math.PI * 1.5 });
  const mural = freshRoom(2); mural.mechanism = ['dawn', 'feather', 'star', 'feather'];
  assert.equal(deriveRoomVisualState(2, mural).sequenceMatchedPrefix, 4);
  assert.deepEqual(deriveRoomVisualState(2, mural).sequencePrefix, mural.mechanism);
  mural.mechanism = ['dawn', 'moon']; assert.equal(deriveRoomVisualState(2, mural).sequenceMatchedPrefix, 1);
  const memory = freshRoom(9); memory.collected = ['shard-star', 'shard-rain'];
  memory.sceneSteps = ['brace-mural', 'fix-foundation']; memory.mechanism = ['shard-star', 'shard-rain', 'empty', 'empty'];
  assert.deepEqual(deriveRoomVisualState(9, memory).installedSlots, { 'slot-1': 'shard-star', 'slot-2': 'shard-rain', 'slot-3': null, 'slot-4': null });
});

test('restoring all ten rooms projects stable checkpoints without rewards, consumption or shared mutable input', () => {
  for (const level of TEMPLE_LEVELS) {
    const room = freshRoom(level.id);
    room.inspected = level.hotspots.map(h => h.id); room.collected = level.hotspots.flatMap(h => h.item ? [h.item.id] : []);
    room.sceneSteps = level.sceneInteractions.map(step => step.id); room.mechanism = [...level.mechanism.solution];
    room.solved = true; room.cleared = true;
    const snapshot = JSON.stringify(room);
    const visual = deriveRoomVisualState(level.id, room);
    assert.equal(visual.checkpointCount, 3); assert.equal(visual.gate.cleared, true);
    assert.ok(Object.values(visual.checkpoints).every(Boolean));
    assert.deepEqual(deriveMechanicalState(level, room), visual);
    assert.equal(JSON.stringify(room), snapshot);
    visual.values.push('not-a-reward'); visual.installedItems.push('not-a-reward');
    assert.equal(JSON.stringify(room), snapshot);
    assert.equal(deriveRoomVisualState(level.id, room).values.includes('not-a-reward'), false);
  }
  assert.throws(() => deriveRoomVisualState(1, freshRoom(2)), RangeError);
  const uncollected = freshRoom(5); uncollected.sceneSteps = ['fit-wheel'];
  assert.equal(deriveRoomVisualState(5, uncollected).installedSlots['valve-wheel'], null, 'projection does not fabricate a missing item');
});

test('gate collision remains blocking through movement and settling, and invalid clocks cannot open it', () => {
  for (const config of MECHANICAL_CONFIGS) {
    const duration = config.gate.duration;
    for (const fraction of [0, 0.28, 0.5, 0.92, 0.999]) {
      const timeline = gateTimeline(duration, duration * fraction);
      assert.equal(timeline.passable, false); assert.equal(timeline.finished, false);
    }
    assert.deepEqual(gateTimeline(duration, duration), { progress: 1, passable: true, finished: true });
    assert.equal(gateTimeline(duration, duration + 5).progress, 1);
  }
  assert.equal(gateTimeline(5, -1).progress, 0);
  assert.equal(gateTimeline(5, NaN).passable, false);
  assert.equal(gateTimeline(5, Infinity).passable, false);
  assert.throws(() => gateTimeline(0, 5), RangeError);
});
