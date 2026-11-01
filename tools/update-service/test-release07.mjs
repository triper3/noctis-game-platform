// Real old05/current07 .NET policy checks for the complete fixed07 template.
// The ephemeral signing key stays in process memory and is never saved.
import assert from 'node:assert/strict';
import {webcrypto,createHash,randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,lstat} from 'node:fs/promises';
import {resolve,dirname,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createUpdateService} from './runtime.mjs';
import {LAUNCHER,KEY_SHA} from './prepare-release07.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const args=new Map(process.argv.slice(2).map(value=>{const i=value.indexOf('=');assert(i>2,'Use --name=value');return [value.slice(2,i),value.slice(i+1)];}));
assert([...args.keys()].every(key=>['native-root','output'].includes(key)));
const native=resolve(args.get('native-root')??'');assert.equal(native.toLowerCase(),resolve('E:/UnrealProjects/ForestLetters').toLowerCase());
const platform=resolve(here,'../..');
const out=resolve(args.get('output')??resolve(platform,'output','release07-dotnet-'+Date.now()+'-'+randomUUID().slice(0,8)));
const inTree=base=>{const r=relative(base,out);return !!r&&!r.startsWith('..')&&!isAbsolute(r);};
assert(inTree(resolve(platform,'output'))||inTree(resolve(native,'Saved/Reports')),'QA output must remain in project reports');
for(let p=dirname(out);;p=dirname(p)){try{assert(!(await lstat(p)).isSymbolicLink(),'Reparse QA directory retained');}catch(error){if(error.code!=='ENOENT')throw error;}if(p===dirname(p))break;}
await mkdir(dirname(out),{recursive:true});await mkdir(out); // Never overwrite an earlier verification.
const release=resolve(here,'releases/v0.7.0');
const template=JSON.parse(await readFile(resolve(release,'template.json'),'utf8'));
const settings=JSON.parse(await readFile(resolve(release,'release-config.json'),'utf8'));
const publicKey=(await readFile(resolve(release,'public-key.xml'),'utf8')).trim();
assert.equal(template.game.version,'0.7.0');assert.equal(template.game.minimumLauncher,'0.7.0');assert.equal(template.game.savesFrom,'0.6.0');assert.deepEqual(template.launcher,LAUNCHER);assert.equal(settings.sequenceBase,700000000000);
assert.equal(createHash('sha256').update(publicKey).digest('hex'),KEY_SHA);
const pair=await webcrypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const pub=await webcrypto.subtle.exportKey('jwk',pair.publicKey);
const xml=`<RSAKeyValue><Modulus>${Buffer.from(pub.n,'base64url').toString('base64')}</Modulus><Exponent>${Buffer.from(pub.e,'base64url').toString('base64')}</Exponent></RSAKeyValue>`;
const secret=Buffer.from(await webcrypto.subtle.exportKey('pkcs8',pair.privateKey)).toString('base64');
const service=createUpdateService({template,publicKeyXml:xml,sequenceBase:settings.sequenceBase},{crypto:webcrypto});
const response=await service.fetch(new Request(settings.feed),{UPDATE_SIGNING_PRIVATE_KEY_PKCS8:secret});assert.equal(response.status,200);
const envelope=await response.text(),envelopePath=resolve(out,'ephemeral-envelope.json');
assert(Buffer.byteLength(envelope)<1048576);await writeFile(envelopePath,envelope,{flag:'wx'});
const trust=key=>({schema:1,enabled:true,development:false,channel:'stable',feed:settings.feed,publicKeyXml:key});
const trustPath=resolve(out,'ephemeral-public-trust.json'),productionTrust=resolve(out,'production-public-trust.json');
await writeFile(trustPath,JSON.stringify(trust(xml)),{flag:'wx'});await writeFile(productionTrust,JSON.stringify(trust(publicKey)),{flag:'wx'});
const proofs=[];
for(const [label,source,expectedSHA] of [
  ['production05','production-05-r3/NoctisLauncherSetup.exe','df8d66bb13bf258385a858d12d968ed4839f52e50a1dd04b549fb4bf77ec1685'],
  ['production07','delivery10-production-v1/NoctisLauncherSetup.exe',LAUNCHER.sha256],
]){
  const executable=resolve(native,'Builds/LauncherUpdate-20261020',source);
  assert.equal(createHash('sha256').update(await readFile(executable)).digest('hex'),expectedSHA);
  async function verify(name,trustFile,reject=false){
    const proofPath=resolve(out,label+'-'+name+'.json');
    execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',resolve(here,'verify-dotnet.ps1'),'-EnvelopePath',envelopePath,'-TrustPath',trustFile,'-LauncherPath',executable,'-ProofPath',proofPath,...(reject?['-ExpectRejection']:[])],{windowsHide:true,stdio:'pipe',timeout:30000});
    return JSON.parse((await readFile(proofPath,'utf8')).replace(/^\uFEFF/,''));
  }
  const accepted=await verify('accepted',trustPath);assert(accepted.success);assert.equal(accepted.gameVersion,'0.7.0');assert.equal(accepted.launcherVersion,'0.7.0');assert.equal(accepted.minimumLauncher,'0.7.0');
  assert.equal(accepted.inventoryFiles,JSON.parse(Buffer.from(template.game.inventoryBase64,'base64')).files.length);assert.equal(accepted.fullParts,template.game.release.parts.length);
  assert.equal(accepted.deltaParts,template.game.delta?.release.parts.length??0);assert.equal(accepted.inventorySHA,template.game.inventorySHA);
  const rejected=await verify('production-rejects-fixture',productionTrust,true);assert(rejected.success&&rejected.rejected);proofs.push({label,accepted,rejected});
}
const result={status:'pass',checkedAt:new Date().toISOString(),proofs,gameVersion:'0.7.0',output:out,productionPrivateKeyRead:false,ephemeralPrivateKeySaved:false,gameDownloaded:false,installed:false,registryChanged:false,published:false,scope:'Complete fixed07 template accepted by actual old05/current07 policy with an in-memory fixture key; production public trust rejects the fixture. Production public signature and installation need separate live checks.'};
await writeFile(resolve(out,'result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
