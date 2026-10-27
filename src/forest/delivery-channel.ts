import {PART_LIMIT, forestPartPath} from './download-manifest.ts';
import type {ForestDownloadManifest, ForestDownloadPart} from './download-manifest.ts';

export const DELIVERY_CONFIG_PATH = 'downloads/forest-letters/delivery-channel.json';
export const DELIVERY_ORIGIN = 'https://noctis-game-updates.xiaoandy16.chatgpt.site';
export const RELEASE_REPOSITORY = 'triper3/forest-letters-downloads';
export type ForestDeliveryChannel = {schema:1; enabled:true; provider:'github-releases'; repository:typeof RELEASE_REPOSITORY; version:string; totalBytes:number; sha256:string};

export function validateDeliveryChannel(input:unknown, manifest:ForestDownloadManifest):ForestDeliveryChannel|null {
  if(!input || typeof input!=='object' || Array.isArray(input))throw new Error('下载来源配置不正确。');
  const value=input as Record<string,unknown>;
  if(value.schema!==1 || typeof value.enabled!=='boolean')throw new Error('下载来源版本不正确。');
  if(!value.enabled)return null;
  if(value.provider!=='github-releases' || value.repository!==RELEASE_REPOSITORY || value.version!==manifest.version || value.totalBytes!==manifest.totalBytes || value.sha256!==manifest.sha256)throw new Error('下载来源与当前游戏包不匹配。');
  return {schema:1,enabled:true,provider:'github-releases',repository:RELEASE_REPOSITORY,version:manifest.version,totalBytes:manifest.totalBytes,sha256:manifest.sha256};
}

export async function readDeliveryPart(channel:ForestDeliveryChannel, manifest:ForestDownloadManifest, part:ForestDownloadPart, signal:AbortSignal, fetcher:typeof fetch=fetch):Promise<ArrayBuffer> {
  const expected=manifest.parts[part.index-1];
  if(channel.version!==manifest.version || channel.sha256!==manifest.sha256 || channel.totalBytes!==manifest.totalBytes || channel.repository!==RELEASE_REPOSITORY || !expected || part.path!==forestPartPath(manifest.version,part.index) || expected.path!==part.path || expected.sha256!==part.sha256 || expected.bytes!==part.bytes || !Number.isSafeInteger(part.bytes) || part.bytes<1 || part.bytes>PART_LIMIT)throw new Error('下载片段与当前发行不匹配。');
  const file=part.path.slice(part.path.lastIndexOf('/')+1);
  const url=`${DELIVERY_ORIGIN}/downloads/forest-letters/github/v${channel.version}/${file}`;
  const response=await fetcher(url,{signal,credentials:'omit',redirect:'error',cache:'no-store'});
  if(response.status!==200 || Number(response.headers.get('Content-Length'))!==part.bytes || !response.body)throw new Error('下载来源返回的片段大小不正确。');
  const reader=response.body.getReader();const result=new Uint8Array(part.bytes);let offset=0;
  try {
    while(true){if(signal.aborted)throw new DOMException('Cancelled','AbortError');const chunk=await reader.read();if(chunk.done)break;if(offset+chunk.value.byteLength>part.bytes)throw new Error('下载片段超过大小限制。');result.set(chunk.value,offset);offset+=chunk.value.byteLength;}
    if(offset!==part.bytes)throw new Error('下载片段尚未完整接收。');
    return result.buffer;
  } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
}
