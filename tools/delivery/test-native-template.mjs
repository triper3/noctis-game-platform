// Full current release interoperability. The fixture key exists only in memory.
// Only its public trust and signed envelope are saved; production secrets are unused.
import assert from 'node:assert/strict';
import {webcrypto, createHash} from 'node:crypto';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createUpdateService} from '../update-service/runtime.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = new Map(process.argv.slice(2).map(value => {
  const i = value.indexOf('='); assert(i > 2); return [value.slice(2, i), value.slice(i + 1)];
}));
for (const key of ['native', 'candidate', 'output']) assert(args.has(key));
assert([...args.keys()].every(key => ['native', 'candidate', 'output'].includes(key)));
const native = resolve(args.get('native')), candidate = resolve(args.get('candidate'));
const out = resolve(args.get('output')); await mkdir(out, {recursive: true});
const template = JSON.parse(await readFile(resolve(here, '../update-service/releases/v0.5.0-github-delivery/template.json'), 'utf8'));
assert.equal(template.game.version, '0.5.0'); assert.equal(template.launcher.version, '0.7.0');
assert.equal(template.launcher.url, 'https://games.soldavia-demo.com/downloads/noctis/releases/v0.7.0/NoctisLauncherSetup.exe');
const setup = await readFile(candidate);
assert.equal(setup.length, template.launcher.bytes);
assert.equal(createHash('sha256').update(setup).digest('hex'), template.launcher.sha256);
const pair = await webcrypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5', modulusLength:3072,
  publicExponent:new Uint8Array([1,0,1]), hash:'SHA-256'}, true, ['sign','verify']);
const pub = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
const xml = `<RSAKeyValue><Modulus>${Buffer.from(pub.n,'base64url').toString('base64')}</Modulus><Exponent>${Buffer.from(pub.e,'base64url').toString('base64')}</Exponent></RSAKeyValue>`;
const key = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', pair.privateKey));
const pem = `-----BEGIN PRIVATE KEY-----\n${key.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----`;
const service = createUpdateService({template, publicKeyXml:xml, sequenceBase:510000000000}, {crypto:webcrypto});
const response = await service.fetch(new Request('https://fixture.invalid/stable.json'), {UPDATE_SIGNING_PRIVATE_KEY_PKCS8:pem});
assert.equal(response.status,200);
const envelope = await response.text(), envelopePath = resolve(out,'envelope.json');
const trust = {schema:1, enabled:true, development:false, channel:'stable', publicKeyXml:xml,
  feed:'https://noctis-game-updates.xiaoandy16.chatgpt.site/stable.json'};
const trustPath = resolve(out,'public-trust.json');
await writeFile(envelopePath,envelope); await writeFile(trustPath,JSON.stringify(trust));
const proofs = [];
for (const [label, launcher] of [['production05',resolve(native,'Builds/LauncherUpdate-20261020/production-05-r3/NoctisLauncherSetup.exe')], ['candidate07',candidate]]) {
  const proofPath = resolve(out,label+'.json');
  execFileSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',resolve(here,'../update-service/verify-dotnet.ps1'),
    '-EnvelopePath',envelopePath,'-TrustPath',trustPath,'-LauncherPath',launcher,'-ProofPath',proofPath], {stdio:'pipe',windowsHide:true});
  const proof = JSON.parse((await readFile(proofPath,'utf8')).replace(/^\uFEFF/,''));
  assert.equal(proof.success,true); assert.equal(proof.gameVersion,'0.5.0');
  assert.equal(proof.launcherVersion,'0.7.0'); assert.equal(proof.minimumLauncher,'0.7.0');
  assert.equal(proof.inventoryFiles,71); assert.equal(proof.fullParts,103); assert.equal(proof.deltaParts,99);
  assert.equal(proof.inventorySHA,template.game.inventorySHA); proofs.push({label,...proof});
}
const result = {status:'pass',proofs,privateKeySaved:false,productionKeyRead:false,networkDownload:false,
  scope:'Existing05 and candidate07 verify the complete new metadata. Old05 upgrades launcher via direct Sites URL before GitHub game transfer. No installation or registry mutation.'};
await writeFile(resolve(out,'result.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
