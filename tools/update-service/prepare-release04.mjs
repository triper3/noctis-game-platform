// Release preparation consumes explicit native public contracts, never secrets.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createUpdateService } from './runtime.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const nativeArg = process.argv.find(arg => arg.startsWith('--native-root='));
assert(nativeArg, '--native-root=<existing ForestLetters project> is required');
const native = resolve(nativeArg.slice('--native-root='.length));
const output = resolve(here, 'releases/v0.4.0');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const records = [];
async function input(path) {
  const bytes = await readFile(resolve(native, path));
  records.push({ source: path, bytes: bytes.length, sha256: sha(bytes) });
  return { bytes, value: JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')) };
}
async function pin(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  try { await writeFile(path, bytes, { flag: 'wx' }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; assert.deepEqual(await readFile(path), Buffer.from(bytes), 'Different frozen release bytes; no overwrite: ' + path); }
}
const release = await input('Builds/Distribution/v0.4.0/manifest.json');
const hosting = await input('Builds/Distribution/v0.4.0/hosting.json');
const inventory = await input('Builds/Distribution/v0.4.0/game-files.json');
const delta = await input('Builds/Distribution/v0.4.0/delta-from-v0.3.0/delta-descriptor.json');
const candidate = await input('Builds/LauncherUpdate-20261020/current-production-candidate.json');
const key = (await readFile(resolve(native, 'Docs/UPDATE_SIGNING_PUBLIC_KEY.xml'), 'utf8')).replace(/^\uFEFF/, '').trim();
const keySHA = sha(Buffer.from(key, 'utf8'));
assert.equal(keySHA, 'a778a53e69ce65a5b3509088459486bc8782db75905a4aea222b6ca87aa4e4db');
assert.equal(release.value.version, '0.4.0'); assert.equal(release.value.parts.length, 103);
assert.equal(release.value.totalBytes, 2139911630); assert.equal(release.value.sha256, '59a0b07ee459e2074618e1056f1d777780b3040b7089d290a42f9f8ba9b27099');
assert.equal(inventory.value.files.length, 67); assert.equal(delta.value.files.files.length, 13);
assert.equal(delta.value.fromVersion, '0.3.0'); assert.equal(delta.value.release.parts.length, 99);
assert.equal(delta.value.release.totalBytes, 2061037711); assert.equal(delta.value.release.sha256, '35faaac375c7b12c85d0f1b8f850a81a1a21c951ebb8775e7ca9c930009c8bad');
assert.equal(candidate.value.launcherVersion, '0.5.0'); assert.equal(candidate.value.gameTargetVersion, '0.4.0');
assert.equal(candidate.value.bytes, 2438144); assert.equal(candidate.value.sha256, 'df8d66bb13bf258385a858d12d968ed4839f52e50a1dd04b549fb4bf77ec1685');
assert.equal(candidate.value.productionFeed, 'https://noctis-game-updates.xiaoandy16.chatgpt.site/stable.json');
const setup = await readFile(candidate.value.file); assert.equal(setup.length, candidate.value.bytes); assert.equal(sha(setup), candidate.value.sha256);
const template = {
  schema: 1, product: 'forest-letters', channel: 'stable',
  notes: '林间来信0.4：四位伙伴新增17段中文合成对白，牛、绿头鸭和红胸鸲新增9段真实录音选段。请先安装/升级0.5启动器，再在程序内下载并更新游戏。支持从已验证的0.3安装进行文件级增量：复用54个未变文件，更新13个改变文件；大资源包按整个文件下载，不是资源内部二进制差分。本次增量约2.06GB，全包约2.14GB，不能理解为只下载约13MB声音；首次安装或基线校验不符时使用完整包。存档独立保留。',
  game: { version: '0.4.0', minimumLauncher: '0.5.0', inventoryBase64: inventory.bytes.toString('base64'), inventorySHA: sha(inventory.bytes), savesFrom: '0.3.0', release: release.value, hosting: hosting.value, delta: delta.value },
  launcher: { version: '0.5.0', url: 'https://games.soldavia-demo.com/downloads/noctis/releases/v0.5.0/NoctisLauncherSetup.exe', bytes: candidate.value.bytes, sha256: candidate.value.sha256 },
};
const settings = { schema: 1, projectId: 'appgprj_6ad728699fd88191997729e8e1fe5e79', feed: candidate.value.productionFeed, sequenceBase: 400000000000, publicKeySHA256: keySHA };
createUpdateService({ template, publicKeyXml: key, sequenceBase: settings.sequenceBase });
const json = value => JSON.stringify(value, null, 2) + '\n';
await pin(resolve(output, 'template.json'), json(template));
await pin(resolve(output, 'public-key.xml'), key + '\n');
await pin(resolve(output, 'release-config.json'), json(settings));
const audit = { schema: 1, inputRecords: records, inventoryBase64RepresentsExactSourceBytes: true, inventorySHA: template.game.inventorySHA, publicKeyFingerprint: keySHA, templateBytes: Buffer.byteLength(JSON.stringify(template)), templateSHA256: sha(Buffer.from(json(template))), secretRead: false, signedLocallyWithProductionKey: false, deployed: false };
await pin(resolve(output, 'input-audit.json'), json(audit));
console.log(JSON.stringify({ ...audit, output }));
