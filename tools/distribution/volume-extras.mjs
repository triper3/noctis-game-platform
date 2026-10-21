import assert from 'node:assert/strict';

/** Explicit public allowlist for the native updater's extra delta tail; the
 * browser bridge remains pinned exclusively to the complete game ZIP. */
export function validateVolumeExtras(input, version, volume) {
  assert(input && typeof input === 'object' && !Array.isArray(input));
  assert.deepEqual(Object.keys(input).sort(), ['files', 'schema', 'version', 'volume']);
  const tailVolumes = { '0.4.0': 'x', '0.5.0': 'ag' };
  assert(Object.hasOwn(tailVolumes, version), 'Legacy immutable volumes cannot gain extra resources');
  assert.equal(volume, tailVolumes[version], 'Only the designated release tail volume carries extra resources');
  assert.equal(input.schema, 1); assert.equal(input.version, version); assert.equal(input.volume, volume);
  assert(Array.isArray(input.files) && input.files.length > 0 && input.files.length <= 12);
  const seen = new Set();
  const prefix = `downloads/forest-letters/releases/v${version}/`;
  const files = input.files.map(file => {
    assert(file && typeof file === 'object' && !Array.isArray(file));
    assert.deepEqual(Object.keys(file).sort(), ['bytes', 'path', 'sha256']);
    assert.equal(typeof file.path, 'string');
    assert(file.path.startsWith(prefix));
    assert(/^[A-Za-z0-9._/-]+\.zip\.part\d{3}$/.test(file.path));
    assert(file.path.split('/').every(segment => segment !== '' && segment !== '.' && segment !== '..'));
    assert(!seen.has(file.path)); seen.add(file.path);
    assert(Number.isSafeInteger(file.bytes) && file.bytes > 0 && file.bytes <= 20 * 1024 ** 2);
    assert(typeof file.sha256 === 'string' && /^[a-f0-9]{64}$/.test(file.sha256));
    return { path: file.path, bytes: file.bytes, sha256: file.sha256 };
  });
  return { schema: 1, version, volume, files };
}
