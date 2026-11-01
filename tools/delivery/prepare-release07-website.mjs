// Copy bounded public07 metadata and one unchanged actual07 map PNG. No upload.
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {readFile, writeFile, mkdir, lstat} from 'node:fs/promises';
import {resolve, dirname, relative, isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {githubRelease, validateInventory, REPOSITORY} from '../update-service/prepare-release07.mjs';

const platform=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const args=new Map(process.argv.slice(2).map(value=>{const at=value.indexOf('=');assert(at>2,'Use --name=value');return [value.slice(2,at),value.slice(at+1)];}));
assert.deepEqual([...args.keys()].sort(),['map-image','native-root']);
const native=resolve(args.get('native-root'));assert.equal(native.toLowerCase(),resolve('E:/UnrealProjects/ForestLetters').toLowerCase());
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function bounded(path,base,limit){
  const full=resolve(path),r=relative(resolve(base),full);assert(r&&!r.startsWith('..')&&!isAbsolute(r),'Bounded project path required');
  for(let current=full;;current=dirname(current)){
    const info=await lstat(current);assert(!info.isSymbolicLink(),'Reparse input/output retained');
    if(current===dirname(current))break;
  }
  const info=await lstat(full);assert(info.isFile()&&info.size>0&&info.size<=limit,'Input is absent or exceeds its bounded size');return readFile(full);
}
const distribution=resolve(native,'Builds/Distribution/v0.7.0');
const manifestRaw=await bounded(resolve(distribution,'manifest.json'),native,262144);
const manifest=JSON.parse(manifestRaw.toString('utf8').replace(/^\uFEFF/,''));githubRelease(manifest);
assert(manifest.parts.every(row=>row.volume===undefined),'Website uses the raw GitHub channel manifest, not legacy volume routing');
const inventoryRaw=await bounded(resolve(distribution,'game-files.json'),native,524288);const inventory=validateInventory(inventoryRaw);
const template=JSON.parse(await readFile(resolve(platform,'tools/update-service/releases/v0.7.0/template.json'),'utf8'));
assert.equal(template.game.version,'0.7.0');assert.equal(template.game.inventorySHA,sha(inventoryRaw));
assert.equal(template.game.release.sha256,manifest.sha256);assert.equal(template.game.release.totalBytes,manifest.totalBytes);
const notices=await bounded(resolve(distribution,'website-notices.html'),native,262144);
assert(notices.includes(Buffer.from('林间来信0.7'))&&notices.includes(Buffer.from(manifest.sha256)),'Exact07 public source notice required');
const mapPath=resolve(args.get('map-image'));const map=await bounded(mapPath,resolve(native,'Saved/QA'),12*1024*1024);
assert.equal(map.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(map.subarray(12,16).toString('ascii'),'IHDR');
assert.equal(map.readUInt32BE(16),1600);assert.equal(map.readUInt32BE(20),900);assert(map.length>10000);
const releaseRoot=resolve(platform,'public/downloads/forest-letters/releases/v0.7.0');
const channelPath=resolve(platform,'public/downloads/forest-letters/delivery-channel.json');
const oldChannel=JSON.parse(await bounded(channelPath,platform,8192));
const channel={schema:1,enabled:true,provider:'github-releases',repository:REPOSITORY,version:'0.7.0',totalBytes:manifest.totalBytes,sha256:manifest.sha256};
assert(oldChannel.schema===1&&oldChannel.enabled===true&&oldChannel.provider===channel.provider&&oldChannel.repository===REPOSITORY);
assert(oldChannel.version==='0.7.0'&&oldChannel.sha256===channel.sha256&&oldChannel.totalBytes===channel.totalBytes||
       oldChannel.version==='0.6.0'&&oldChannel.sha256==='7b53a0c8e22f0b2b62928b01e1c44563d3c8ea3acb509ab8bb71c9a7ce0bad3d'&&oldChannel.totalBytes===3306215058,
       'Unexpected current channel must not be overwritten');
const outputs=new Map([
 [resolve(releaseRoot,'manifest.json'),manifestRaw],[resolve(releaseRoot,'game-files.json'),inventoryRaw],
 [resolve(releaseRoot,'notices.html'),notices],[resolve(platform,'public/images/forest/v0.7-map.png'),map],
]);
for(const [path,bytes] of outputs){
 const r=relative(platform,path);assert(r&&!r.startsWith('..')&&!isAbsolute(r));
 for(let current=dirname(path);;current=dirname(current)){try{assert(!(await lstat(current)).isSymbolicLink());}catch(error){if(error.code!=='ENOENT')throw error;}if(current===platform)break;}
 try{const info=await lstat(path);assert(info.isFile()&&!info.isSymbolicLink());assert.deepEqual(await readFile(path),bytes,'Frozen07 output differs: '+path);}catch(error){if(error.code!=='ENOENT')throw error;}
}
for(const [path,bytes] of outputs){await mkdir(dirname(path),{recursive:true});try{await writeFile(path,bytes,{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;assert.deepEqual(await readFile(path),bytes);}}
// Replace only the checked current small channel; the old immutable06 metadata stays.
await writeFile(channelPath,JSON.stringify(channel,null,2)+'\n');
const report={schema:1,success:true,preparedAt:new Date().toISOString(),game:'0.7.0',platformVersion:'0.16.0',fullBytes:manifest.totalBytes,
  fullSHA256:manifest.sha256,parts:manifest.parts.length,inventoryFiles:inventory.files.length,inventorySHA256:sha(inventoryRaw),
  mapSource:mapPath,mapSourceSHA256:sha(map),mapBytes:map.length,mapWidth:1600,mapHeight:900,
  outputs:[...outputs].map(([path,bytes])=>({path,bytes:bytes.length,sha256:sha(bytes)})),channel,
  binaryPayloadCopied:false,mapImageEdited:false,published:false,scope:'Public small release metadata plus one unmodified final-game PNG only; no credentials, game binary fragments, signing or deployment'};
const out=resolve(platform,'output/release07',`website-preparation-${Date.now()}-${randomUUID().slice(0,8)}.json`);
await mkdir(dirname(out),{recursive:true});await writeFile(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({success:true,report:out,...channel,mapImageSHA256:sha(map),binaryPayloadCopied:false,published:false}));
