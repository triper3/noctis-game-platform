"""Fixed07 local-file plan and explicitly authorized GitHub publication.

Only the existing binary repository can be changed. Authentication stays in
process memory; both product-source repositories must still be private.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import threading
import urllib.request

import github_release as delivery

VERSION='0.7.0'
NATIVE=Path('E:/UnrealProjects/ForestLetters')
PLATFORM=Path(__file__).resolve().parents[2]
PART_SIZE=20*1024*1024
LAUNCHER_NAME='NoctisLauncherSetup-v0.7.0.exe'
LAUNCHER_BYTES=2472448
LAUNCHER_SHA='99c5e4a66ce06a5e2cd744d8a0876bed0e8acf2ab2d58c2924eaf501a3500026'
PREFIX='downloads/forest-letters/releases/v0.7.0/'
FILENAME='ForestLetters-Windows-v0.7.0.zip'
DELTA_FILENAME='ForestLetters-Delta-v0.6.0-to-v0.7.0.zip'
BASE_INVENTORY_SHA='cefc5fc0a7b577d4ecb5bae4177005c16fc51c20582c703bd9864843473087f1'

def require(value,message):
    delivery.require(value,message)

def checked(path,boundary,file=True):
    path=Path(os.path.abspath(path));boundary=Path(os.path.abspath(boundary))
    require(path!=boundary and path.is_relative_to(boundary),'Path escapes the approved input boundary')
    for ancestor in (path,*path.parents):
        info=ancestor.lstat()
        require(not ancestor.is_symlink() and not getattr(info,'st_file_attributes',0)&0x400,'Reparse input retained')
    require(path.is_file() if file else path.is_dir(),'Expected input type differs')
    return path

def read_json(path,boundary,limit=1024*1024):
    path=checked(path,boundary);require(0<path.stat().st_size<=limit,'Input exceeds its fixed budget')
    raw=path.read_bytes();return json.loads(raw.decode('utf-8-sig')),raw

def file_digest(path):
    with Path(path).open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()

def parts_of(manifest,delta=False,full=None):
    require(manifest.get('schema')==1 and manifest.get('status')=='ready' and manifest.get('version')==VERSION,'Only ready fixed07 manifests are supported')
    require(manifest.get('fileName')==(DELTA_FILENAME if delta else FILENAME),'Unexpected release filename')
    total=manifest.get('totalBytes');sha=manifest.get('sha256')
    require(type(total) is int and 0<total<=4*1024**3 and isinstance(sha,str) and re.fullmatch('[a-f0-9]{64}',sha),'Invalid game size/SHA')
    parts=manifest.get('parts');require(isinstance(parts,list) and 1<=len(parts)<=512,'Actual launcher part budget exceeded')
    count=0
    for index,part in enumerate(parts,1):
        require(type(part.get('index')) is int and part['index']==index,'Missing, duplicate or reordered part')
        require(type(part.get('bytes')) is int and 0<part['bytes']<=PART_SIZE and isinstance(part.get('sha256'),str) and re.fullmatch('[a-f0-9]{64}',part['sha256']),'Invalid part size/SHA')
        ordinary=PREFIX+FILENAME+f'.part{index:03d}'
        tail=PREFIX+'delta-from-v0.6.0/'+DELTA_FILENAME+f'.part{index:03d}'
        if delta and part.get('path')==ordinary:
            shared=full['parts'][index-1] if full and len(full['parts'])>=index else None
            require(shared is not None and all(part[k]==shared[k] for k in ('index','path','bytes','sha256')),'Shared delta prefix differs')
        else:require(part.get('path')==(tail if delta else ordinary),'Unexpected release path')
        require(part.get('volume') in (None,'github'),'Legacy Sites volumes cannot enter fixed07')
        count+=part['bytes']
    require(count==total,'Manifest part total differs')
    return parts

def file_asset(path,name,expected,boundary):
    path=checked(path,boundary)
    require(path.stat().st_size==expected['bytes'] and file_digest(path)==expected['sha256'],'Local release member size/SHA differs: '+name)
    return dict(name=name,bytes=expected['bytes'],sha256=expected['sha256'],source=dict(kind='file',path=str(path)))

def report_path(path,native):
    path=Path(os.path.abspath(path))
    require(path.is_relative_to(Path(native)/'Saved/Reports') or path.is_relative_to(PLATFORM/'output'),'Reports must stay in the task output directories')
    # Existing ancestors cannot redirect an output into another tree.
    for ancestor in (path,*path.parents):
        if ancestor.exists() or ancestor.is_symlink():require(not ancestor.is_symlink() and not getattr(ancestor.lstat(),'st_file_attributes',0)&0x400,'Reparse output retained')
    require(not path.exists() or path.is_file(),'Report path is not a file')
    return path

def pin_json(path,value,native):
    path=report_path(path,native)
    data=(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
    if path.exists():require(path.read_bytes()==data,'Different existing output is protected');return
    path.parent.mkdir(parents=True,exist_ok=True)
    with path.open('xb') as stream:stream.write(data)

def prepare(native,launcher,output,delta_descriptor=None):
    native=Path(os.path.abspath(native));require(native==NATIVE,'Only the selected independent ForestLetters project is supported')
    distribution=checked(native/'Builds/Distribution/v0.7.0',native,file=False)
    manifest,manifest_raw=read_json(distribution/'manifest.json',distribution,262144)
    inventory,inventory_raw=read_json(distribution/'game-files.json',distribution,524288)
    require(inventory.get('schema')==1 and isinstance(inventory.get('files'),list) and inventory['files'],'Frozen target inventory is required')
    full_parts=parts_of(manifest);assets=[];whole=hashlib.sha256()
    for part in full_parts:
        name=Path(part['path']).name
        asset=file_asset(distribution/'parts'/name,name,part,distribution);assets.append(asset)
        with Path(asset['source']['path']).open('rb') as stream:
            for chunk in iter(lambda:stream.read(1024*1024),b''):whole.update(chunk)
    require(whole.hexdigest()==manifest['sha256'],'Actual ordered full fragments do not equal the declared whole ZIP')
    delta_release=None
    if delta_descriptor:
        selected=Path(delta_descriptor);descriptor_path=checked(selected if selected.is_absolute() else native/selected,distribution)
        descriptor,_=read_json(descriptor_path,distribution)
        require(descriptor.get('fromVersion')=='0.6.0' and descriptor.get('fromInventorySHA')==BASE_INVENTORY_SHA,'Only the exact pinned06 inventory can be the incremental base')
        delta_release=descriptor['release'];parts_of(delta_release,delta=True,full=manifest)
        existing={a['name']:a for a in assets}
        for part in delta_release['parts']:
            name=Path(part['path']).name
            if name in existing:
                require(all(existing[name][k]==part[k] for k in ('bytes','sha256')),'Delta attempts to replace a shared full fragment');continue
            candidates=[distribution/'parts'/name,descriptor_path.parent/'parts'/name,descriptor_path.parent/name,descriptor_path.parent/part['path']]
            files=[p for p in candidates if p.is_file()]
            require(files,'Missing unique delta fragment: '+name)
            asset=file_asset(files[0],name,part,distribution)
            for other in files[1:]:file_asset(other,name,part,distribution)
            assets.append(asset)
    launcher=checked(launcher,native/'Builds/LauncherUpdate-20261020')
    assets.append(file_asset(launcher,LAUNCHER_NAME,dict(bytes=LAUNCHER_BYTES,sha256=LAUNCHER_SHA),native/'Builds/LauncherUpdate-20261020'))
    manifest_text=(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
    def inline(name,text):
        raw=text.encode();return dict(name=name,bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest(),source=dict(kind='inline',text=text))
    assets.append(inline('delivery-manifest.json',manifest_text))
    assets.append(inline('SHA256SUMS.txt',''.join(a['sha256']+'  '+a['name']+'\n' for a in assets)))
    plan=dict(schema=1,repository=delivery.REPOSITORY,version=VERSION,assets=assets,gameSHA256=manifest['sha256'],gameBytes=manifest['totalBytes'],
              fullPartCount=len(full_parts),manifest=manifest,inventorySHA=hashlib.sha256(inventory_raw).hexdigest(),deltaRelease=delta_release,
              latestOnly=True,published=False,sourceRepositoriesRemainPrivate=True)
    plan['fingerprint']=delivery.canonical(plan)
    validate_plan(plan,native)
    pin_json(output,plan,native)
    return plan

def validate_plan(plan,native=NATIVE):
    native=Path(native);distribution=native/'Builds/Distribution/v0.7.0'
    require(plan.get('schema')==1 and plan.get('repository')==delivery.REPOSITORY and plan.get('version')==VERSION,'Fixed repository/version boundary rejected')
    require(plan.get('fingerprint')==delivery.canonical(plan),'Plan changed after preparation')
    manifest=plan['manifest'];full=parts_of(manifest)
    actual_manifest,_=read_json(distribution/'manifest.json',distribution,262144)
    _,inventory_raw=read_json(distribution/'game-files.json',distribution,524288)
    require(actual_manifest==manifest and hashlib.sha256(inventory_raw).hexdigest()==plan['inventorySHA'],'Frozen local release metadata changed after preparation')
    require(plan['gameSHA256']==manifest['sha256'] and plan['gameBytes']==manifest['totalBytes'] and plan['fullPartCount']==len(full),'Selected whole-game identity differs')
    wanted={Path(part['path']).name:part for part in full}
    if plan.get('deltaRelease'):
        for part in parts_of(plan['deltaRelease'],True,manifest):
            name=Path(part['path']).name
            if name in wanted:require(all(wanted[name][k]==part[k] for k in ('bytes','sha256')),'Shared delta asset differs')
            wanted[name]=part
    assets=plan['assets'];names=[a['name'] for a in assets]
    require(len(assets)<=1000 and len(set(names))==len(names) and set(names)==set(wanted)|{LAUNCHER_NAME,'delivery-manifest.json','SHA256SUMS.txt'},'Public asset set differs from the bounded plan')
    by_name={asset['name']:asset for asset in assets};whole=hashlib.sha256()
    for name,part in wanted.items():
        asset=by_name[name];require(asset['source']['kind']=='file','Fragments must be actual local release files')
        path=checked(asset['source']['path'],distribution)
        delta_parents=(distribution/'delta-from-v0.6.0',distribution/'delta-from-v0.6.0/parts',distribution/'delta-from-v0.6.0/downloads/forest-letters/releases/v0.7.0/delta-from-v0.6.0')
        require(path.name==name and (path.parent==distribution/'parts' or (name.startswith(DELTA_FILENAME) and path.parent in delta_parents)),'Fragment source is outside its exact release directory')
        require(all(asset[k]==part[k] for k in ('bytes','sha256')),'Plan asset metadata differs')
        file_asset(path,name,part,distribution)
    for part in full:
        with Path(by_name[Path(part['path']).name]['source']['path']).open('rb') as stream:
            for chunk in iter(lambda:stream.read(1024*1024),b''):whole.update(chunk)
    require(whole.hexdigest()==plan['gameSHA256'],'Actual whole release SHA differs')
    if plan.get('deltaRelease'):
        delta_whole=hashlib.sha256()
        for part in plan['deltaRelease']['parts']:
            with Path(by_name[Path(part['path']).name]['source']['path']).open('rb') as stream:
                for chunk in iter(lambda:stream.read(1024*1024),b''):delta_whole.update(chunk)
        require(delta_whole.hexdigest()==plan['deltaRelease']['sha256'],'Actual ordered delta fragments differ from the declared ZIP')
    setup=by_name[LAUNCHER_NAME];require(setup['source']['kind']=='file' and setup['bytes']==LAUNCHER_BYTES and setup['sha256']==LAUNCHER_SHA,'Accepted07 launcher identity differs')
    file_asset(setup['source']['path'],LAUNCHER_NAME,setup,native/'Builds/LauncherUpdate-20261020')
    meta=by_name['delivery-manifest.json'];require(meta['source']['kind']=='inline' and json.loads(meta['source']['text'])==manifest,'Public delivery metadata differs')
    sums=by_name['SHA256SUMS.txt'];require(sums['source']['kind']=='inline' and sums['source']['text']==''.join(a['sha256']+'  '+a['name']+'\n' for a in assets if a['name']!='SHA256SUMS.txt'),'Public SHA list differs')
    for asset in (meta,sums):delivery.materialize(asset)
    return plan

def verification_config(plan):
    require(plan.get('repository')==delivery.REPOSITORY and plan.get('version')==VERSION and plan.get('fingerprint')==delivery.canonical(plan),'Verification plan differs')
    return {key:plan[key] for key in ('repository','version','gameSHA256','gameBytes','fullPartCount')}|{'assets':[{key:a[key] for key in ('name','bytes','sha256')} for a in plan['assets']]}

def authenticated():
    result=subprocess.run([delivery.GIT,'credential','fill'],input='protocol=https\nhost=github.com\n\n',text=True,capture_output=True,timeout=30,
                          env={**os.environ,'GIT_TERMINAL_PROMPT':'0','GCM_INTERACTIVE':'Never'})
    fields=dict(line.split('=',1) for line in result.stdout.splitlines() if '=' in line)
    require(result.returncode==0 and fields.get('password'),'Existing GitHub credential is unavailable')
    token=fields['password'];opener=urllib.request.build_opener(delivery.NoRedirect())
    def metadata(path):
        require(path in ('/user','/repos/triper3/forest-letters','/repos/triper3/noctis-game-platform'),'Read-only account check boundary')
        request=urllib.request.Request('https://api.github.com'+path,headers={'Authorization':'Bearer '+token,'Accept':'application/vnd.github+json','User-Agent':'Noctis-Release07-Publisher'})
        with opener.open(request,timeout=30) as response:return json.load(response)
    require(metadata('/user')['login']=='triper3','Credential owner differs')
    for name in ('forest-letters','noctis-game-platform'):require(metadata('/repos/triper3/'+name)['private'] is True,'Product source privacy requirement failed')
    return delivery.GitHub(token)

def publish(plan,receipt,prune=False,progress_path=None,stage_only=False):
    require(not (stage_only and prune),'Draft-only staging cannot prune previous assets')
    validate_plan(plan)
    report_path(receipt,NATIVE)
    if progress_path:report_path(progress_path,NATIVE)
    remote=authenticated();lock=threading.Lock();completed=0
    def progress(asset,state):
        nonlocal completed
        with lock:
            completed+=1;row=dict(at=dt.datetime.now().astimezone().isoformat(),completed=completed,total=len(plan['assets']),state=state,name=asset['name'],bytes=asset['bytes'])
            if progress_path:
                with Path(progress_path).open('a',encoding='utf-8') as stream:stream.write(json.dumps(row)+'\n')
            print(json.dumps(row),flush=True)
    result=delivery.publish(plan,remote,create_repository=False,prune=prune,progress=progress,stage_only=stage_only)
    result.update(checkedAt=dt.datetime.now().astimezone().isoformat(),privateSourceRepositoriesVerified=True,gameSHA256=plan['gameSHA256'],gameBytes=plan['gameBytes'])
    # Publication receipts are snapshots; never replace a different previous one.
    pin_json(receipt,result,NATIVE);return result

def main():
    parser=argparse.ArgumentParser(description=__doc__);modes=parser.add_subparsers(dest='mode',required=True)
    prep=modes.add_parser('plan');prep.add_argument('--native',required=True);prep.add_argument('--launcher',required=True);prep.add_argument('--output',required=True);prep.add_argument('--delta-descriptor')
    pub=modes.add_parser('publish');pub.add_argument('--plan',required=True);pub.add_argument('--apply',action='store_true');publication=pub.add_mutually_exclusive_group();publication.add_argument('--prune',action='store_true');publication.add_argument('--stage-only',action='store_true');pub.add_argument('--receipt',required=True);pub.add_argument('--progress')
    verify=modes.add_parser('verification-config');verify.add_argument('--plan',required=True);verify.add_argument('--output',required=True)
    args=parser.parse_args()
    if args.mode=='plan':
        plan=prepare(args.native,args.launcher,args.output,args.delta_descriptor)
        print(json.dumps(dict(prepared=True,plan=args.output,assets=len(plan['assets']),fullParts=plan['fullPartCount'],bytes=sum(a['bytes'] for a in plan['assets']),published=False)))
    else:
        source=Path(args.plan);plan,_=read_json(source,NATIVE if source.is_relative_to(NATIVE) else PLATFORM/'output',2*1024*1024)
        if args.mode=='verification-config':pin_json(args.output,verification_config(plan),NATIVE);print(json.dumps(dict(prepared=True,output=args.output,privateSourceExported=False)))
        else:
            require(args.apply,'Publication requires explicit --apply under user authorization')
            if args.progress:
                p=report_path(args.progress,NATIVE);p.parent.mkdir(parents=True,exist_ok=True)
            print(json.dumps(publish(plan,args.receipt,args.prune,args.progress,args.stage_only)))

if __name__=='__main__':main()
