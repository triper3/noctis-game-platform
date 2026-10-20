import assert from 'node:assert/strict';
import { webcrypto, createHash, randomUUID } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createUpdateService } from './runtime.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, 'output', Date.now() + '-' + randomUUID().slice(0, 8));
await mkdir(out, { recursive: true });
const root = 'E:/UnrealProjects/ForestLetters';
const contract = resolve(root, 'Tools/Launcher/EmbeddedContracts/v0.3.0');
const inventory = await readFile(resolve(contract, 'game-files.json'));
const release = JSON.parse(await readFile(resolve(contract, 'release.json'), 'utf8'));
const hosting = JSON.parse(await readFile(resolve(contract, 'hosting.json'), 'utf8'));
const sha = value => createHash('sha256').update(value).digest('hex');
const template = { schema: 1, product: 'forest-letters', channel: 'stable', notes: 'Local WebCrypto to .NET verification fixture.',
  game: { version: release.version, minimumLauncher: '0.4.0', inventoryBase64: inventory.toString('base64'), inventorySHA: sha(inventory), savesFrom: '0.2.0', release, hosting },
  launcher: { version: '0.4.0', url: 'https://games.soldavia-demo.com/downloads/noctis/releases/v0.4.0/NoctisLauncherSetup.exe', bytes: 2374656, sha256: '0'.repeat(64) },
};
const pair = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pub = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
const decodeUrl = value => Buffer.from(value, 'base64url').toString('base64');
const xml = `<RSAKeyValue><Modulus>${decodeUrl(pub.n)}</Modulus><Exponent>${decodeUrl(pub.e)}</Exponent></RSAKeyValue>`;
const pkcs8 = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', pair.privateKey));
const pem = `-----BEGIN PRIVATE KEY-----\n${pkcs8.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----`;
const env = { UPDATE_SIGNING_PRIVATE_KEY_PKCS8: pem };
let now = Math.floor(Date.now() / 1000) * 1000;
const sequenceBase = 400000000000;
const service = createUpdateService({ template, publicKeyXml: xml, sequenceBase }, { crypto: webcrypto, now: () => now });
const checks = [];
async function check(name, fn) { await fn(); checks.push({ name, passed: true }); }
async function get(path, environment = env, method = 'GET', body) {
  return service.fetch(new Request('https://unit-test.invalid' + path, { method, ...(body === undefined ? {} : { body }) }), environment);
}
let envelope, envelopeText;
await check('fixed public health has only fingerprint and version metadata', async () => {
  const response = await get('/health', {}); assert.equal(response.status, 200);
  const health = await response.json();
  assert.deepEqual(Object.keys(health).sort(), ['service', 'serviceVersion', 'publicKeyFingerprint', 'gameVersion', 'launcherVersion'].sort());
  assert.equal(health.publicKeyFingerprint, sha(xml));
});
await check('RSA3072 signed feed no-store without CORS wildcard', async () => {
  const response = await get('/stable.json'); assert.equal(response.status, 200);
  assert.match(response.headers.get('Cache-Control'), /no-store/);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
  envelopeText = await response.text(); envelope = JSON.parse(envelopeText);
  const payload = Buffer.from(envelope.payload, 'base64');
  assert.equal(envelope.keyId, sha(xml)); assert.equal(envelope.algorithm, 'RSA-3072-SHA256');
  assert.equal(Buffer.from(envelope.signature, 'base64').length, 384);
  assert(await webcrypto.subtle.verify('RSASSA-PKCS1-v1_5', pair.publicKey, Buffer.from(envelope.signature, 'base64'), Buffer.concat([Buffer.from('NOCTIS-UPDATE-V1\n'), payload])));
  const doc = JSON.parse(payload); assert.equal(doc.sequence, sequenceBase + now / 1000);
  assert.equal(Date.parse(doc.expiresAt) - Date.parse(doc.issuedAt), 7 * 86400 * 1000);
  assert(doc.issuedAt.endsWith('Z') && doc.expiresAt.endsWith('Z'));
  assert.deepEqual(doc.game, template.game); assert.deepEqual(doc.launcher, template.launcher);
});
await check('same UTC second is byte-for-byte deterministic', async () => { assert.equal(await (await get('/stable.json')).text(), envelopeText); });
await check('separate Worker isolates produce identical same-second envelopes', async () => {
  const isolated = createUpdateService({ template, publicKeyXml: xml, sequenceBase }, { crypto: webcrypto, now: () => now });
  const reply = await isolated.fetch(new Request('https://unit-test.invalid/stable.json'), env);
  assert.equal(await reply.text(), envelopeText);
});
await check('next second advances sequence and preserves immutable release', async () => {
  now += 1000; const doc = JSON.parse(Buffer.from((await (await get('/stable.json')).json()).payload, 'base64'));
  assert.equal(doc.sequence, sequenceBase + now / 1000); assert.deepEqual(doc.game, template.game); now -= 1000;
});
await check('arbitrary POST bodies cannot request signatures', async () => { assert.equal((await get('/stable.json', env, 'POST', '{"game":{"url":"https://evil.invalid"}}')).status, 405); });
await check('query and unknown paths cannot mutate signing input', async () => {
  assert.equal((await get('/stable.json?payload=evil')).status, 400);
  assert.equal((await get('/sign')).status, 404);
  assert.equal((await get('/private-key')).status, 404);
});
await check('HEAD has no body and OPTIONS is denied', async () => {
  assert.equal(await (await get('/stable.json', env, 'HEAD')).text(), '');
  assert.equal((await get('/stable.json', env, 'OPTIONS')).status, 405);
});
await check('missing or malformed private secret fails closed without disclosure', async () => {
  for (const bad of [{}, { UPDATE_SIGNING_PRIVATE_KEY_PKCS8: 'x'.repeat(1300) }]) {
    const reply = await get('/stable.json', bad); assert.equal(reply.status, 503);
    assert.equal(await reply.text(), JSON.stringify({ error: 'Signed update feed temporarily unavailable' }));
  }
});
await check('wrong RSA key cannot sign under pinned public fingerprint', async () => {
  const other = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const wrong = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', other.privateKey)).toString('base64');
  assert.equal((await get('/stable.json', { UPDATE_SIGNING_PRIVATE_KEY_PKCS8: wrong })).status, 503);
});
await check('private XML and unsafe sequence configuration are rejected', async () => {
  assert.throws(() => createUpdateService({ template, publicKeyXml: xml.replace('</RSAKeyValue>', '<D>AA==</D></RSAKeyValue>'), sequenceBase }));
  assert.throws(() => createUpdateService({ template, publicKeyXml: xml, sequenceBase: Number.MAX_SAFE_INTEGER }));
  assert.throws(() => createUpdateService({ template: { ...template, issuedAt: 'untrusted' }, publicKeyXml: xml, sequenceBase }));
});

