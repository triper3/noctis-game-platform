// Prepare only an officially opened, unmodified Worker source checkout.
import assert from 'node:assert/strict';
import {readFile,writeFile,lstat,realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
const argument=process.argv.find(x=>x.startsWith('--site-root='));assert(argument&&process.argv.length===3,'Use only --site-root=<official checkout>');
const root=await realpath(resolve(argument.slice(12)));
assert(!(await lstat(root)).isSymbolicLink());
assert.equal(await realpath(execFileSync('git',['rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8',windowsHide:true}).trim()),root);
const release=resolve(here,'releases/v0.7.0');
const settings=JSON.parse(await readFile(resolve(release,'release-config.json'),'utf8'));
const template=JSON.parse(await readFile(resolve(release,'template.json'),'utf8'));
assert.equal(template.game.version,'0.7.0');assert.equal(template.launcher.version,'0.7.0');assert.equal(settings.sequenceBase,700000000000);
const hosting=JSON.parse(await readFile(resolve(root,'.openai/hosting.json'),'utf8'));
assert.equal(hosting.project_id,settings.projectId);assert.equal(hosting.d1,null);assert.equal(hosting.r2,null);assert(!hosting.static);
const files=new Map();
for(const [source,target] of [['runtime.mjs','runtime.mjs'],['build-service.mjs','build-service.mjs'],['host-build.mjs','build.mjs'],['host-validate.mjs','validate.mjs']])files.set(target,await readFile(resolve(here,source)));
for(const name of ['template.json','public-key.xml','release-config.json'])files.set(name,await readFile(resolve(release,name)));
files.set('package.json',Buffer.from(JSON.stringify({name:'noctis-fixed-update-feed',version:'0.7.0',private:true,type:'module',scripts:{build:'node build.mjs',validate:'node validate.mjs'},engines:{node:'>=22'}},null,2)+'\n'));
files.set('README.md',Buffer.from('# NOCTIS fixed release update feed 0.7\n\nPublic-only source for the existing signed update Worker. Run node build.mjs then node validate.mjs. Fixed game0.7, launcher0.7, sequence base700000000000. The production UPDATE_SIGNING_PRIVATE_KEY_PKCS8 secret remains in the existing Sites environment; it is not read or packaged. Preserve the Site identity and public audience. Source and local build do not confirm production deployment. Restore public inputs from tools/update-service/releases/v0.7.0 in the private platform repository.\n'));
for(const [name,bytes] of files){
  const path=resolve(root,name);assert((await lstat(path)).isFile()&&!(await lstat(path)).isSymbolicLink());
  if(!(await readFile(path)).equals(bytes)){
    execFileSync('git',['ls-files','--error-unmatch','--',name],{cwd:root,windowsHide:true,stdio:'pipe'});
    execFileSync('git',['diff','--quiet','HEAD','--',name],{cwd:root,windowsHide:true,stdio:'pipe'});
  }
}
for(const [name,bytes] of files)await writeFile(resolve(root,name),bytes);
console.log(JSON.stringify({status:'prepared',projectId:settings.projectId,site:root,sourceFiles:files.size,game:'0.7.0',privateKeyRead:false,deployed:false}));
