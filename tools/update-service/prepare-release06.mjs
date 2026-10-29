// Fixed06 public inputs only. The existing production private key stays in Sites.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, writeFile, mkdir, lstat} from 'node:fs/promises';
import {dirname, resolve, relative, isAbsolute} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createUpdateService} from './runtime.mjs';

const here=dirname(fileURLToPath(import.meta.url));
export const VERSION='0.6.0';
export const REPOSITORY='triper3/forest-letters-downloads';
export const KEY_SHA='a778a53e69ce65a5b3509088459486bc8782db75905a4aea222b6ca87aa4e4db';
export const BASE_INVENTORY_SHA='0995d82731b7bcc8157a0c5dc953921a7a6bb8850c6ed8fa69362a437d2d7d5f';
export const LAUNCHER={version:'0.7.0',url:'https://games.soldavia-demo.com/downloads/noctis/releases/v0.7.0/NoctisLauncherSetup.exe',bytes:2472448,sha256:'99c5e4a66ce06a5e2cd744d8a0876bed0e8acf2ab2d58c2924eaf501a3500026'};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const validSHA=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const fullName=`ForestLetters-Windows-v${VERSION}.zip`;
const prefix=`downloads/forest-letters/releases/v${VERSION}/`;
const defaultNotes='林间来信0.6：新增隐秘常春山谷与六位居民，完善门灯和日常动作，并提供DLSS性能选项。画面仍在完善，不代表照片级或所有场景稳定60帧。本次采用完整包更新，旧0.5合法双槽仅在新目录尚无存档时复制，旧档保留。请先升级至0.7启动器。';

export function validateInventory(bytes) {
  assert(bytes.length>0&&bytes.length<=524288,'Inventory exceeds the real launcher limit');
  const inventory=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
  assert(inventory.schema===1&&Array.isArray(inventory.files)&&inventory.files.length>0&&inventory.files.length<=256,'Actual07 inventory member budget exceeded');
  const names=new Set();
  for(const row of inventory.files){
    assert(typeof row.path==='string'&&row.path.length<=220&&!row.path.includes('\\')&&!row.path.startsWith('/')&&!row.path.includes(':')&&!row.path.split('/').some(p=>!p||p==='.'||p==='..'),'Unsafe inventory path');
    assert(!row.path.split('/').some(p=>['saved','userdata'].includes(p.toLowerCase())),'Player data cannot enter the release');
    assert(!names.has(row.path.toLowerCase()),'Duplicate inventory path');names.add(row.path.toLowerCase());
    assert(Number.isSafeInteger(row.bytes)&&row.bytes>=0&&validSHA(row.sha256),'Invalid inventory member');
  }
  assert(names.has('forestletters.exe')&&[...names].some(p=>/^forestletters\/binaries\/win64\/forestletters(?:-win64-(?:development|shipping))?\.exe$/.test(p)),'Actual bootstrap and game inventory required');
  assert([...names].some(p=>p.startsWith('forestletters/content/paks/')&&/\.(ucas|pak)$/.test(p)),'Cooked game content required');
  return inventory;
}

export function githubRelease(manifest,{delta=false,full=null}={}) {
  assert(manifest.schema===1&&manifest.status==='ready'&&manifest.version===VERSION,'Only fixed06 can be signed');
  assert(manifest.fileName===(delta?`ForestLetters-Delta-v0.5.0-to-v${VERSION}.zip`:fullName),'Wrong release filename');
  assert(Number.isSafeInteger(manifest.totalBytes)&&manifest.totalBytes>0&&manifest.totalBytes<=4*1024**3&&validSHA(manifest.sha256));
  assert(Array.isArray(manifest.parts)&&manifest.parts.length>0&&manifest.parts.length<=512,'Actual launcher part budget exceeded');
  let bytes=0;
  const parts=manifest.parts.map((part,index)=>{
    assert(part.index===index+1&&Number.isSafeInteger(part.bytes)&&part.bytes>0&&part.bytes<=20*1024*1024&&validSHA(part.sha256));
    const ordinary=prefix+fullName+`.part${String(index+1).padStart(3,'0')}`;
    const tail=prefix+`delta-from-v0.5.0/ForestLetters-Delta-v0.5.0-to-v${VERSION}.zip.part${String(index+1).padStart(3,'0')}`;
    if(delta&&part.path===ordinary){
      const shared=full?.parts[index];assert(shared&&shared.path===ordinary&&shared.bytes===part.bytes&&shared.sha256===part.sha256,'Delta shared prefix differs');
    }else assert(part.path===(delta?tail:ordinary),'Unexpected release path');
    assert(part.volume===undefined||part.volume==='github','Legacy volumes cannot enter the new release');
    bytes+=part.bytes;return {...part,volume:'github'};
  });
  assert.equal(bytes,manifest.totalBytes,'Part total differs');
  return {...manifest,parts};
}

