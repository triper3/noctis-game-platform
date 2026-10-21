// Copied into the dedicated Site as validate.mjs. No network or private input.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = dirname(fileURLToPath(import.meta.url));
const artifact = resolve(root, 'dist');
const files = [];
async function walk(directory, prefix = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    assert(!entry.isSymbolicLink());
    if (entry.isDirectory()) await walk(resolve(directory, entry.name), prefix + entry.name + '/');
    else { assert(entry.isFile()); files.push(prefix + entry.name); }
  }
}
await walk(artifact);
assert.deepEqual(files.sort(), ['.openai/hosting.json', 'server/index.js']);
const code = await readFile(resolve(artifact, 'server/index.js'), 'utf8');
// Runtime code contains PEM field labels for import, so reject serialized key
// material rather than those labels in source code.
assert(code.length > 1000 && !/-----BEGIN (?:RSA )?PRIVATE KEY-----\r?\n[A-Za-z0-9+/]/.test(code));
assert(!/<(?:D|P|Q)>[A-Za-z0-9+/=]+<\/(?:D|P|Q)>/.test(code));
assert(!/\bfrom\s+['"](?:node:|[A-Za-z]:\/|\.\.)/.test(code));
assert((await lstat(resolve(artifact, 'server/index.js'))).isFile());
const worker = (await import(pathToFileURL(resolve(artifact, 'server/index.js')))).default;
assert.equal(typeof worker.fetch, 'function');
const health = await worker.fetch(new Request('https://validation.invalid/health'), {});
assert.equal(health.status, 200);
const info = await health.json();
const config = JSON.parse(await readFile(resolve(root, 'release-config.json'), 'utf8'));
assert.equal(info.publicKeyFingerprint, config.publicKeySHA256);
const template = JSON.parse(await readFile(resolve(root, 'template.json'), 'utf8'));
assert.equal(info.gameVersion, template.game.version); assert.equal(info.launcherVersion, template.launcher.version);
assert.equal((await worker.fetch(new Request('https://validation.invalid/stable.json'), {})).status, 503);
assert.deepEqual(await readFile(resolve(artifact, '.openai/hosting.json')), await readFile(resolve(root, '.openai/hosting.json')));
console.log(JSON.stringify({ status: 'pass', files, bytes: Buffer.byteLength(code), sha256: createHash('sha256').update(code).digest('hex'), health: info, secretRead: false, deployed: false }));
