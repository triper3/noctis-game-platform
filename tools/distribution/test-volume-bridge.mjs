import { readFile, writeFile } from 'node:fs/promises';
import { createHash, randomUUID, webcrypto } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const argument = process.argv.find(value => value.startsWith('--volume-root='));
assert(argument, '--volume-root=<actual built release volume> is required');
const root = resolve(argument.slice('--volume-root='.length));
const release = JSON.parse(await readFile(join(root, 'dist/release-volume.json'), 'utf8'));
const source = await readFile(join(root, 'dist/download-bridge.js'), 'utf8');
assert(['0.2.0', '0.3.0', '0.4.0', '0.5.0'].includes(release.version));
assert.match(release.volume, /^(?:[c-z]|[a-z]{2})$/);
const part = release.parts[0];
const bytes = new Uint8Array(await readFile(join(root, 'dist', part.path)));
const protocol = 'noctis-forest-download-v1';
const parentOrigin = 'https://games.soldavia-demo.com';
const nonce = randomUUID();
const checks = [];
const environments = [];
const delay = () => new Promise((done) => setTimeout(done, 5));
async function waitFor(predicate) {
  const limit = Date.now() + 3000;
  while (!predicate()) { assert(Date.now() < limit, 'VM bridge response timeout'); await delay(); }
}
function environment(implementation = async () => { throw new Error('Unexpected fetch'); }) {
  const listeners = new Map();
  const env = { replies: [], calls: [], cancelledBodies: 0 };
  const parent = { postMessage(message, targetOrigin, transfer = []) {
    assert.equal(targetOrigin, parentOrigin);
    const cloned = structuredClone(message, { transfer });
    env.replies.push({ message: cloned, transferred: transfer.length === 1, senderBufferDetached: message.buffer?.byteLength === 0 });
  } };
  const window = { parent, location: { origin: release.expectedOrigin, href: release.expectedOrigin + '/download-bridge.html' }, addEventListener(type, listener) { listeners.set(type, listener); } };
  const context = vm.createContext({ window, URL, Uint8Array, ArrayBuffer, AbortController, crypto: webcrypto, setTimeout, clearTimeout,
    fetch: async (url, options) => {
      env.calls.push({ url, options });
      assert.equal(url, release.expectedOrigin + '/' + part.path);
      assert.equal(options.credentials, 'omit'); assert.equal(options.redirect, 'error'); assert.equal(options.mode, 'same-origin');
      return implementation(options, env);
    }
  });
  new vm.Script(source).runInContext(context);
  env.send = (message, origin = parentOrigin, sourceWindow = parent) => listeners.get('message')({ data: { protocol, volume: release.volume, nonce, requestId: randomUUID(), ...message }, origin, source: sourceWindow });
  env.hello = () => { const requestId = randomUUID(); env.send({ type: 'hello', requestId }); assert.equal(env.replies.at(-1)?.message.type, 'ready'); assert.equal(env.replies.at(-1)?.message.requestId, requestId); return requestId; };
  env.pagehide = () => listeners.get('pagehide')();
  environments.push(env);
  return env;
}
function response(data, env, length = part.bytes, keepOpen = false) {
  let cursor = 0;
  return new Response(new ReadableStream({
    pull(controller) {
      if (cursor === data.byteLength) { if (!keepOpen) controller.close(); return; }
      const end = Math.min(cursor + 257000, data.byteLength);
      controller.enqueue(data.subarray(cursor, end)); cursor = end;
    }, cancel() { env.cancelledBodies++; }
  }), { status: 200, headers: { 'content-length': String(length) } });
}
try {
  const security = environment();
  security.send({ type: 'hello' }, 'https://untrusted.example');
  security.send({ type: 'hello' }, parentOrigin, {});
  assert.equal(security.replies.length, 0);
  checks.push('reject unrelated origin and source window');
  const helloId = security.hello();
  assert.deepEqual({ protocol: security.replies[0].message.protocol, volume: security.replies[0].message.volume, nonce: security.replies[0].message.nonce }, { protocol, volume: release.volume, nonce });
  security.send({ type: 'hello', requestId: helloId });
  assert.equal(security.replies.length, 2);
  checks.push('hello exact echo and same-session repeated hello');
  security.send({ type: 'hello', nonce: randomUUID() });
  security.send({ type: 'fetch', nonce: randomUUID(), path: part.path, bytes: part.bytes });
  security.send({ type: 'fetch', protocol: 'invalid', path: part.path, bytes: part.bytes });
  assert.equal(security.replies.length, 2); assert.equal(security.calls.length, 0);
  checks.push('reject alternate nonce takeover and protocol');
  security.send({ type: 'fetch', path: '../.openai/hosting.json', bytes: part.bytes });
  security.send({ type: 'fetch', path: part.path, bytes: part.bytes - 1 });
  assert.equal(security.replies.filter((reply) => reply.message.type === 'error').length, 2);
  assert.equal(security.calls.length, 0);
  assert(security.replies.every((reply) => !reply.message.message || reply.message.message.length <= 240));
  checks.push('reject path traversal and byte mismatch before any fetch');
  const outsideIndex = release.firstPart > 1 ? release.firstPart - 1 : release.lastPart + 1;
  const outsidePath = `downloads/forest-letters/releases/v${release.version}/ForestLetters-Windows-v${release.version}.zip.part${String(outsideIndex).padStart(3, '0')}`;
  security.send({ type: 'fetch', path: outsidePath, bytes: 20971520 });
  assert.equal(security.replies.at(-1).message.type, 'error'); assert.equal(security.calls.length, 0);
  checks.push('refuse an adjacent unlisted volume part before fetch');

  const success = environment(async (_options, env) => response(bytes, env));
  success.hello();
  const requestId = randomUUID();
  success.send({ type: 'fetch', requestId, path: part.path, bytes: part.bytes });
  const busyId = randomUUID();
  success.send({ type: 'fetch', requestId: busyId, path: part.path, bytes: part.bytes });
  await waitFor(() => success.replies.some((reply) => reply.message.type === 'part'));
  const delivered = success.replies.find((reply) => reply.message.type === 'part');
  assert.equal(delivered.message.requestId, requestId); assert.equal(delivered.message.path, part.path); assert.equal(delivered.message.bytes, part.bytes);
  assert(delivered.message.buffer instanceof ArrayBuffer); assert.equal(delivered.message.buffer.byteLength, part.bytes);
  assert.equal(createHash('sha256').update(new Uint8Array(delivered.message.buffer)).digest('hex'), part.sha256);
  assert(delivered.transferred && delivered.senderBufferDetached);
  assert.equal(success.calls.length, 1);
  assert(success.replies.some((reply) => reply.message.requestId === busyId && reply.message.type === 'error'));
  checks.push('real copied part SHA and zero-copy transfer; one active request');
  await delay();
  success.send({ type: 'fetch', requestId, path: part.path, bytes: part.bytes });
  assert.equal(success.calls.length, 1);
  checks.push('reject completed request replay');

  const oversize = environment(async (_options, env) => response(new Uint8Array(part.bytes + 1), env, part.bytes, true));
  oversize.hello(); oversize.send({ type: 'fetch', path: part.path, bytes: part.bytes });
  await waitFor(() => oversize.replies.some((reply) => reply.message.type === 'error'));
  assert(!oversize.replies.some((reply) => reply.message.type === 'part')); assert.equal(oversize.cancelledBodies, 1);
  checks.push('bounded oversized body refusal and reader cancellation');
  const corrupt = environment(async (_options, env) => response(new Uint8Array(part.bytes), env));
  corrupt.hello(); corrupt.send({ type: 'fetch', path: part.path, bytes: part.bytes });
  await waitFor(() => corrupt.replies.some((reply) => reply.message.type === 'error'));
  assert(!corrupt.replies.some((reply) => reply.message.type === 'part'));
  checks.push('refuse actual SHA mismatch');

  const pending = environment((options) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })));
  pending.hello(); const cancelId = randomUUID();
  pending.send({ type: 'fetch', requestId: cancelId, path: part.path, bytes: part.bytes });
  pending.send({ type: 'cancel', requestId: randomUUID() });
  assert.equal(pending.calls[0].options.signal.aborted, false);
  pending.send({ type: 'cancel', requestId: cancelId });
  await waitFor(() => pending.calls[0].options.signal.aborted);
  await delay(); assert.equal(pending.replies.length, 1);
  checks.push('cancel only matching request; no late part or spurious error');
  const hide = environment((options) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })));
  hide.hello(); hide.send({ type: 'fetch', path: part.path, bytes: part.bytes }); hide.pagehide();
  await waitFor(() => hide.calls[0].options.signal.aborted);
  checks.push('pagehide aborts active fetch');

  const report = { status: 'pass', checkedAt: new Date().toISOString(), volume: release.volume, environment: 'Node vm protocol contract; not a browser embed or HTTP result', networkPerformed: false, browserEmbedVerified: false, checks, realPart: { path: part.path, bytes: part.bytes, sha256: part.sha256 } };
  await writeFile(join(root, 'local-qa-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ status: report.status, volume: release.volume, checks: checks.length, browserEmbedVerified: false }));
} finally {
  for (const env of environments) env.pagehide();
  await delay();
}
