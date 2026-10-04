import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { applyFirstPersonLook, cameraRelativeMovement, FIRST_PERSON_EYE_HEIGHT, FIRST_PERSON_MAX_PITCH, firstPersonFocusScore, lookAtFirstPerson } from './first-person.ts';

test('first-person mouse look cannot flip or roll the camera and ignores invalid movement', () => {
  const up = applyFirstPersonLook({ yaw: 0, pitch: 0 }, 120, -99999);
  assert.ok(up.yaw < 0, 'mouse right faces right');
  assert.equal(up.pitch, FIRST_PERSON_MAX_PITCH);
  assert.equal(applyFirstPersonLook(up, 0, 99999).pitch, -FIRST_PERSON_MAX_PITCH);
  assert.deepEqual(applyFirstPersonLook(up, NaN, 0), up);
  assert.ok(Math.abs(applyFirstPersonLook(up, 999999, 0).yaw) <= Math.PI);
});

test('camera-relative walking follows yaw and diagonal input never accelerates movement', () => {
  assert.deepEqual(cameraRelativeMovement(0, -1, 0), { x: 0, z: -1 });
  const east = cameraRelativeMovement(0, -1, -Math.PI / 2);
  assert.ok(Math.abs(east.x - 1) < 1e-12 && Math.abs(east.z) < 1e-12);
  const diagonal = cameraRelativeMovement(1, -1, 2);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.z) - 1) < 1e-12);
  assert.deepEqual(cameraRelativeMovement(0, 0, 1), { x: 0, z: 0 });
});

test('reticle interactions reject occluded, distant, behind-camera and off-axis props', () => {
  const eye = { x: 0, y: FIRST_PERSON_EYE_HEIGHT, z: 0 }, look = { yaw: 0, pitch: 0 };
  assert.notEqual(firstPersonFocusScore(eye, { x: 0, y: 1.5, z: -2 }, look, false), null);
  assert.equal(firstPersonFocusScore(eye, { x: 0, y: 1.5, z: -2 }, look, true), null);
  assert.equal(firstPersonFocusScore(eye, { x: 0, y: 1.5, z: -5 }, look, false), null);
  assert.equal(firstPersonFocusScore(eye, { x: 0, y: 1.5, z: 1 }, look, false), null);
  assert.equal(firstPersonFocusScore(eye, { x: 2, y: 1.5, z: -1 }, look, false), null);
});

test('guided walking can face low mechanisms and the exit without changing the eye height', () => {
  const eye = { x: 0, y: FIRST_PERSON_EYE_HEIGHT, z: 3 };
  const low = { x: 2, y: 0.7, z: 1 }, look = lookAtFirstPerson(eye, low);
  assert.ok(look.yaw < 0 && look.pitch < 0);
  assert.notEqual(firstPersonFocusScore(eye, { x: 1.5, y: 0.7, z: 1.5 }, look, false), null);
  assert.equal(eye.y, FIRST_PERSON_EYE_HEIGHT);
  assert.ok(Math.abs(lookAtFirstPerson(eye, { x: 0, y: 100, z: 3 }).pitch) <= FIRST_PERSON_MAX_PITCH);
});
