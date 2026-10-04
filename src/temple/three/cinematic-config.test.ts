import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEMPLE_LEVELS } from '../levels.ts';
import { TEMPLE_SPATIAL_LEVELS } from '../spatial-levels.ts';
import { CINEMATIC_THEMES, cinematicDelta, getCinematicBudget, getCinematicConfig } from './cinematic-config.ts';
import { createCinematicEnvironment } from './cinematic-environment.ts';
import { Group, PerspectiveCamera, Scene } from 'three';

test('ten authored atmospheres reflect courtyard, moonwater and cosmic illustrations', () => {
  assert.equal(Object.keys(CINEMATIC_THEMES).length, 10);
  assert.equal(CINEMATIC_THEMES.moss.sky, 'daylight');
  assert.equal(CINEMATIC_THEMES.water.sky, 'moonlight');
  assert.equal(CINEMATIC_THEMES.water.water, true);
  assert.equal(CINEMATIC_THEMES.library.atmosphere, 'fireflies');
  assert.equal(CINEMATIC_THEMES.ritual.atmosphere, 'embers');
  assert.equal(CINEMATIC_THEMES.observatory.sky, 'nebula');
  assert.equal(CINEMATIC_THEMES.oracle.sky, 'daylight');
  assert.ok(CINEMATIC_THEMES.heart.brightness > CINEMATIC_THEMES.oracle.brightness);
});

test('all shafts have a visible architectural source, all scenic water is outside flat walk bounds', () => {
  for (const spatial of TEMPLE_SPATIAL_LEVELS) {
    const config = getCinematicConfig(spatial);
    assert.equal(config.sources.length, 1);
    assert.equal(config.sources[0], config.roofSource);
    assert.equal(config.roofSource.occlusion, 'architecture-oculus');
    assert.ok(config.roofSource.position[1] >= 12);
    assert.ok(config.roofSource.range >= config.roofSource.position[1]);
    for (const channel of config.waterChannels) assert.ok(Math.abs(channel.x) - channel.width / 2 > spatial.size.width / 2);
    assert.ok(Object.isFrozen(config));
  }
});

test('quality controls bound decorative work and reduced motion freezes atmospheric simulation', () => {
  let last = 0;
  for (const quality of ['low', 'medium', 'high'] as const) {
    const budget = getCinematicBudget(quality);
    assert.ok(budget.particles > last); last = budget.particles;
    assert.ok(budget.particles <= 280);
    assert.equal(getCinematicBudget(quality, true).animationRate, 0);
    assert.ok(getCinematicBudget(quality, true).particles <= 40);
  }
  assert.equal(cinematicDelta(100), .05);
  assert.equal(cinematicDelta(NaN), 0);
  assert.equal(cinematicDelta(-1), 0);
});

test('atmosphere lifecycle is independent of room state, pause-safe and idempotently disposable', () => {
  const scene = new Scene(), room = new Group(), unrelated = new Group(); scene.add(room, unrelated);
  const original = structuredClone(TEMPLE_SPATIAL_LEVELS[4]);
  const environment = createCinematicEnvironment(scene, room, new PerspectiveCamera(), TEMPLE_LEVELS[4], TEMPLE_SPATIAL_LEVELS[4]);
  assert.ok(environment.group.getObjectByName('all-around-temple-sky'));
  assert.ok(environment.group.getObjectByName(environment.config.roofSource.lightId));
  assert.equal(environment.group.userData.visualOnly, true);
  environment.update(.025); assert.equal(environment.stats().elapsed, .025);
  environment.setPaused(true); environment.update(10, 500); assert.equal(environment.stats().elapsed, .025);
  environment.setPaused(false); environment.setOptions('low', true); environment.update(1); assert.equal(environment.stats().elapsed, .025);
  assert.equal(environment.stats().particles, 40);
  assert.ok(environment.stats().meshes <= 20);
  assert.deepEqual(TEMPLE_SPATIAL_LEVELS[4], original);
  environment.dispose(); environment.dispose(); assert.equal(room.children.length, 0); assert.equal(scene.children.includes(unrelated), true); assert.equal(environment.stats().disposed, true);
});
