import test from 'node:test';
import assert from 'node:assert/strict';
import {readDeliveryPart,validateDeliveryChannel,DELIVERY_ORIGIN,RELEASE_REPOSITORY} from './delivery-channel.ts';
import type {ForestDownloadManifest} from './download-manifest.ts';
const bytes=new Uint8Array([1,2,3,4]);
const part={index:1,path:'downloads/forest-letters/releases/v0.5.0/ForestLetters-Windows-v0.5.0.zip.part001',bytes:4,sha256:'a'.repeat(64)};
const manifest:ForestDownloadManifest={schema:1,status:'ready',version:'0.5.0',fileName:'ForestLetters-Windows-v0.5.0.zip',totalBytes:4,sha256:'b'.repeat(64),parts:[part]};
const config={schema:1,enabled:true,provider:'github-releases',repository:RELEASE_REPOSITORY,version:manifest.version,totalBytes:4,sha256:manifest.sha256};
const channel=validateDeliveryChannel(config,manifest)!;
test('disabled local candidate keeps existing download route',()=>assert.equal(validateDeliveryChannel({schema:1,enabled:false},manifest),null));
for(const [key,value] of [['repository','other/repo'],['version','0.4.0'],['sha256','c'.repeat(64)],['totalBytes',5],['provider','arbitrary']])test('rejects mismatching '+key,()=>assert.throws(()=>validateDeliveryChannel({...config,[key as string]:value},manifest)));
test('reads exact bounded fragment from pinned service without cookies or redirects',async()=>{
 let calls=0;
 const fake:typeof fetch=async(input,init)=>{calls++;assert.equal(String(input),DELIVERY_ORIGIN+'/downloads/forest-letters/github/v0.5.0/ForestLetters-Windows-v0.5.0.zip.part001');assert.equal(init?.credentials,'omit');assert.equal(init?.redirect,'error');return new Response(bytes,{headers:{'Content-Length':'4'}});};
 assert.deepEqual(new Uint8Array(await readDeliveryPart(channel,manifest,part,new AbortController().signal,fake)),bytes);assert.equal(calls,1);
});
test('rejects arbitrary part metadata before network access',async()=>{
 let calls=0;const fake:typeof fetch=async()=>{calls++;return new Response(bytes);};await assert.rejects(readDeliveryPart(channel,manifest,{...part,sha256:'d'.repeat(64)},new AbortController().signal,fake));assert.equal(calls,0);
});
test('rejects wrong advertised length',async()=>{await assert.rejects(readDeliveryPart(channel,manifest,part,new AbortController().signal,async()=>new Response(bytes,{headers:{'Content-Length':'5'}})));});
test('rejects an actual short stream despite matching headers',async()=>{await assert.rejects(readDeliveryPart(channel,manifest,part,new AbortController().signal,async()=>new Response(bytes.subarray(0,2),{headers:{'Content-Length':'4'}})));});
test('rejects an actual oversized stream despite matching headers',async()=>{await assert.rejects(readDeliveryPart(channel,manifest,part,new AbortController().signal,async()=>new Response(new Uint8Array(8),{headers:{'Content-Length':'4'}})));});
test('honors cancellation while reading',async()=>{const abort=new AbortController();abort.abort();await assert.rejects(readDeliveryPart(channel,manifest,part,abort.signal,async()=>new Response(bytes,{headers:{'Content-Length':'4'}})),{name:'AbortError'});});
