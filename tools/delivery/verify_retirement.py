"""Read-only verification of retired live volumes and their moved local payloads."""
import concurrent.futures
import datetime as dt
import hashlib
import json
from pathlib import Path
import subprocess
import time
import urllib.error
import urllib.request

REPORT=Path('E:/UnrealProjects/ForestLetters/Saved/Reports/Delivery10')
GIT='D:/git/Git/bin/git.exe'
def read(path):return json.loads(Path(path).read_text('utf-8-sig'))
plan=read(REPORT/'legacy-volumes-plan.json');rows=read(REPORT/'retirement-cloud-complete.json')['completed']
assert len(rows)==32 and {r['source']['project_id'] for r in rows}=={v['project_id'] for v in plan['entries']}
assert all(r['deployment']['status']=='succeeded' and r['saved']['archive_storage']['file_count']==3 for r in rows)

def fetch(url):
    request=urllib.request.Request(url,headers={'User-Agent':'NoctisLauncher/0.7.0','Cache-Control':'no-cache','Accept-Encoding':'identity'})
    try:
        with urllib.request.urlopen(request,timeout=30) as response:return response.status,response.headers,response.read(8193)
    except urllib.error.HTTPError as error:return error.code,error.headers,error.read(8193)

def verify(row):
    source=row['source'];root=source['checkout_path'];commit=source['sourceOpening']['commit_sha']
    members=subprocess.check_output([GIT,'-C',root,'ls-tree','-r','--name-only',commit],text=True).splitlines()
    old=next(p[5:] for p in members if p.startswith('dist/downloads/forest-letters/') and '.zip.part' in p)
    last=None
    for attempt in range(3):
        try:
            status,headers,body=fetch(source['origin']+'/retired.json')
            assert status==200 and len(body)<8193
            metadata=json.loads(body);assert metadata['status']=='retired' and metadata['gameVersion']=='0.5.0'
            status,headers,body=fetch(source['origin']+'/'+old)
            assert status in (404,410) or (status==200 and 'text/html' in headers.get('Content-Type','') and '下载已迁移'.encode() in body)
            return dict(volume=row['volume'],success=True,metadataStatus='retired',oldPayloadURL=source['origin']+'/'+old,oldPayloadStatus=status,oldPayloadNotServed=True)
        except Exception as error:
            last=type(error).__name__+': '+str(error)
            if attempt<2:time.sleep(2)
    return dict(volume=row['volume'],success=False,error=last)

with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:results=list(pool.map(verify,rows))
collection=[]
for path in REPORT.glob('retirement-collection-*.json'):
    if path.name=='retirement-collection-batch.json':continue
    data=read(path);total=0
    for file in data['files']:
        target=Path(data['destination'])/file['relative'];assert target.is_file() and target.stat().st_size==file['bytes']
        with target.open('rb') as stream:assert hashlib.file_digest(stream,'sha256').hexdigest()==file['sha256']
        total+=file['bytes']
    assert total==data['bytes']
    assert not any('.zip.part' in f.name for f in (Path(data['source'])).rglob('*') if f.is_file())
    collection.append(dict(volume=data['volume'],files=len(data['files']),bytes=total,verified=True))
assert len(collection)==32
proof=dict(success=all(v['success'] for v in results),checkedAt=dt.datetime.now().astimezone().isoformat(),
    retiredVolumes=len(results),http=results,localCollections=collection,collectedBytes=sum(v['bytes'] for v in collection),
    historicalArchivesPhysicallyPurged=False,sourceHistoryPreserved=True,freedBytes=0,
    scope='Current public volume endpoints only. Every new archive has3 files; previous version archives and Git objects remain in the hosting service.')
(REPORT/'retirement-verified.json').write_text(json.dumps(proof,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:proof[k] for k in ('success','retiredVolumes','collectedBytes','historicalArchivesPhysicallyPurged','freedBytes')}))
assert proof['success'],json.dumps([v for v in results if not v['success']])
