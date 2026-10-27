"""Publish only generic delivery automation and already-public source metadata."""
import base64
import json
import os
from pathlib import Path
import subprocess
import urllib.parse
import github_release as delivery

native=Path('E:/UnrealProjects/ForestLetters');platform=Path(__file__).resolve().parents[2]
report=native/'Saved/Reports/Delivery10';plan=delivery.read(report/'publish-plan.json')
result=subprocess.run([delivery.GIT,'credential','fill'],input='protocol=https\nhost=github.com\n\n',capture_output=True,text=True,timeout=30,env={**os.environ,'GCM_INTERACTIVE':'Never','GIT_TERMINAL_PROMPT':'0'})
auth=dict(l.split('=',1) for l in result.stdout.splitlines() if '=' in l);remote=delivery.GitHub(auth['password'])
prefix='/repos/'+delivery.REPOSITORY;release=delivery.selected_release(remote,'0.5.0');assert release['draft']
expected_body=delivery.MARKER+'\n'+json.dumps(dict(fingerprint=plan['fingerprint'],names=[a['name'] for a in plan['assets']]),separators=(',',':'))
assert release['body']==expected_body
release_path=prefix+'/releases/'+str(release['id']);present={a['name']:a for a in remote.pages(release_path+'/assets')}
launcher=next(a for a in plan['assets'] if a['name'].endswith('.exe'))
if launcher['name'] not in present:
    data=delivery.materialize(launcher);a=remote.request('POST',release_path+'/assets',body=data,name=launcher['name'])
    assert a['size']==launcher['bytes'] and a['digest']=='sha256:'+launcher['sha256']
else:assert present[launcher['name']]['digest']=='sha256:'+launcher['sha256']
hosting=delivery.read(native/'Docs/DOWNLOAD_HOSTING-v0.5.0.json')
manifest=delivery.read(platform/'public/downloads/forest-letters/releases/v0.5.0/manifest.json')
template=delivery.read(platform/'tools/update-service/releases/v0.5.0/template.json')
urls={}
for part in manifest['parts']:
    volume=next(v for v in hosting['volumes'] if v['first']<=part['index']<=v['last'])
    urls[Path(part['path']).name]=volume['origin'].rstrip('/')+'/'+part['path']
for part in template['game']['delta']['release']['parts']:
    name=Path(part['path']).name
    if name in urls:continue
    volume=next(v for v in template['game']['delta']['hosting']['volumes'] if v['first']<=part['index']<=v['last'])
    urls[name]=volume['origin'].rstrip('/')+'/'+part['path']
assets=[]
for a in plan['assets']:
    item={k:a[k] for k in ('name','bytes','sha256')}
    if a['name'] in urls:item['sourceUrl']=urls[a['name']]
    elif a['source']['kind']=='inline':item['inline']=a['source']['text']
    else:assert a['name']==launcher['name']
    assets.append(item)
config=dict(repository=delivery.REPOSITORY,version=plan['version'],releaseId=release['id'],releaseBody=expected_body,gameSHA256=plan['gameSHA256'],assets=assets,sourceHosts=sorted({urllib.parse.urlparse(u).netloc for u in urls.values()}))
workflow='''name: Transfer verified current release
on: workflow_dispatch
permissions:
  contents: write
concurrency:
  group: current-game-release-transfer
  cancel-in-progress: false
jobs:
  transfer:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v5
        with:
          persist-credentials: false
      - name: Transfer public binary fragments and verify GitHub digests
        env:
          GH_TOKEN: ${{ github.token }}
        run: python3 .github/cloud_transfer.py
'''
files={'.github/cloud_transfer.py':Path(__file__).with_name('cloud_transfer.py').read_text(),'.github/release-transfer-v0.5.0.json':json.dumps(config,ensure_ascii=False,indent=2)+'\n','.github/workflows/transfer-current-release.yml':workflow}
for path,text in files.items():
    assert not any(value in text for value in ('E:/UnrealProjects','E:\\\\UnrealProjects','BEGIN PRIVATE KEY','publicKeyXml'))
    target=prefix+'/contents/'+path;existing=remote.request('GET',target)
    if existing and base64.b64decode(existing['content']).decode()==text:continue
    payload=dict(message='Configure public binary-only cloud transfer; keep game and platform source private',content=base64.b64encode(text.encode()).decode())
    if existing:payload['sha']=existing['sha']
    response=remote.request('PUT',target,payload);assert response
remote.request('POST',prefix+'/actions/workflows/transfer-current-release.yml/dispatches',{'ref':'main'})
proof=dict(dispatched=True,repository=delivery.REPOSITORY,assets=len(assets),privateGameOrPlatformSourcePublished=False,standardPublicRunner=True,paidRunnerOrArtifacts=False)
(report/'cloud-transfer-dispatched.json').write_text(json.dumps(proof,indent=2));print(json.dumps(proof))
