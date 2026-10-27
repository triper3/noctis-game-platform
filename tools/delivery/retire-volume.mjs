// Retire one existing binary Site through the official Sites open/save helper.
// Credentials arrive on hidden stdin, stay in memory, and never enter argv/files.
import {spawn,spawnSync} from 'node:child_process';
import {readFile,writeFile,mkdir,realpath} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const report='E:/UnrealProjects/ForestLetters/Saved/Reports/Delivery10';
const helper='C:/Users/38327/.codex/plugins/cache/openai-curated-remote/sites/1.1.2/scripts/site-workflow.mjs';
const plan=JSON.parse(await readFile(resolve(report,'legacy-volumes-plan.json'),'utf8'));
console.error('Ready for retirement credential JSON on stdin (input is hidden).');
const tty=process.stdin.isTTY;if(tty)process.stdin.setRawMode(true);
const input=await new Promise((done,fail)=>{let value='';process.stdin.setEncoding('utf8');process.stdin.on('data',text=>{value+=text;if(value.includes('\u0003')||value.length>65536)fail(Error('Cancelled'));else if(/[\r\n]/.test(value)){process.stdin.pause();done(value);}});});
if(tty)process.stdin.setRawMode(false);
const data=JSON.parse(input),entry=plan.entries.find(e=>e.project_id===data.project_id);assert(entry);
let root=await realpath(entry.sourceRoot);
const credential=data.credential;
assert(credential.auth_mode==='http_extra_header'&&credential.token&&Date.parse(credential.token_expires_at)>Date.now());
assert(root.toLowerCase().startsWith('e:\\unrealprojects\\forestletters\\builds\\hosting\\')||root.toLowerCase().startsWith('e:\\休闲\\noctis-game-platform\\output\\'));
const manifest=JSON.parse(await readFile(resolve(root,'.openai/hosting.json'),'utf8'));
assert(manifest.project_id===entry.project_id&&manifest.static?.directory==='dist'&&!manifest.r2&&!manifest.d1);
async function workflow(payload){
 return new Promise((done,fail)=>{
  const proc=spawn(process.execPath,[helper,'--project-id',entry.project_id],{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe']});
  let output='';
  // Child stdin is a private pipe; the official helper prints its readiness
  // banner only for TTY input. The outer credential boundary is already hidden.
  proc.stdin.end(JSON.stringify(payload)+'\n');
  const collect=bytes=>{output+=bytes.toString();};
  proc.stdout.on('data',collect);proc.stderr.on('data',collect);
  proc.on('error',fail);proc.on('exit',code=>{
   if(code!==0)return fail(Error(output.split(credential.token).join('[redacted]').slice(-1800)));
   const rows=output.split(/\r?\n/).filter(l=>l.startsWith('{'));
   const result=rows.map(l=>{try{return JSON.parse(l)}catch{return null}}).findLast(r=>r?.project_id===entry.project_id&&r?.commit_sha);
   if(!result)return fail(Error('Official helper result missing'));done(result);
  });
 });
}
let source;
try{source=await workflow({credential});}
catch(error){
 if(!/Local and remote Site history diverged|Existing remote source requires an empty checkout|Remote Site source advanced while local edits are present/.test(String(error)))throw error;
 const original=root;
 const fetched=spawnSync('D:/git/Git/bin/git.exe',['rev-parse','FETCH_HEAD'],{cwd:original,windowsHide:true,encoding:'utf8'});
 assert(fetched.status===0&&/^[a-f0-9]{40}$/.test(fetched.stdout.trim()));
 const remoteHead=fetched.stdout.trim();let selected;
 for(const candidate of entry.allLocalCandidates||[]){
  const path=await realpath(candidate);if(path===original)continue;
  const head=spawnSync('D:/git/Git/bin/git.exe',['rev-parse','HEAD'],{cwd:path,windowsHide:true,encoding:'utf8'});
  if(head.status!==0||head.stdout.trim()!==remoteHead)continue;
  const identity=JSON.parse(await readFile(resolve(path,'.openai/hosting.json'),'utf8'));
  assert(identity.project_id===entry.project_id&&identity.static?.directory==='dist');selected=path;break;
 }
 assert(selected,'No existing checkout exactly matches the cloud source; preserve divergent histories');
 root=selected;entry.initialSourceRoot??=original;entry.sourceRoot=root;
 await writeFile(resolve(report,'legacy-volumes-plan.json'),JSON.stringify(plan,null,2));
 await writeFile(resolve(report,entry.id+'-source-selection.json'),JSON.stringify({volume:entry.id,initialSourceRoot:original,selectedSourceRoot:root,verifiedCloudSourceCommit:remoteHead,originalHistoryUntouched:true},null,2));
 source=await workflow({credential});
}
assert(await realpath(source.checkout_path)===root);
const move=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',resolve('E:/休闲/noctis-game-platform/tools/delivery/retire-volume-dist.ps1'),'-ProjectId',entry.project_id],{windowsHide:true,encoding:'utf8',maxBuffer:100000});
assert(move.status===0,move.stdout+move.stderr);
await mkdir(resolve(root,'dist'),{recursive:true});
const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>林间来信下载已迁移</title><body><h1>下载已迁移</h1><p>此旧资源卷已停止提供游戏包。请使用新版启动器下载当前版本；已安装的游戏与本机存档不会因此删除。</p><p><a href="https://games.soldavia-demo.com/#/games/forest-letters">前往林间来信官网下载</a></p></body></html>\n';
await writeFile(resolve(root,'dist/index.html'),html);
await writeFile(resolve(root,'dist/retired.json'),JSON.stringify({schema:1,status:'retired',latest:'https://games.soldavia-demo.com/#/games/forest-letters',gameVersion:'0.5.0',downloadRepository:'triper3/forest-letters-downloads',historicalArchivesPhysicallyPurged:false})+'\n');
const git=spawnSync('D:/git/Git/bin/git.exe',['add','-f','--','dist/index.html','dist/retired.json'],{cwd:root,windowsHide:true,encoding:'utf8'});assert(git.status===0,git.stderr);
await mkdir(resolve(report,'retired-volumes'),{recursive:true});
const archive=resolve(report,'retired-volumes',entry.id+'.tar.gz');
const result=await workflow({credential,source,commands:[],archivePath:archive});
const proof={...result,volume:entry.id,origin:entry.origin,sourceOpening:source,retired:true,historicalArchivesPhysicallyPurged:false};
await writeFile(resolve(report,'retired-volumes',entry.id+'-source.json'),JSON.stringify(proof,null,2));
console.log(JSON.stringify(proof));
