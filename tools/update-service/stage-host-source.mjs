// Stage only public, self-contained source into an already officially opened Site.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, lstat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const argument = process.argv.find(arg => arg.startsWith('--site-root='));
assert(argument, '--site-root=<officially opened dedicated Site> is required');
const site = resolve(argument.slice('--site-root='.length));
const release = resolve(here, 'releases/v0.4.0');
const settings = JSON.parse(await readFile(resolve(release, 'release-config.json'), 'utf8'));
const hosting = JSON.parse(await readFile(resolve(site, '.openai/hosting.json'), 'utf8'));
assert.equal(hosting.project_id, settings.projectId, 'Wrong Site; never change an existing Site identity');
assert.equal(hosting.d1, null); assert.equal(hosting.r2, null); assert(!hosting.static);
assert((await lstat(site)).isDirectory() && !(await lstat(site)).isSymbolicLink());
const files = [
  [resolve(here, 'runtime.mjs'), 'runtime.mjs'], [resolve(here, 'build-service.mjs'), 'build-service.mjs'],
  [resolve(here, 'host-build.mjs'), 'build.mjs'], [resolve(here, 'host-validate.mjs'), 'validate.mjs'],
  ...['template.json', 'public-key.xml', 'release-config.json'].map(name => [resolve(release, name), name]),
];
async function pin(name, bytes) {
  const destination = resolve(site, name); await mkdir(dirname(destination), { recursive: true });
  try { await writeFile(destination, bytes, { flag: 'wx' }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; assert.deepEqual(await readFile(destination), Buffer.from(bytes), 'Different staged source; use a fresh opened candidate checkout: ' + name); }
}
for (const [source, name] of files) await pin(name, await readFile(source));
await pin('package.json', JSON.stringify({ name: 'noctis-fixed-update-feed', version: '0.4.0', private: true, type: 'module', scripts: { build: 'node build.mjs', validate: 'node validate.mjs' }, engines: { node: '>=22' } }, null, 2) + '\n');
await pin('.gitignore', 'dist/\nnode_modules/\noutput/\n.env\n.env.*\n*.log\n');
await pin('README.md', '# NOCTIS fixed release update feed\n\nThis source is self-contained and has no npm dependencies. Run `node build.mjs`, then `node validate.mjs`. Same inputs rebuild to the same bytes; different existing output is rejected. The build writes only `dist/server/index.js` and the preserved `dist/.openai/hosting.json`.\n\nThe fixed public template releases game 0.4.0 and launcher 0.5.0. The cloud runtime must receive secret binding `UPDATE_SIGNING_PRIVATE_KEY_PKCS8`; no private key belongs in this repository or artifact. Only the owner configures the existing secret environment and deploys. The public key and fixed template can be restored from the private platform repository at `tools/update-service/releases/v0.4.0`; build source is in `tools/update-service`.\n\nRoutes: GET/HEAD `/stable.json` and `/health`. No database or write API. Main static Site and all existing resource Sites are retained. Source/build success is not production deployment or transport proof.\n');
console.log(JSON.stringify({ status: 'prepared', site, projectId: settings.projectId, publicFiles: files.length + 3, dependencies: 0, privateKeyRead: false, built: false, deployed: false }));
