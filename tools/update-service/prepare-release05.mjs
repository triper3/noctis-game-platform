// Explicit 0.5 release preparation. Public inputs only; production key stays in cloud.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createUpdateService} from './runtime.mjs';
const here=dirname(fileURLToPath(import.meta.url));
const native=resolve(process.argv.find(x=>x.startsWith('--native-root='))?.slice(14)??'');
assert.equal(native.toLowerCase(),resolve('E:/UnrealProjects/ForestLetters').toLowerCase());
const out=resolve(here,'releases/v0.5.0'),records=[];
const sha=b=>createHash('sha256').update(b).digest('hex');
async function input(name){const bytes=await readFile(resolve(native,name));records.push({source:name,bytes:bytes.length,sha256:sha(bytes)});return {bytes,value:JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''))};}
const full=await input('Builds/Distribution/v0.5.0/manifest.json'),hosting=await input('Builds/Distribution/v0.5.0/hosting.json'),inventory=await input('Builds/Distribution/v0.5.0/game-files.json'),delta=await input('Builds/Distribution/v0.5.0/delta-from-v0.4.0/delta-descriptor.json');
const accepted=await input('Saved/Reports/Windows-v0.5.0-v3-accepted.json');assert(accepted.value.success);
assert.equal(full.value.version,'0.5.0');assert.equal(delta.value.fromVersion,'0.4.0');assert.equal(delta.value.release.version,'0.5.0');
const diff=await input('Builds/Distribution/v0.5.0/delta-from-v0.4.0/file-diff.json');
const key=(await readFile(resolve(native,'Docs/UPDATE_SIGNING_PUBLIC_KEY.xml'),'utf8')).replace(/^\uFEFF/,'').trim();assert.equal(sha(Buffer.from(key)),'a778a53e69ce65a5b3509088459486bc8782db75905a4aea222b6ca87aa4e4db');
const old=JSON.parse(await readFile(resolve(here,'releases/v0.4.0/template.json'),'utf8'));
const setup=await readFile(resolve(native,'Builds/LauncherUpdate-20261020/production-05-r3/NoctisLauncherSetup.exe'));assert.equal(sha(setup),old.launcher.sha256);assert.equal(setup.length,old.launcher.bytes);
const template={schema:1,product:'forest-letters',channel:'stable',notes:`林间来信0.5：四位伙伴新增71段情感与情境对白，并按近期记录减少重复；修复曝光缓存、调时后的旧目标、转角和门廊台阶卡住。保留9段真实动物录音。已安装0.5启动器可直接更新游戏，无需重新安装启动器。支持已校验0.4安装的文件复用：${delta.value.files.files.length}个改变文件，${diff.value.reuseFiles.length}个复用文件；增量约${(delta.value.release.totalBytes/1e9).toFixed(2)}GB，全包约${(full.value.totalBytes/1e9).toFixed(2)}GB。UE大资源容器仍按整文件下载。存档独立，合法0.4旧档仅在新目录尚无进度时复制，旧档保留。`,game:{version:'0.5.0',minimumLauncher:'0.5.0',inventoryBase64:inventory.bytes.toString('base64'),inventorySHA:sha(inventory.bytes),savesFrom:'0.4.0',release:full.value,hosting:hosting.value,delta:delta.value},launcher:old.launcher};
const settings={schema:1,projectId:'appgprj_6ad728699fd88191997729e8e1fe5e79',feed:'https://noctis-game-updates.xiaoandy16.chatgpt.site/stable.json',sequenceBase:500000000000,publicKeySHA256:sha(Buffer.from(key))};
createUpdateService({template,publicKeyXml:key,sequenceBase:settings.sequenceBase});
await mkdir(out,{recursive:true});
async function pin(name,data){const path=resolve(out,name);try{await writeFile(path,data,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;assert.deepEqual(await readFile(path),Buffer.from(data),'Frozen release differs: '+name);}}
await pin('template.json',JSON.stringify(template,null,2)+'\n');await pin('public-key.xml',key+'\n');await pin('release-config.json',JSON.stringify(settings,null,2)+'\n');
await pin('input-audit.json',JSON.stringify({schema:1,inputs:records,inventorySHA:template.game.inventorySHA,productionPrivateKeyRead:false},null,2)+'\n');
console.log(JSON.stringify({output:out,game:template.game.version,launcher:template.launcher.version,fullBytes:full.value.totalBytes,deltaBytes:delta.value.release.totalBytes,changed:delta.value.files.files.length,reused:diff.value.reuseFiles.length}));
