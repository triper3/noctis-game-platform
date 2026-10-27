import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {githubDownload} from './runtime.mjs';

const bytes = Buffer.from('signed public release fixture');
const name = 'ForestLetters-Windows-v0.5.0.zip.part001';
const path = '/downloads/forest-letters/github/v0.5.0/'+name;
const template = {game:{version:'0.5.0',hosting:{provider:'github-releases',repository:'triper3/forest-letters-downloads'},release:{parts:[{path:'downloads/forest-letters/releases/v0.5.0/'+name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}]}}};
const request = (suffix=path,options={}) => new Request('https://noctis-game-updates.xiaoandy16.chatgpt.site'+suffix,options);
const source = (body=bytes,extra={}) => new Response(body,{status:200,headers:{'Content-Length':String(bytes.length),...extra}});

test('full streamed public asset preserves bytes and fixed CORS',async()=>{
 const calls=[];
 const result=await githubDownload(request(path,{headers:{Origin:'https://games.soldavia-demo.com'}}),template,async(url,init)=>{
  calls.push({url,init});return calls.length===1?new Response(null,{status:302,headers:{Location:'https://release-assets.githubusercontent.com/github-production-release-asset/1/id?sig=temporary'}}):source();
 });
 assert.equal(result.status,200);assert.equal(result.headers.get('Access-Control-Allow-Origin'),'https://games.soldavia-demo.com');assert.deepEqual(Buffer.from(await result.arrayBuffer()),bytes);
 assert.equal(calls.length,2);assert(calls[0].url.startsWith('https://github.com/triper3/forest-letters-downloads/releases/download/v0.5.0/'));
 assert.equal(calls[1].init.redirect,'manual');assert(!JSON.stringify(calls).includes('Authorization'));
});
test('Range survives redirect with exact Content-Range',async()=>{
 let calls=0;
 const response=await githubDownload(request(path,{headers:{Range:'bytes=3-8'}}),template,async(url,init)=>{
  assert.equal(init.headers.Range,'bytes=3-8');return ++calls===1?new Response(null,{status:302,headers:{Location:'https://objects.githubusercontent.com/github-production-release-asset/1/id'}}):new Response(bytes.subarray(3,9),{status:206,headers:{'Content-Length':'6','Content-Range':`bytes 3-8/${bytes.length}`}});
 });
 assert.equal(response.status,206);assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes.subarray(3,9));assert.equal(calls,2);
});
for(const [label,suffix,options,status] of [
 ['old release','/downloads/forest-letters/github/v0.4.0/'+name,{},410],
 ['unknown asset',path+'-other',{},404],
 ['query injection',path+'?url=https://example.com',{},400],
 ['encoded traversal','/downloads/forest-letters/github/v0.5.0/%2Fprivate',{},404],
 ['foreign origin',path,{headers:{Origin:'https://example.com'}},403],
 ['multi range',path,{headers:{Range:'bytes=0-1,5-6'}},416],
 ['suffix range',path,{headers:{Range:'bytes=-8'}},416],
 ['past end',path,{headers:{Range:'bytes=999-'}},416],
 ['write request',path,{method:'POST'},405],
])test(label+' is rejected without contacting upstream',async()=>{
 let calls=0;const result=await githubDownload(request(suffix,options),template,async()=>{calls++;return source();});assert.equal(result.status,status);assert.equal(calls,0);
});
test('inactive provider does not serve an undeployed channel',async()=>{
 const t=structuredClone(template);delete t.game.hosting.provider;assert.equal((await githubDownload(request(),t)).status,404);
});
for(const target of ['http://release-assets.githubusercontent.com/github-production-release-asset/1/a','https://127.0.0.1/github-production-release-asset/1/a','https://release-assets.githubusercontent.com.attacker.test/github-production-release-asset/1/a','https://user:secret@objects.githubusercontent.com/github-production-release-asset/1/a'])test('refuses redirect '+target,async()=>{
 let calls=0;const result=await githubDownload(request(),template,async()=>{calls++;return new Response(null,{status:302,headers:{Location:target}});});assert.equal(result.status,502);assert.equal(calls,1);
});
test('redirect loops are bounded',async()=>{
 let calls=0;const result=await githubDownload(request(),template,async()=>{calls++;return new Response(null,{status:302,headers:{Location:'https://objects.githubusercontent.com/github-production-release-asset/1/a'}});});assert.equal(result.status,502);assert.equal(calls,4);
});
test('wrong declared content size rejected before body delivery',async()=>{
 const result=await githubDownload(request(),template,async()=>source(bytes,{'Content-Length':'999'}));assert.equal(result.status,502);
});
test('actual truncated stream fails during reading',async()=>{
 const result=await githubDownload(request(),template,async()=>source(bytes.subarray(0,3)));await assert.rejects(result.arrayBuffer(),/truncated/);
});
test('actual overlong stream fails during reading',async()=>{
 const result=await githubDownload(request(),template,async()=>source(Buffer.concat([bytes,Buffer.from('extra')])));await assert.rejects(result.arrayBuffer(),/exceeds/);
});
test('HEAD preserves declared size without a body',async()=>{
 const result=await githubDownload(request(path,{method:'HEAD'}),template,async(url,init)=>{assert.equal(init.method,'HEAD');return source(null);});assert.equal(result.status,200);assert.equal(result.body,null);assert.equal(result.headers.get('Content-Length'),String(bytes.length));
});
test('CORS preflight performs no upstream read',async()=>{
 let calls=0;const result=await githubDownload(request(path,{method:'OPTIONS',headers:{Origin:'https://games.soldavia-demo.com'}}),template,async()=>{calls++;});assert.equal(result.status,204);assert.equal(calls,0);assert.equal(result.headers.get('Access-Control-Allow-Headers'),'Range');
});