export function makeRelease06({manifest,inventoryBytes,publicKey,launcher,delta=null,notes=defaultNotes}) {
  const key=publicKey.replace(/^\uFEFF/,'').trim();assert.equal(sha(Buffer.from(key)),KEY_SHA,'Existing production identity must be preserved');
  assert.deepEqual(launcher,LAUNCHER,'Reuse the accepted07 direct installer contract');
  const inventory=validateInventory(inventoryBytes),release=githubRelease(manifest);
  const hosting=parts=>({schema:1,version:VERSION,parts,volumes:[{id:'github',first:1,last:parts,origin:'https://github.com'}],provider:'github-releases',repository:REPOSITORY});
  const game={version:VERSION,minimumLauncher:'0.7.0',inventoryBase64:inventoryBytes.toString('base64'),inventorySHA:sha(inventoryBytes),savesFrom:'0.5.0',release,hosting:hosting(release.parts.length)};
  if(delta){
    assert(delta.fromVersion==='0.5.0'&&delta.fromInventorySHA===BASE_INVENTORY_SHA,'Delta must start at the pinned05 inventory');
    const changed=delta.files;assert(changed?.schema===1&&Array.isArray(changed.files)&&changed.files.length>0);
    const names=new Set();
    for(const file of changed.files){
      assert(!names.has(file.path),'Duplicate changed member');names.add(file.path);
      assert(inventory.files.some(row=>row.path===file.path&&row.bytes===file.bytes&&row.sha256===file.sha256),'Changed member is outside the target inventory');
    }
    const deltaRelease=githubRelease(delta.release,{delta:true,full:release});
    game.delta={fromVersion:'0.5.0',fromInventorySHA:delta.fromInventorySHA,release:deltaRelease,hosting:hosting(deltaRelease.parts.length),files:changed};
    assert(!notes.includes('本次采用完整包更新'),'Supply accurate notes when enabling an optional delta');
  }
  const template={schema:1,product:'forest-letters',channel:'stable',notes,game,launcher:{...launcher}};
  const settings={schema:1,projectId:'appgprj_6ad728699fd88191997729e8e1fe5e79',feed:'https://noctis-game-updates.xiaoandy16.chatgpt.site/stable.json',sequenceBase:600000000000,publicKeySHA256:KEY_SHA};
  createUpdateService({template,publicKeyXml:key,sequenceBase:settings.sequenceBase});
  return {template,settings,key};
}

async function checkedFile(file,boundary,limit){
  const p=resolve(file),r=relative(resolve(boundary),p);assert(r&&!r.startsWith('..')&&!isAbsolute(r),'Input escapes the selected native project');
  for(let current=p;;current=dirname(current)){
    const info=await lstat(current);assert(!info.isSymbolicLink(),'Reparse input retained');
    if(current===dirname(current))break;
  }
  const info=await lstat(p);assert(info.isFile()&&info.size<=limit,'Input exceeds its explicit budget');return readFile(p);
}

export async function prepareRelease06(args){
  const allowed=['native-root','delta-descriptor','notes-file'];assert([...args.keys()].every(key=>allowed.includes(key)));
  const native=resolve(args.get('native-root')??'');assert.equal(native.toLowerCase(),resolve('E:/UnrealProjects/ForestLetters').toLowerCase());
  const records=[];
  async function input(relativePath,limit=1024*1024){const bytes=await checkedFile(resolve(native,relativePath),native,limit);records.push({source:relativePath,bytes:bytes.length,sha256:sha(bytes)});return {bytes,value:JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''))};}
  const manifest=await input('Builds/Distribution/v0.6.0/manifest.json',262144),inventory=await input('Builds/Distribution/v0.6.0/game-files.json',524288);
  const keyBytes=await checkedFile(resolve(native,'Docs/UPDATE_SIGNING_PUBLIC_KEY.xml'),native,8192);
  const prior=JSON.parse(await readFile(resolve(here,'releases/v0.5.0-github-delivery/template.json'),'utf8'));assert.deepEqual(prior.launcher,LAUNCHER);assert.equal(prior.game.inventorySHA,BASE_INVENTORY_SHA);
  const setup=await checkedFile(resolve(native,'Builds/LauncherUpdate-20261020/delivery10-production-v1/NoctisLauncherSetup.exe'),native,33554432);
  assert.equal(setup.length,LAUNCHER.bytes);assert.equal(sha(setup),LAUNCHER.sha256);
  const delta=args.has('delta-descriptor')?(await input(args.get('delta-descriptor'))).value:null;
  const notes=args.has('notes-file')?(await checkedFile(resolve(native,args.get('notes-file')),native,24000)).toString('utf8').replace(/^\uFEFF/,'').trim():defaultNotes;
  const {template,settings,key}=makeRelease06({manifest:manifest.value,inventoryBytes:inventory.bytes,publicKey:keyBytes.toString('utf8'),launcher:prior.launcher,delta,notes});
  const output=resolve(here,'releases/v0.6.0');await mkdir(output,{recursive:true});
  const files=new Map([['template.json',JSON.stringify(template,null,2)+'\n'],['release-config.json',JSON.stringify(settings,null,2)+'\n'],['public-key.xml',key+'\n'],['input-audit.json',JSON.stringify({schema:1,inputs:records,inventorySHA:template.game.inventorySHA,launcherSHA:LAUNCHER.sha256,productionPrivateKeyRead:false},null,2)+'\n']]);
  // Preflight all frozen outputs before creating any of them.
  for(const [name,data] of files){try{assert.deepEqual(await readFile(resolve(output,name)),Buffer.from(data),'Frozen06 input differs: '+name);}catch(error){if(error.code!=='ENOENT')throw error;}}
  for(const [name,data] of files){try{await writeFile(resolve(output,name),data,{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;assert.deepEqual(await readFile(resolve(output,name)),Buffer.from(data));}}
  return {output,game:VERSION,launcher:LAUNCHER.version,fullParts:manifest.value.parts.length,fullBytes:manifest.value.totalBytes,delta:!!delta,privateKeyRead:false,published:false};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const args=new Map(process.argv.slice(2).map(arg=>{const i=arg.indexOf('=');assert(i>2,'Use --name=value');return [arg.slice(2,i),arg.slice(i+1)];}));
  console.log(JSON.stringify(await prepareRelease06(args)));
}
