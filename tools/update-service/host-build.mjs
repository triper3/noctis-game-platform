// Copied into the dedicated Site as build.mjs. All inputs are relative and public.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = dirname(fileURLToPath(import.meta.url));
const settings = JSON.parse(await readFile(resolve(root, 'release-config.json'), 'utf8'));
const hostingBytes = await readFile(resolve(root, '.openai/hosting.json'));
const hosting = JSON.parse(hostingBytes.toString('utf8'));
assert.equal(hosting.project_id, settings.projectId, 'Preserve the officially opened Site identity');
assert.equal(hosting.d1, null); assert.equal(hosting.r2, null);
assert(!hosting.static && !hosting.capabilities && !hosting.plugins && !hosting.connectors);
assert(Object.keys(hosting).every(key => ['project_id', 'd1', 'r2'].includes(key)));
assert.equal(settings.schema, 1);
const release = JSON.parse(await readFile(resolve(root, 'template.json'), 'utf8'));
const sequenceBases = { '0.4.0': 400000000000, '0.5.0': 500000000000, '0.6.0': 600000000000, '0.7.0': 700000000000 };
assert(Object.hasOwn(sequenceBases, release.game.version));
const deliveryRevision = settings.deliveryRevision || 0;
assert(Number.isInteger(deliveryRevision) && deliveryRevision >= 0 && deliveryRevision <= 8);
assert.equal(settings.sequenceBase, sequenceBases[release.game.version] + deliveryRevision * 10000000000);
assert.equal(settings.feed, 'https://noctis-game-updates.xiaoandy16.chatgpt.site/stable.json');

execFileSync(process.execPath, [resolve(root, 'build-service.mjs'),
  '--template=' + resolve(root, 'template.json'), '--public-key=' + resolve(root, 'public-key.xml'),
  '--sequence-base=' + settings.sequenceBase, '--output=' + resolve(root, 'dist/server/index.js')],
  { stdio: 'inherit', windowsHide: true });
const outputManifest = resolve(root, 'dist/.openai/hosting.json');
await mkdir(dirname(outputManifest), { recursive: true });
try { await writeFile(outputManifest, hostingBytes, { flag: 'wx' }); }
catch (error) {
  if (error.code !== 'EEXIST') throw error;
  assert.deepEqual(await readFile(outputManifest), hostingBytes, 'Existing artifact Site metadata differs; no overwrite');
}
