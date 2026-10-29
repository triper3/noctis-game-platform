"""Prepare/verify public binary Releases without publishing private source or using R2.

Plan is read-only. Publish requires --apply and a GITHUB_TOKEN supplied through
the process environment. Files are bounded fragments; no Actions artifacts,
LFS, public source export or duplicate whole-game ZIP is created.
"""
import argparse
import concurrent.futures
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request

REPOSITORY = 'triper3/forest-letters-downloads'
MARKER = '<!-- noctis-managed-binary-release-v1 -->'
GIT = r'D:\git\Git\bin\git.exe' if os.name == 'nt' else 'git'

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, target):
        return None

def require(value, message):
    if not value:
        raise ValueError(message)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def read(path):
    return json.loads(Path(path).read_text('utf-8-sig'))

def git(root, *args):
    return subprocess.check_output([GIT,'-C',str(root),*args], stderr=subprocess.PIPE)

def canonical(plan):
    return digest(json.dumps({k:plan[k] for k in ('repository','version','assets')},sort_keys=True,separators=(',',':')).encode())

def prepare(native, launcher, output):
    native=Path(native).resolve(); launcher=Path(launcher).resolve(); output=Path(output).resolve()
    require(not output.exists(),'Fresh plan output required')
    manifest=read(Path(__file__).resolve().parents[2]/'public/downloads/forest-letters/releases/v0.5.0/manifest.json')
    hosting=read(native/'Docs/DOWNLOAD_HOSTING-v0.5.0.json')
    require(manifest['version']==hosting['version']=='0.5.0','Only the currently published05 is selected; preview09 is not an approved game release')
    proof=read(launcher.parent/'build-proof.json')
    require(proof['status']=='pass' and proof['launcherVersion']=='0.7.0' and proof['productionFeedEnabled'],'Production launcher07 with existing signed feed required')
    require(launcher.is_relative_to(native/'Builds/LauncherUpdate-20261020') and digest(launcher.read_bytes())==proof['sha256'],'Launcher identity differs')
    assets=[]; refs={}
    for part in manifest['parts']:
        volume=next(v for v in hosting['volumes'] if v['first']<=part['index']<=v['last'])
        root=native/'Builds/Hosting/v0.5.0'/('publish-'+volume['id'])
        if str(root) not in refs: refs[str(root)]=git(root,'rev-parse','HEAD').decode().strip()
        obj='dist/'+part['path']; size=int(git(root,'cat-file','-s',refs[str(root)]+':'+obj))
        require(size==part['bytes'],'Frozen Git object size differs')
        assets.append(dict(name=Path(part['path']).name,bytes=size,sha256=part['sha256'],source=dict(kind='git',root=str(root),ref=refs[str(root)],path=obj)))
    template=read(Path(__file__).resolve().parents[2]/'tools/update-service/releases/v0.5.0/template.json')
    if template['game'].get('delta'):
        delta=template['game']['delta']; known={a['name']:a for a in assets}
        for part in delta['release']['parts']:
            name=Path(part['path']).name
            if name in known:
                require(known[name]['bytes']==part['bytes'] and known[name]['sha256']==part['sha256'],'Shared delta bytes differ');continue
            volume=next(v for v in delta['hosting']['volumes'] if v['first']<=part['index']<=v['last'])
            root=native/'Builds/Hosting/v0.5.0'/('publish-'+volume['id']);obj='dist/'+part['path']
            if str(root) not in refs:refs[str(root)]=git(root,'rev-parse','HEAD').decode().strip()
            size=int(git(root,'cat-file','-s',refs[str(root)]+':'+obj));require(size==part['bytes'],'Delta Git object size differs')
            assets.append(dict(name=name,bytes=size,sha256=part['sha256'],source=dict(kind='git',root=str(root),ref=refs[str(root)],path=obj)))
    assets.append(dict(name='NoctisLauncherSetup-v0.7.0.exe',bytes=launcher.stat().st_size,sha256=proof['sha256'],source=dict(kind='file',path=str(launcher))))
    manifest_bytes=(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n').encode()
    assets.append(dict(name='delivery-manifest.json',bytes=len(manifest_bytes),sha256=digest(manifest_bytes),source=dict(kind='inline',text=manifest_bytes.decode())))
    sums=''.join(a['sha256']+'  '+a['name']+'\n' for a in assets).encode()
    assets.append(dict(name='SHA256SUMS.txt',bytes=len(sums),sha256=digest(sums),source=dict(kind='inline',text=sums.decode())))
    plan=dict(schema=1,repository=REPOSITORY,version=manifest['version'],assets=assets,
              gameSHA256=manifest['sha256'],gameBytes=manifest['totalBytes'],
              latestOnly=True,published=False,sourceRepositoriesRemainPrivate=True,
              verification='Git object sizes pinned now; each complete local SHA mandatory before upload and GitHub asset digest mandatory before activation')
    plan['fingerprint']=canonical(plan)
    output.parent.mkdir(parents=True,exist_ok=True);output.write_text(json.dumps(plan,ensure_ascii=False,indent=2),encoding='utf-8')
    return plan

def materialize(asset):
    source=asset['source']
    if source['kind']=='git':
        require(re.fullmatch('[0-9a-f]{40}',source['ref']),'Pinned Git SHA required')
        require(source['path'].startswith('dist/downloads/forest-letters/releases/'),'Only release payload objects may be exported')
        body=git(source['root'],'show',source['ref']+':'+source['path'])
    elif source['kind']=='file': body=Path(source['path']).read_bytes()
    elif source['kind']=='inline': body=source['text'].encode()
    else: raise ValueError('Unsupported local asset source')
    require(len(body)==asset['bytes'] and digest(body)==asset['sha256'],'Complete local asset SHA/size differs: '+asset['name'])
    return body

class GitHub:
    def __init__(self,token):
        require(token,'GITHUB_TOKEN must be provided via process environment, never a CLI argument')
        self.token=token
        self.opener=urllib.request.build_opener(NoRedirect())
    def request(self,method,path,payload=None,body=None,name=None):
        require(path.startswith('/repos/'+REPOSITORY+'/') or path in ('/repos/'+REPOSITORY,'/user/repos'),'API repository boundary rejected')
        base='https://uploads.github.com' if name else 'https://api.github.com'
        if name: path+='?name='+urllib.parse.quote(name,safe='')
        if payload is not None: body=json.dumps(payload).encode()
        headers={'Authorization':'Bearer '+self.token,'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'Noctis-Binary-Release-Publisher'}
        if body is not None: headers.update({'Content-Type':'application/octet-stream' if name else 'application/json','Content-Length':str(len(body))})
        try:
            with self.opener.open(urllib.request.Request(base+path,data=body,headers=headers,method=method),timeout=180) as response:
                data=response.read();return json.loads(data) if data else None
        except urllib.error.HTTPError as error:
            if error.code==404:return None
            raise RuntimeError('GitHub API HTTP '+str(error.code)+' for '+method+' '+path.split('?')[0]) from None
    def pages(self,path):
        result=[]
        for page in range(1,101):
            rows=self.request('GET',path+('?page=' if '?' not in path else '&page=')+str(page)+'&per_page=100')
            require(isinstance(rows,list),'Expected bounded GitHub list')
            result.extend(rows)
            if len(rows)<100:return result
        raise ValueError('GitHub pagination exceeded bound')

def verify_activation(plan):
    public=urllib.request.build_opener(NoRedirect())
    url='https://games.soldavia-demo.com/downloads/forest-letters/delivery-channel.json'
    headers={'User-Agent':'NoctisLauncher/0.7.0','Accept-Encoding':'identity','Cache-Control':'no-cache'}
    with public.open(urllib.request.Request(url,headers=headers),timeout=30) as response:
        require(response.status==200,'Public website activation not verified')
        data=response.read(8193);require(len(data)<=8192,'Public channel metadata too large');channel=json.loads(data)
    require(channel.get('enabled') is True and channel.get('repository')==REPOSITORY and channel.get('provider')=='github-releases' and channel.get('version')==plan['version'] and channel.get('sha256')==plan['gameSHA256'] and channel.get('totalBytes')==plan['gameBytes'],'Website has not switched to this exact release; keep older payloads')
    first=next(a for a in plan['assets'] if a['name'].endswith('.part001'))
    probe='https://noctis-game-updates.xiaoandy16.chatgpt.site/downloads/forest-letters/github/v'+plan['version']+'/'+first['name']
    expected=materialize(first)[:4096]
    with public.open(urllib.request.Request(probe,headers={**headers,'Range':'bytes=0-4095'}),timeout=30) as response:
        require(response.status==206 and response.headers.get('Content-Range')=='bytes 0-4095/'+str(first['bytes']) and response.read(4097)==expected,'Public delivery Range/actual-byte proof failed; keep older payloads')

def selected_release(remote,version):
    prefix='/repos/'+REPOSITORY
    release=remote.request('GET',prefix+'/releases/tags/v'+version)
    if release is not None:return release
    # GitHub's by-tag endpoint can omit unpublished drafts before the tag exists.
    candidates=[r for r in remote.pages(prefix+'/releases') if r and r.get('tag_name')=='v'+version]
    require(len(candidates)<=1,'Multiple drafts share this tag; never create or overwrite another')
    return candidates[0] if candidates else None

def publish(plan,remote,create_repository=False,prune=False,activation_check=verify_activation,progress=None,stage_only=False):
    require(not (stage_only and prune),'Draft-only staging cannot prune previous assets')
    require(plan['schema']==1 and plan['repository']==REPOSITORY and re.fullmatch(r'\d+\.\d+\.\d+',plan['version']),'Invalid selected release')
    require(plan['fingerprint']==canonical(plan),'Plan changed after review')
    require(1<=len(plan['assets'])<=1000 and len({a['name'] for a in plan['assets']})==len(plan['assets']),'Invalid/duplicate asset list')
    for a in plan['assets']:
        require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,199}',a['name']) and 0<a['bytes']<2*1024**3 and re.fullmatch('[a-f0-9]{64}',a['sha256']),'Asset exceeds GitHub contract')
    repo=remote.request('GET','/repos/'+REPOSITORY)
    if repo is None:
        require(create_repository,'Download-only repository is not created; request explicit creation at publication')
        repo=remote.request('POST','/user/repos',dict(name=REPOSITORY.split('/')[1],private=False,auto_init=True,description='Public Forest Letters game binaries and SHA manifests. Game source stays private.'))
    require(repo['full_name']==REPOSITORY and repo['private'] is False,'Preserve private source repositories; only fixed public binary repository is supported')
    prefix='/repos/'+REPOSITORY; tag='v'+plan['version']
    release=selected_release(remote,plan['version'])
    metadata=MARKER+'\n'+json.dumps(dict(fingerprint=plan['fingerprint'],names=[a['name'] for a in plan['assets']]),separators=(',',':'))
    if release is None:release=remote.request('POST',prefix+'/releases',dict(tag_name=tag,name='林间来信 '+plan['version'],body=metadata,draft=True,prerelease=False))
    require(release['body']==metadata,'Existing release has different provenance; never overwrite or move its tag')
    require(not stage_only or release['draft'],'Release is already public; draft-only staging cannot change its publication state')
    release_id=release['id']
    release_path=prefix+'/releases/'+str(release_id)
    existing={a['name']:a for a in remote.pages(release_path+'/assets')}
    def transfer(asset):
        old=existing.get(asset['name'])
        if old is not None:
            require(old.get('state')=='uploaded' and old['size']==asset['bytes'] and old.get('digest')=='sha256:'+asset['sha256'],'Existing upload differs; no automatic overwrite')
            if progress:progress(asset,'reused')
            return asset['name']
        require(release['draft'],'Published release is immutable; missing asset cannot be silently added')
        body=materialize(asset)
        state='uploaded'
        for attempt in range(3):
            try:
                result=remote.request('POST',release_path+'/assets',body=body,name=asset['name'])
                break
            except urllib.error.HTTPError:
                # HTTPError is a URLError subclass, but HTTP/contract failures
                # are not evidence that retransmission is safe.
                raise
            except (urllib.error.URLError,TimeoutError,ConnectionError,http.client.IncompleteRead):
                current=remote.request('GET',release_path)
                require(current and current['id']==release_id and current['body']==metadata and current['draft'],'Release changed after an interrupted upload; no retransmission allowed')
                matches=[row for row in remote.pages(release_path+'/assets') if row['name']==asset['name']]
                require(len(matches)<=1,'Repeated remote asset name after interrupted upload; no overwrite allowed')
                if matches:
                    result=matches[0]
                    require(result.get('state')=='uploaded' and result['size']==asset['bytes'] and result.get('digest')=='sha256:'+asset['sha256'],'Interrupted upload left a different/incomplete asset; no automatic overwrite or delete')
                    state='recovered'
                    break
                if attempt==2:
                    raise
                time.sleep(2**attempt)
        require(result and result.get('state')=='uploaded' and result['size']==asset['bytes'] and result.get('digest')=='sha256:'+asset['sha256'],'Uploaded GitHub digest differs or unavailable; draft remains inactive')
        if progress:progress(asset,state)
        return asset['name']
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        uploaded=list(pool.map(transfer,plan['assets']))
    assets=remote.pages(release_path+'/assets')
    require({a['name'] for a in assets}==set(uploaded),'Remote asset set differs; draft remains inactive')
    for asset in assets:
        expected=next(a for a in plan['assets'] if a['name']==asset['name'])
        require(asset['size']==expected['bytes'] and asset.get('digest')=='sha256:'+expected['sha256'],'Final remote digest differs')
    prior_releases=remote.pages(prefix+'/releases')
    selected=tuple(map(int,plan['version'].split('.')))
    for prior in prior_releases:
        if prior['id']==release['id'] or prior.get('draft') or not prior.get('body','').startswith(MARKER+'\n'):continue
        tag=prior.get('tag_name','')
        require(re.fullmatch(r'v\d+\.\d+\.\d+',tag),'Managed release tag is not recognized; preserve all previous assets')
        require(tuple(map(int,tag[1:].split('.'))) < selected,'A newer managed release exists; refuse rollback activation or cleanup')
    if stage_only:
        staged=selected_release(remote,plan['version'])
        require(staged and staged['id']==release['id'] and staged['body']==metadata and staged['draft'],'Draft publication state changed while uploading; staging cannot confirm an inactive release')
        return dict(success=True,repository=REPOSITORY,version=plan['version'],releaseId=release['id'],assets=len(assets),draft=True,published=False,stageOnly=True,removedOlderAssets=[],latestOnlyPruningRequested=False,sourceRepositoriesChanged=False,url=staged.get('html_url'))
    activated=release if not release['draft'] else remote.request('PATCH',release_path,dict(draft=False,make_latest='true'))
    require(activated and not activated['draft'],'Activation not confirmed; no old payload cleanup')
    removed=[]
    if prune:
        activation_check(plan) # Website and actual delivery must work before any older asset removal.
        for prior in prior_releases:
            if prior['id']==release['id'] or prior.get('draft') or not prior.get('body','').startswith(MARKER+'\n'):continue
            old=json.loads(prior['body'].split('\n',1)[1]);names=set(old['names'])
            require(len(names)<=1000 and all(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,199}',n) for n in names),'Prior managed manifest invalid')
            for asset in remote.pages(prefix+'/releases/'+str(prior['id'])+'/assets'):
                if asset['name'] not in names:continue
                remote.request('DELETE',prefix+'/releases/assets/'+str(asset['id']));removed.append(asset['name'])
            require(not any(a['name'] in names for a in remote.pages(prefix+'/releases/'+str(prior['id'])+'/assets')),'Older managed assets remain; latest-only cleanup not verified')
    return dict(success=True,repository=REPOSITORY,version=plan['version'],releaseId=release['id'],assets=len(assets),draft=False,published=True,stageOnly=False,removedOlderAssets=removed,latestOnlyPruningRequested=prune,sourceRepositoriesChanged=False,url=activated.get('html_url'))

def main():
    parser=argparse.ArgumentParser(description=__doc__);sub=parser.add_subparsers(dest='mode',required=True)
    prepare_cmd=sub.add_parser('plan');prepare_cmd.add_argument('--native',required=True);prepare_cmd.add_argument('--launcher',required=True);prepare_cmd.add_argument('--output',required=True)
    publish_cmd=sub.add_parser('publish');publish_cmd.add_argument('--plan',required=True);publish_cmd.add_argument('--apply',action='store_true');publish_cmd.add_argument('--create-download-repository',action='store_true');publish_modes=publish_cmd.add_mutually_exclusive_group();publish_modes.add_argument('--prune-older-managed-assets',action='store_true');publish_modes.add_argument('--stage-only',action='store_true');publish_cmd.add_argument('--receipt',required=True)
    args=parser.parse_args()
    if args.mode=='plan':
        plan=prepare(args.native,args.launcher,args.output);print(json.dumps(dict(success=True,plan=args.output,assets=len(plan['assets']),bytes=sum(a['bytes'] for a in plan['assets']),published=False)))
    else:
        require(args.apply,'Publication requires explicit --apply after user review')
        result=publish(read(args.plan),GitHub(os.environ.get('GITHUB_TOKEN')),args.create_download_repository,args.prune_older_managed_assets,stage_only=args.stage_only)
        Path(args.receipt).write_text(json.dumps(result,indent=2),encoding='utf-8');print(json.dumps(result))

if __name__=='__main__':main()
