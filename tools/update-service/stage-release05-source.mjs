// Update only controlled, unmodified source in the officially opened Worker.
import assert from 'node:assert/strict';
import {readFile,writeFile,lstat,realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
const argument=process.argv.find(x=>x.startsWith('--site-root='));assert(argument);
const root=await realpath(resolve(argument.slice(12)));
assert(!(await lstat(root)).isSymbolicLink());
assert.equal(await realpath(execFileSync('git',['rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8'}).trim()),root);
const release=resolve(here,'releases/v0.5.0');
const settings=JSON.parse(await readFile(resolve(release,'release-config.json'),'utf8'));
const hosting=JSON.parse(await readFile(resolve(root,'.openai/hosting.json'),'utf8'));
assert.equal(hosting.project_id,settings.projectId);assert.equal(hosting.d1,null);assert.equal(hosting.r2,null);assert(!hosting.static);
const mapping=[['runtime.mjs','runtime.mjs'],['build-service.mjs','build-service.mjs'],['host-build.mjs','build.mjs'],['host-validate.mjs','validate.mjs']];
const files=new Map();
for(const [source,target] of mapping)files.set(target,await readFile(resolve(here,source)));
for(const name of ['template.json','public-key.xml','release-config.json'])files.set(name,await readFile(resolve(release,name)));
files.set('package.json',Buffer.from(JSON.stringify({name:'noctis-fixed-update-feed',version:'0.5.0',private:true,type:'module',scripts:{build:'node build.mjs',validate:'node validate.mjs'},engines:{node:'>=22'}},null,2)+'\n'));
files.set('README.md',Buffer.from('# NOCTIS fixed release update feed 0.5\n\nSelf-contained public source; no npm dependencies. Run `node build.mjs` and `node validate.mjs`. Output is only `dist/server/index.js` and the preserved Site manifest. A different generated output is rejected.\n\nFixed release: game 0.5.0, existing launcher 0.5.0, sequence base 500000000000. The existing cloud secret `UPDATE_SIGNING_PRIVATE_KEY_PKCS8` stays in the cloud; no private key is read or packaged. Preserve the Site identity, public audience and secret environment revision.\n\nRestore public inputs from `tools/update-service/releases/v0.5.0` and implementation from `tools/update-service` in the private platform repository. Immutable 0.4 inputs remain in `releases/v0.4.0`. GET/HEAD `/stable.json` and `/health`; no signing API, database or local-computer dependency. Source/build completion does not confirm deployment.\n'));
// Validate every existing source before changing any file. Local edits are protected.
for(const [name,bytes] of files){
  const path=resolve(root,name);assert((await lstat(path)).isFile()&&!(await lstat(path)).isSymbolicLink());
  const current=await readFile(path);
  if(!current.equals(bytes)){
    // Respect the opened checkout's line-ending conversion while rejecting edits.
    execFileSync('git',['ls-files','--error-unmatch','--',name],{cwd:root,windowsHide:true,stdio:'pipe'});
    execFileSync('git',['diff','--quiet','HEAD','--',name],{cwd:root,windowsHide:true,stdio:'pipe'});
  }
}
for(const [name,bytes] of files)await writeFile(resolve(root,name),bytes);
console.log(JSON.stringify({status:'prepared',projectId:settings.projectId,site:root,sourceFiles:files.size,privateKeyRead:false,deployed:false}));
