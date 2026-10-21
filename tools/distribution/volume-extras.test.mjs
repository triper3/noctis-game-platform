import assert from 'node:assert/strict';
import test from 'node:test';
import { validateVolumeExtras } from './volume-extras.mjs';

const valid = () => ({ schema: 1, version: '0.4.0', volume: 'x', files: [{
  path: 'downloads/forest-letters/releases/v0.4.0/ForestLetters-Delta-from-v0.3.0.zip.part099', bytes: 1234, sha256: 'a'.repeat(64),
}] });
test('delta tail is a bounded explicit new-volume resource and does not mutate input', () => {
  const input = valid(), before = structuredClone(input);
  assert.deepEqual(validateVolumeExtras(input, '0.4.0', 'x'), before); assert.deepEqual(input, before);
  assert.throws(() => validateVolumeExtras(input, '0.3.0', 'o'));
  assert.throws(() => validateVolumeExtras(input, '0.4.0', 'p'));
});
test('extra resources reject traversal, cross-origin, source/config/secret paths and duplicates', () => {
  for (const path of ['../secret.zip.part099', '/downloads/a.zip.part099', 'https://evil.invalid/a.zip.part099',
    'downloads/forest-letters/releases/v0.4.0/../secret.zip.part099', 'downloads/forest-letters/releases/v0.4.0/%2e%2e/a.zip.part099',
    'downloads/forest-letters/releases/v0.4.0/.env', 'downloads/forest-letters/releases/v0.3.0/a.zip.part099']) {
    const value = valid(); value.files[0].path = path; assert.throws(() => validateVolumeExtras(value, '0.4.0', 'x'));
  }
  const duplicate = valid(); duplicate.files.push({ ...duplicate.files[0] }); assert.throws(() => validateVolumeExtras(duplicate, '0.4.0', 'x'));
  const privateField = valid(); privateField.files[0].sourcePath = 'E:/private'; assert.throws(() => validateVolumeExtras(privateField, '0.4.0', 'x'));
});
test('extra resources require real bounded bytes and complete lowercase hashes', () => {
  for (const bytes of [0, -1, 0.5, 20 * 1024 ** 2 + 1, '123', NaN]) {
    const value = valid(); value.files[0].bytes = bytes; assert.throws(() => validateVolumeExtras(value, '0.4.0', 'x'));
  }
  for (const sha256 of ['', 'a'.repeat(63), 'g'.repeat(64), 'A'.repeat(64)]) {
    const value = valid(); value.files[0].sha256 = sha256; assert.throws(() => validateVolumeExtras(value, '0.4.0', 'x'));
  }
});

test('0.5 tail uses AG independently; immutable 0.4 remains restricted to X', () => {
  const input = valid(); input.version = '0.5.0'; input.volume = 'ag';
  input.files[0].path = input.files[0].path.replace('v0.4.0', 'v0.5.0');
  assert.deepEqual(validateVolumeExtras(input, '0.5.0', 'ag'), input);
  for (const [version, volume] of [['0.5.0', 'x'], ['0.5.0', 'af'], ['0.4.0', 'ag'], ['0.3.0', 'ag']]) {
    assert.throws(() => validateVolumeExtras(input, version, volume));
  }
});
