// Original NOCTIS fixed-release signing service. No Node imports or dependencies.
// Reference: Cloudflare Web Crypto; RSA PKCS#1 v1.5/SHA-256 matches .NET CSP.
const encoder = new TextEncoder();
const DOMAIN = 'NOCTIS-UPDATE-V1\n';
const SECRET_NAME = 'UPDATE_SIGNING_PRIVATE_KEY_PKCS8';
const MAX_ENVELOPE = 1024 * 1024;
const ALGORITHM = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const VERSION = '1.0.0';
const GITHUB_REPOSITORY = 'triper3/forest-letters-downloads';
const DOWNLOAD_PREFIX = '/downloads/forest-letters/github/';
const DOWNLOAD_PARENTS = new Set(['https://games.soldavia-demo.com']);

// Stream public release bytes through the existing service for browser CORS.
// No R2 bucket, persistent storage, credentials, arbitrary URL or signing API.
export async function githubDownload(request, template, upstream = globalThis.fetch) {
  const url = new URL(request.url), method = request.method.toUpperCase();
  const origin = request.headers.get('Origin');
  const cors = origin && DOWNLOAD_PARENTS.has(origin) ? {'Access-Control-Allow-Origin':origin,'Vary':'Origin'} : {};
  const error = (status, message) => new Response(method === 'HEAD' ? null : message, {status,headers:{...cors,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  if (origin && !DOWNLOAD_PARENTS.has(origin)) return error(403,'Origin not allowed');
  if (url.search || !url.pathname.startsWith(DOWNLOAD_PREFIX)) return error(400,'Invalid download path');
  const game = template.game;
  if (game.hosting?.provider !== 'github-releases' || game.hosting.repository !== GITHUB_REPOSITORY) return error(404,'Delivery channel inactive');
  if (!['GET','HEAD','OPTIONS'].includes(method)) return error(405,'Method not allowed');
  const versionPrefix = DOWNLOAD_PREFIX + 'v' + game.version + '/';
  if (!url.pathname.startsWith(versionPrefix)) return error(410,'Only the current release is available');
  const name = url.pathname.slice(versionPrefix.length);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(name)) return error(404,'Unknown release asset');
  const part = game.release.parts.find(p => p.path.slice(p.path.lastIndexOf('/') + 1) === name);
  if (!part) return error(404,'Unknown release asset');
  if (!Number.isSafeInteger(part.bytes) || part.bytes < 1 || part.bytes > 20*1024*1024 || !/^[a-f0-9]{64}$/.test(part.sha256)) return error(503,'Invalid fixed release contract');
  if (method === 'OPTIONS') return new Response(null,{status:204,headers:{...cors,'Access-Control-Allow-Methods':'GET, HEAD, OPTIONS','Access-Control-Allow-Headers':'Range','Access-Control-Max-Age':'600'}});
  let expectedStart = 0, expectedEnd = part.bytes - 1;
  const range = request.headers.get('Range');
  if (range) {
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    if (!match) return error(416,'Single byte range required');
    expectedStart = Number(match[1]); expectedEnd = match[2] ? Number(match[2]) : expectedEnd;
    if (!Number.isSafeInteger(expectedStart) || !Number.isSafeInteger(expectedEnd) || expectedStart < 0 || expectedEnd < expectedStart || expectedEnd >= part.bytes) return error(416,'Range exceeds signed asset size');
  }
  let target = `https://github.com/${GITHUB_REPOSITORY}/releases/download/v${game.version}/${name}`;
  const abort = new AbortController(); let streaming = false;
  const cancel = () => abort.abort(); request.signal.addEventListener('abort',cancel,{once:true});
  if(request.signal.aborted) abort.abort();
  try {
    let result;
    for (let hop=0; hop<4; hop++) {
      const headers = {'Accept-Encoding':'identity','User-Agent':'Noctis-Public-Release-Delivery/1.0'};
      if (range) headers.Range = range;
      result = await upstream(target,{method:method === 'HEAD' ? 'HEAD':'GET',headers,redirect:'manual',signal:abort.signal});
      if (![301,302,303,307,308].includes(result.status)) break;
      const location = result.headers.get('Location');
      if (result.body) await result.body.cancel();
      if (hop === 3 || !location) return error(502,'Release redirect failed');
      const next = new URL(location,target);
      if (next.protocol !== 'https:' || next.port && next.port !== '443' || next.username || next.password || next.hash || !['release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(next.hostname) || !next.pathname.startsWith('/github-production-release-asset')) return error(502,'Release redirect refused');
      target = next.href;
    }
    const expectedBytes = expectedEnd - expectedStart + 1;
    const contentRange = result.headers.get('Content-Range');
    if (result.status !== (range ? 206:200) || Number(result.headers.get('Content-Length')) !== expectedBytes || range && contentRange !== `bytes ${expectedStart}-${expectedEnd}/${part.bytes}` || !['identity',null].includes(result.headers.get('Content-Encoding'))) {
      if (result.body) await result.body.cancel();
      return error(502,'Release response contract mismatch');
    }
    const headers = new Headers({...cors,'Content-Type':'application/octet-stream','Content-Length':String(expectedBytes),'Accept-Ranges':'bytes','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff','Access-Control-Expose-Headers':'Content-Length, Content-Range, Accept-Ranges'});
    if (range) headers.set('Content-Range',contentRange);
    if (method === 'HEAD') return new Response(null,{status:result.status,headers});
    // Keep cancellation linked until the streaming body is consumed or cancelled.
    const reader = result.body.getReader(); let delivered = 0;
    const body = new ReadableStream({
      async pull(controller) {
        try {
          const chunk = await reader.read();
          if (chunk.done) {request.signal.removeEventListener('abort',cancel);if(delivered!==expectedBytes)controller.error(new Error('Release stream truncated'));else controller.close();return;}
          delivered += chunk.value.byteLength;
          if(delivered>expectedBytes){abort.abort();await reader.cancel();throw new Error('Release stream exceeds contract');}
          controller.enqueue(chunk.value);
        } catch(e) {request.signal.removeEventListener('abort',cancel);controller.error(e);}
      },
      async cancel(reason) {request.signal.removeEventListener('abort',cancel);abort.abort();await reader.cancel(reason);},
    });
    streaming = true;
    return new Response(body,{status:result.status,headers});
  } catch {return error(502,'Release source unavailable');}
  finally {if(!streaming) request.signal.removeEventListener('abort',cancel);}
}

function bytes64(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) throw new Error('Invalid base64');
  return Uint8Array.from(atob(text), c => c.charCodeAt(0));
}
function base64(bytes) {
  let text = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) text += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(text);
}
function base64url(bytes) { return base64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, ''); }
function prefixed(payload) {
  const prefix = encoder.encode(DOMAIN);
  const result = new Uint8Array(prefix.length + payload.length);
  result.set(prefix); result.set(payload, prefix.length);
  return result;
}
function publicJwk(xml) {
  const match = /^<RSAKeyValue><Modulus>([A-Za-z0-9+/]+=*)<\/Modulus><Exponent>([A-Za-z0-9+/]+=*)<\/Exponent><\/RSAKeyValue>$/.exec(xml);
  if (!match) throw new Error('A canonical .NET public-only RSA XML key is required');
  const modulus = bytes64(match[1]), exponent = bytes64(match[2]);
  if (modulus.length !== 384 || !(modulus[0] & 128) || exponent.length !== 3 || exponent[0] !== 1 || exponent[1] !== 0 || exponent[2] !== 1) throw new Error('RSA3072 / exponent65537 required');
  return { kty: 'RSA', alg: 'RS256', n: base64url(modulus), e: base64url(exponent), ext: true };
}
function privateDer(secret) {
  if (typeof secret !== 'string' || secret.length < 1024 || secret.length > 16384) throw new Error('Signing key unavailable');
  const trimmed = secret.trim();
  const body = trimmed.startsWith('-----BEGIN PRIVATE KEY-----')
    ? trimmed.replace(/^-----BEGIN PRIVATE KEY-----\s*/, '').replace(/\s*-----END PRIVATE KEY-----$/, '').replace(/\s/g, '')
    : trimmed;
  return bytes64(body);
}
function cloneTemplate(template) {
  if (!template || typeof template !== 'object' || Array.isArray(template)) throw new Error('A fixed release template is required');
  const allowed = new Set(['schema', 'product', 'channel', 'notes', 'game', 'launcher']);
  if (Object.keys(template).some(key => !allowed.has(key))) throw new Error('Template contains fields outside the fixed release contract');
  if (template.schema !== 1 || template.product !== 'forest-letters' || template.channel !== 'stable' ||
      typeof template.notes !== 'string' || template.notes.length > 6000 ||
      !template.game || !template.launcher || !/^\d+\.\d+\.\d+$/.test(template.game.version) ||
      !/^\d+\.\d+\.\d+$/.test(template.launcher.version)) throw new Error('Fixed release template is invalid');
  const text = JSON.stringify(template);
  if (/BEGIN (?:RSA )?PRIVATE KEY|<D>|<P>|<Q>|"privateKey"|"private_key"/.test(text)) throw new Error('Private material cannot be embedded');
  if (encoder.encode(text).length > 650000) throw new Error('Fixed template exceeds update envelope budget');
  return JSON.parse(text);
}
function response(data, status = 200, method = 'GET', extraHeaders = {}) {
  return new Response(method === 'HEAD' ? null : JSON.stringify(data), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store, max-age=0',
    'CDN-Cache-Control': 'no-store', 'Pragma': 'no-cache', 'Expires': '0',
    'X-Content-Type-Options': 'nosniff', ...extraHeaders,
  } });
}