// Only public fixtures leave this process. The ephemeral development private key
// is never written, logged, passed as an argument, or sent to a cloud service.
const fixture = resolve(out, 'worker-envelope.json'), trust = resolve(out, 'trust.json');
await writeFile(fixture, envelopeText);
await writeFile(resolve(out, 'public-key.xml'), xml);
await writeFile(resolve(out, 'template.json'), JSON.stringify(template));
await writeFile(trust, JSON.stringify({ schema: 1, enabled: true, development: false, channel: 'stable',
  feed: 'https://games.soldavia-demo.com/downloads/noctis/updates/stable.json', publicKeyXml: xml }));
const launcherArg = process.argv.find(arg => arg.startsWith('--launcher='));
const launcher = launcherArg ? resolve(launcherArg.slice('--launcher='.length)) : resolve(root, 'Builds/LauncherUpdate-20261020/candidate-v3/NoctisLauncherSetup.exe');
await check('real .NET launcher verifies WebCrypto envelope and all release contracts', async () => {
  const proofPath = resolve(out, 'dotnet-proof.json');
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', resolve(here, 'verify-dotnet.ps1'),
    '-EnvelopePath', fixture, '-TrustPath', trust, '-LauncherPath', launcher, '-ProofPath', proofPath], { encoding: 'utf8', timeout: 30000, windowsHide: true });
  const proof = JSON.parse((await readFile(proofPath, 'utf8')).replace(/^\uFEFF/, ''));
  assert.equal(proof.success, true); assert.equal(proof.inventoryFiles, 64);
});
await check('single-file Worker bundle imports and signs the same envelope', async () => {
  const worker = resolve(out, 'worker-bundle.mjs');
  execFileSync(process.execPath, [resolve(here, 'build-service.mjs'), `--template=${resolve(out, 'template.json')}`,
    `--public-key=${resolve(out, 'public-key.xml')}`, `--sequence-base=${sequenceBase}`, `--output=${worker}`], { encoding: 'utf8', timeout: 30000, windowsHide: true });
  execFileSync(process.execPath, [resolve(here, 'build-service.mjs'), `--template=${resolve(out, 'template.json')}`,
    `--public-key=${resolve(out, 'public-key.xml')}`, `--sequence-base=${sequenceBase}`, `--output=${worker}`], { encoding: 'utf8', timeout: 30000, windowsHide: true });
  const changedTemplate = resolve(out, 'different-template.json');
  await writeFile(changedTemplate, JSON.stringify({ ...template, notes: 'Different input must not replace an existing Worker.' }));
  assert.throws(() => execFileSync(process.execPath, [resolve(here, 'build-service.mjs'), `--template=${changedTemplate}`,
    `--public-key=${resolve(out, 'public-key.xml')}`, `--sequence-base=${sequenceBase}`, `--output=${worker}`], { encoding: 'utf8', timeout: 30000, windowsHide: true, stdio: 'pipe' }));
  const bundled = (await import(pathToFileURL(worker))).default;
  const response = await bundled.fetch(new Request('https://unit-test.invalid/stable.json'), env);
  assert.equal(response.status, 200);
  const actual = await response.json(), payload = Buffer.from(actual.payload, 'base64');
  assert(await webcrypto.subtle.verify('RSASSA-PKCS1-v1_5', pair.publicKey, Buffer.from(actual.signature, 'base64'), Buffer.concat([Buffer.from('NOCTIS-UPDATE-V1\n'), payload])));
  assert.deepEqual(JSON.parse(payload).game, template.game);
  const code = await readFile(worker, 'utf8'); assert(!code.includes(pem)); assert(!code.includes(pkcs8.toString('base64'))); assert(!code.includes('Different input must not replace an existing Worker.'));
});
const result = { success: true, checks, passed: checks.length, failed: 0, output: out, fixture, trust,
  scope: 'Ephemeral development key, fixed03 release fixture, actual local .NET verifier; no production key/site/deployment/download/install or registry changes.' };
await writeFile(resolve(out, 'test-proof.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
