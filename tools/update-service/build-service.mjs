import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createUpdateService } from './runtime.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = new Map(process.argv.slice(2).map(arg => { const i = arg.indexOf('='); assert(i > 2, 'Use --name=value'); return [arg.slice(2, i), arg.slice(i + 1)]; }));
assert([...args.keys()].every(k => ['template', 'public-key', 'sequence-base', 'output'].includes(k)), 'Unknown build option');
for (const name of ['template', 'public-key', 'sequence-base', 'output']) assert(args.get(name), `--${name}= is required`);
const config = {
  template: JSON.parse((await readFile(resolve(args.get('template')), 'utf8')).replace(/^\uFEFF/, '')),
  publicKeyXml: (await readFile(resolve(args.get('public-key')), 'utf8')).replace(/^\uFEFF/, '').trim(),
  sequenceBase: Number(args.get('sequence-base')),
};
createUpdateService(config); // Validate public config; never read a private key or call fetch.
const output = resolve(args.get('output'));
const runtime = await readFile(resolve(here, 'runtime.mjs'), 'utf8');
const code = runtime + '\nconst fixedReleaseConfig = ' + JSON.stringify(config) + ';\nexport default createUpdateService(fixedReleaseConfig);\n';
await mkdir(dirname(output), { recursive: true });
try { await writeFile(output, code, { flag: 'wx' }); }
catch (error) {
  if (error.code !== 'EEXIST') throw error;
  assert((await readFile(output, 'utf8')) === code, 'Existing Worker differs; choose a fresh release output instead of overwriting');
}
console.log(JSON.stringify({ output, bytes: Buffer.byteLength(code), gameVersion: config.template.game.version,
  launcherVersion: config.template.launcher.version, sequenceBase: config.sequenceBase,
  privateKeyIncluded: false, feedPath: '/stable.json', healthPath: '/health', deployed: false }));
