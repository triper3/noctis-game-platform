"""Run the user-approved fixed release with existing Git Credential Manager auth.

No credential is printed, written, placed in argv, or forwarded outside GitHub.
The caller must already have user approval for creating the public binary repo.
"""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import subprocess
import threading
import urllib.request
import github_release as delivery

parser=argparse.ArgumentParser();parser.add_argument('--plan',required=True);parser.add_argument('--receipt',required=True)
parser.add_argument('--progress',required=True);parser.add_argument('--prune',action='store_true');args=parser.parse_args()
env={**os.environ,'GIT_TERMINAL_PROMPT':'0','GCM_INTERACTIVE':'Never'}
auth=subprocess.run([delivery.GIT,'credential','fill'],input='protocol=https\nhost=github.com\n\n',text=True,capture_output=True,env=env,timeout=30)
fields=dict(line.split('=',1) for line in auth.stdout.splitlines() if '=' in line)
delivery.require(auth.returncode==0 and fields.get('password'),'Existing GitHub credential unavailable; no token accepted through argv/files')
token=fields['password'];opener=urllib.request.build_opener(delivery.NoRedirect())
headers={'Authorization':'Bearer '+token,'Accept':'application/vnd.github+json','User-Agent':'Noctis-Approved-Delivery10'}
def metadata(path):
    delivery.require(path in ('/user','/repos/triper3/forest-letters','/repos/triper3/noctis-game-platform'),'Read-only metadata boundary')
    with opener.open(urllib.request.Request('https://api.github.com'+path,headers=headers),timeout=30) as response:return json.load(response)
delivery.require(metadata('/user')['login']=='triper3','Credential owner differs; do not create a public repository for another account')
for name in ('forest-letters','noctis-game-platform'):
    repo=metadata('/repos/triper3/'+name);delivery.require(repo['private'] is True,'Private source repository requirement failed')
plan=delivery.read(args.plan);delivery.require(plan['version']=='0.5.0' and len(plan['assets'])==107,'Approved formal05 plan differs')
lock=threading.Lock();completed=0
def progress(asset,state):
    global completed
    with lock:
        completed+=1;row=dict(at=dt.datetime.now().astimezone().isoformat(),completed=completed,total=len(plan['assets']),state=state,name=asset['name'],bytes=asset['bytes'])
        with Path(args.progress).open('a',encoding='utf-8') as stream:stream.write(json.dumps(row)+'\n')
        print(json.dumps(row),flush=True)
print(json.dumps(dict(approved=True,privateSourceRepositoriesVerified=True,repository=delivery.REPOSITORY,assets=len(plan['assets']))),flush=True)
result=delivery.publish(plan,delivery.GitHub(token),create_repository=True,prune=args.prune,progress=progress)
result['checkedAt']=dt.datetime.now().astimezone().isoformat();result['privateSourceRepositoriesVerified']=True
Path(args.receipt).write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8');print(json.dumps(result),flush=True)
