import copy
import importlib.util
import json
from pathlib import Path
import threading
import unittest

spec=importlib.util.spec_from_file_location('publisher',Path(__file__).with_name('github_release.py'))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

def plan():
    body=b'latest verified payload'
    data=dict(schema=1,repository=p.REPOSITORY,version='0.5.0',gameSHA256=p.digest(body),gameBytes=len(body),assets=[dict(name='game.part001',bytes=len(body),sha256=p.digest(body),source=dict(kind='inline',text=body.decode()))])
    data['fingerprint']=p.canonical(data);return data

class FakeGitHub:
    def __init__(self):
        self.repo={'full_name':p.REPOSITORY,'private':False};self.release=None;self.assets=[];self.calls=[];self.bad_digest=False;self.fail_upload=False
        self.prior={'id':5,'tag_name':'v0.4.0','body':p.MARKER+'\n'+json.dumps({'names':['old.part001']}),'draft':False}
        self.old_assets=[{'id':77,'name':'old.part001'},{'id':78,'name':'unmanaged.txt'}];self.lock=threading.Lock()
    def request(self,method,path,payload=None,body=None,name=None):
        with self.lock:
            self.calls.append((method,path,name))
            if path=='/repos/'+p.REPOSITORY:return self.repo
            if path=='/user/repos':self.repo={'full_name':p.REPOSITORY,'private':payload['private']};return self.repo
            if '/releases/tags/' in path:return self.release
            if path.endswith('/releases') and method=='POST':self.release={**payload,'id':9,'html_url':'https://github.com/'+p.REPOSITORY+'/releases/tag/v0.5.0'};return self.release
            if path.endswith('/assets') and method=='POST':
                if self.fail_upload:raise RuntimeError('simulated interrupted upload')
                asset=dict(id=100+len(self.assets),name=name,state='uploaded',size=len(body),digest='sha256:'+('0'*64 if self.bad_digest else p.digest(body)));self.assets.append(asset);return asset
            if path.endswith('/releases/9') and method=='PATCH':self.release.update(payload);return self.release
            if '/releases/assets/' in path and method=='DELETE':
                self.old_assets=[a for a in self.old_assets if a['id']!=int(path.rsplit('/',1)[1])];return None
            raise AssertionError((method,path))
    def pages(self,path):
        if path.endswith('/releases/9/assets'):return self.assets
        if path.endswith('/releases/5/assets'):return self.old_assets
        if path.endswith('/releases'):return [self.release,self.prior,{'id':4,'body':'unmanaged release','draft':False}]
        raise AssertionError(path)

class PublisherTests(unittest.TestCase):
    def test_draft_upload_digest_then_activation(self):
        api=FakeGitHub();result=p.publish(plan(),api);self.assertTrue(result['success']);self.assertFalse(api.release['draft']);self.assertFalse(any(c[0]=='DELETE' for c in api.calls))
    def test_resume_reuses_exact_uploaded_asset(self):
        api=FakeGitHub();p.publish(plan(),api);api.calls=[];p.publish(plan(),api);self.assertFalse(any(c[0]=='POST' for c in api.calls))
    def test_resume_finds_unpublished_draft_when_tag_endpoint_returns404(self):
        class DraftAPI(FakeGitHub):
            def request(self,method,path,*args,**kwargs):
                if '/releases/tags/' in path:return None
                return super().request(method,path,*args,**kwargs)
        api=DraftAPI();api.fail_upload=True
        with self.assertRaises(RuntimeError):p.publish(plan(),api)
        api.fail_upload=False;p.publish(plan(),api)
        self.assertEqual(sum(c[0]=='POST' and c[1].endswith('/releases') for c in api.calls),1)
    def test_wrong_remote_digest_never_activates_or_deletes(self):
        api=FakeGitHub();api.bad_digest=True
        with self.assertRaises(ValueError):p.publish(plan(),api)
        self.assertTrue(api.release['draft']);self.assertFalse(any(c[0] in ('PATCH','DELETE') for c in api.calls))
    def test_interruption_keeps_draft_and_previous_release(self):
        api=FakeGitHub();api.fail_upload=True
        with self.assertRaises(RuntimeError):p.publish(plan(),api)
        self.assertTrue(api.release['draft']);self.assertFalse(any(c[0]=='DELETE' for c in api.calls))
    def test_local_sha_failure_prevents_upload(self):
        data=plan();data['assets'][0]['source']['text']='corrupt';data['fingerprint']=p.canonical(data);api=FakeGitHub()
        with self.assertRaises(ValueError):p.publish(data,api)
        self.assertFalse(api.assets)
    def test_changed_plan_rejected_before_external_requests(self):
        data=plan();data['assets'][0]['bytes']+=1;api=FakeGitHub()
        with self.assertRaises(ValueError):p.publish(data,api)
        self.assertFalse(api.calls)
    def test_different_existing_release_never_overwritten(self):
        api=FakeGitHub();api.release={'id':9,'body':'user release','draft':False}
        with self.assertRaises(ValueError):p.publish(plan(),api)
        self.assertFalse(any(c[0] in ('POST','PATCH','DELETE') for c in api.calls))
    def test_private_repository_is_never_made_public(self):
        api=FakeGitHub();api.repo['private']=True
        with self.assertRaises(ValueError):p.publish(plan(),api)
        self.assertFalse(any(c[0]!='GET' for c in api.calls))
    def test_new_repository_requires_explicit_creation_flag(self):
        api=FakeGitHub();api.repo=None
        with self.assertRaises(ValueError):p.publish(plan(),api)
        self.assertFalse(any(c[0]=='POST' for c in api.calls))
        p.publish(plan(),api,create_repository=True);self.assertFalse(api.repo['private'])
    def test_old_assets_retained_if_website_not_activated(self):
        api=FakeGitHub()
        def inactive(_):raise ValueError('website still uses old provider')
        with self.assertRaises(ValueError):p.publish(plan(),api,prune=True,activation_check=inactive)
        self.assertFalse(any(c[0]=='DELETE' for c in api.calls))
    def test_only_managed_old_assets_removed_after_activation(self):
        api=FakeGitHub();result=p.publish(plan(),api,prune=True,activation_check=lambda _:None)
        self.assertEqual(result['removedOlderAssets'],['old.part001']);deletes=[c for c in api.calls if c[0]=='DELETE'];self.assertEqual(len(deletes),1);self.assertTrue(deletes[0][1].endswith('/77'))
    def test_newer_managed_release_blocks_activation_and_cleanup(self):
        api=FakeGitHub();api.prior['tag_name']='v0.6.0'
        with self.assertRaises(ValueError):p.publish(plan(),api,prune=True,activation_check=lambda _:None)
        self.assertTrue(api.release['draft']);self.assertFalse(any(c[0] in ('PATCH','DELETE') for c in api.calls))
    def test_asset_limit_enforced_before_api(self):
        data=plan();data['assets'][0]['bytes']=2*1024**3;data['fingerprint']=p.canonical(data);api=FakeGitHub()
        with self.assertRaises(ValueError):p.publish(data,api)
        self.assertFalse(api.calls)

if __name__=='__main__':unittest.main()