export function createUpdateService(config, options = {}) {
  const crypto = options.crypto || globalThis.crypto;
  const now = options.now || (() => Date.now()); // Injected only by local tests.
  if (!crypto?.subtle) throw new Error('Web Crypto unavailable');
  const template = cloneTemplate(config.template);
  const xml = config.publicKeyXml;
  const jwk = publicJwk(xml);
  const sequenceBase = config.sequenceBase;
  if (!Number.isSafeInteger(sequenceBase) || sequenceBase < 1 || sequenceBase > Number.MAX_SAFE_INTEGER - 1000000000000) throw new Error('sequenceBase must leave a safe-integer epoch budget');
  const fingerprint = crypto.subtle.digest('SHA-256', encoder.encode(xml)).then(value =>
    [...new Uint8Array(value)].map(v => v.toString(16).padStart(2, '0')).join(''));
  const publicKey = crypto.subtle.importKey('jwk', jwk, ALGORITHM, false, ['verify']);
  let keyPromise, keySource, cachedSecond, cachedEnvelope;

  async function signingKey(env) {
    const secret = env?.[SECRET_NAME];
    if (!keyPromise || keySource !== secret) {
      keySource = secret; cachedSecond = undefined; cachedEnvelope = undefined;
      keyPromise = (async () => {
        const key = await crypto.subtle.importKey('pkcs8', privateDer(secret), ALGORITHM, false, ['sign']);
        if (key.algorithm.modulusLength !== 3072) throw new Error('RSA3072 required');
        const check = encoder.encode('NOCTIS fixed release key consistency check');
        const signed = await crypto.subtle.sign(ALGORITHM, key, check);
        if (!(await crypto.subtle.verify(ALGORITHM, await publicKey, signed, check))) throw new Error('Secret does not match pinned public key');
        return key;
      })();
      keyPromise.catch(() => { keyPromise = undefined; });
    }
    return keyPromise;
  }

  async function envelope(env, second) {
    const key = await signingKey(env);
    if (cachedSecond === second && cachedEnvelope) return cachedEnvelope;
    const sequence = sequenceBase + second;
    if (!Number.isSafeInteger(second) || second < 0 || !Number.isSafeInteger(sequence)) throw new Error('Clock or sequence unavailable');
    const issuedAt = new Date(second * 1000).toISOString().replace('.000Z', 'Z');
    const expiresAt = new Date((second + 7 * 86400) * 1000).toISOString().replace('.000Z', 'Z');
    const document = { ...template, issuedAt, expiresAt, sequence };
    const payload = encoder.encode(JSON.stringify(document));
    const signature = new Uint8Array(await crypto.subtle.sign(ALGORITHM, key, prefixed(payload)));
    const result = { algorithm: 'RSA-3072-SHA256', keyId: await fingerprint, payload: base64(payload), signature: base64(signature) };
    if (encoder.encode(JSON.stringify(result)).length > MAX_ENVELOPE) throw new Error('Envelope exceeds client budget');
    cachedSecond = second; cachedEnvelope = result;
    return result;
  }

  return {
    async fetch(request, env) {
      if (new URL(request.url).pathname.startsWith(DOWNLOAD_PREFIX)) return githubDownload(request,template,options.fetch || globalThis.fetch);
      const method = request.method.toUpperCase();
      if (method !== 'GET' && method !== 'HEAD') return response({ error: 'Method not allowed' }, 405, method, { Allow: 'GET, HEAD' });
      const url = new URL(request.url);
      if (url.search) return response({ error: 'Query parameters are not supported' }, 400, method);
      if (url.pathname === '/health') return response({ service: 'noctis-fixed-update-feed', serviceVersion: VERSION,
        publicKeyFingerprint: await fingerprint, gameVersion: template.game.version, launcherVersion: template.launcher.version }, 200, method);
      if (url.pathname !== '/stable.json') return response({ error: 'Not found' }, 404, method);
      try {
        const second = Math.floor(now() / 1000);
        return response(await envelope(env, second), 200, method);
      } catch {
        // Never emit provider error text, environment values, private material or payloads from requests.
        return response({ error: 'Signed update feed temporarily unavailable' }, 503, method, { 'Retry-After': '30' });
      }
    },
  };
}
