import copy
import importlib.util
import json
from pathlib import Path
import threading
import unittest
from unittest.mock import patch
import urllib.error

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
            if path.endswith('/releases/9') and method=='GET':return self.release
            if path.endswith('/releases/9') and method=='PATCH':self.release.update(payload);return self.release
            if '/releases/assets/' in path and method=='DELETE':
                self.old_assets=[a for a in self.old_assets if a['id']!=int(path.rsplit('/',1)[1])];return None
            raise AssertionError((method,path))
    def pages(self,path):
        if path.endswith('/releases/9/assets'):return self.assets
        if path.endswith('/releases/5/assets'):return self.old_assets
        if path.endswith('/releases'):return [self.release,self.prior,{'id':4,'body':'unmanaged release','draft':False}]
        raise AssertionError(path)

class InterruptedGitHub(FakeGitHub):
    def __init__(self,errors,stored=False):
        super().__init__();self.errors=list(errors);self.stored=stored;self.after_store=None;self.on_recovery=None
    def request(self,method,path,*args,**kwargs):
        if method=='GET' and path.endswith('/releases/9') and self.on_recovery:
            self.on_recovery(self)
        if method=='POST' and path.endswith('/assets') and self.errors:
            error=self.errors.pop(0)
            if self.stored:
                asset=super().request(method,path,*args,**kwargs)
                if self.after_store:self.after_store(asset)
            else:self.calls.append((method,path,kwargs.get('name')))
            raise error
        return super().request(method,path,*args,**kwargs)

class PublisherTests(unittest.TestCase):
    def test_uploaded_asset_with_lost_response_is_recovered_without_retransmission(self):
        api=InterruptedGitHub([urllib.error.URLError('response lost')],stored=True);progress=[]
        with patch.object(p.time,'sleep') as sleep:
            result=p.publish(plan(),api,stage_only=True,progress=lambda asset,state:progress.append((asset['name'],state)))
        self.assertTrue(result['draft']);self.assertEqual(sum(c[0]=='POST' and c[1].endswith('/assets') for c in api.calls),1)
        self.assertEqual(progress,[('game.part001','recovered')]);sleep.assert_not_called()
        self.assertFalse(any(c[0] in ('PATCH','DELETE') for c in api.calls))
    def test_missing_asset_is_retried_only_after_confirming_unchanged_draft(self):
        for error in (urllib.error.URLError('closed'),TimeoutError('timeout'),ConnectionResetError('reset')):
            with self.subTest(error=type(error).__name__):
                api=InterruptedGitHub([error]);progress=[]
                with patch.object(p.time,'sleep') as sleep:
                    p.publish(plan(),api,stage_only=True,progress=lambda asset,state:progress.append(state))
                posts=[i for i,c in enumerate(api.calls) if c[0]=='POST' and c[1].endswith('/assets')]
                reads=[i for i,c in enumerate(api.calls) if c[:2]==('GET','/repos/'+p.REPOSITORY+'/releases/9')]
                self.assertEqual(len(posts),2);self.assertEqual(len(reads),1);self.assertLess(posts[0],reads[0]);self.assertLess(reads[0],posts[1])
                self.assertEqual(progress,['uploaded']);sleep.assert_called_once_with(1)
    def test_recovery_rejects_wrong_digest_or_partial_remote_asset_without_overwrite(self):
        for key,value in [('digest','sha256:'+'0'*64),('state','starter'),('size',0)]:
            with self.subTest(key=key):
                api=InterruptedGitHub([urllib.error.URLError('lost')],stored=True);api.after_store=lambda row:row.update({key:value})
                with patch.object(p.time,'sleep') as sleep,self.assertRaises(ValueError):p.publish(plan(),api,stage_only=True)
                self.assertTrue(api.release['draft']);self.assertEqual(len(api.old_assets),2);sleep.assert_not_called()
                self.assertEqual(sum(c[0]=='POST' and c[1].endswith('/assets') for c in api.calls),1)
                self.assertFalse(any(c[0] in ('PATCH','DELETE') for c in api.calls))
    def test_persistent_upload_failure_is_limited_to_three_attempts(self):
        api=InterruptedGitHub([urllib.error.URLError('closed') for _ in range(5)]);progress=[]
        with patch.object(p.time,'sleep') as sleep,self.assertRaises(urllib.error.URLError):
            p.publish(plan(),api,stage_only=True,progress=lambda *args:progress.append(args))
        self.assertEqual(sum(c[0]=='POST' and c[1].endswith('/assets') for c in api.calls),3)
        self.assertEqual([call.args for call in sleep.call_args_list],[(1,),(2,)])
        self.assertEqual(progress,[]);self.assertTrue(api.release['draft']);self.assertEqual(len(api.old_assets),2)
    def test_recovery_refuses_a_changed_release_before_any_retransmission(self):
        for key,value in [('draft',False),('body','changed provenance'),('id',99)]:
            with self.subTest(key=key):
                api=InterruptedGitHub([urllib.error.URLError('closed')]);api.on_recovery=lambda remote:remote.release.update({key:value})
                with patch.object(p.time,'sleep') as sleep,self.assertRaises(ValueError):p.publish(plan(),api,stage_only=True)
                self.assertEqual(sum(c[0]=='POST' and c[1].endswith('/assets') for c in api.calls),1);sleep.assert_not_called()
                self.assertFalse(any(c[0] in ('PATCH','DELETE') for c in api.calls))
    def test_http_and_non_network_errors_are_not_retried(self):
        for error in (urllib.error.HTTPError('https://api.github.com',403,'Forbidden',{},None),RuntimeError('contract failure')):
            with self.subTest(error=type(error).__name__):
                api=InterruptedGitHub([error])
                with patch.object(p.time,'sleep') as sleep,self.assertRaises(type(error)):p.publish(plan(),api,stage_only=True)
                self.assertEqual(sum(c[0]=='POST' and c[1].endswith('/assets') for c in api.calls),1);sleep.assert_not_called()
                self.assertFalse(any(c[0]=='GET' and c[1].endswith('/releases/9') for c in api.calls))
    def test_stage_only_keeps_verified_draft_and_all_previous_assets(self):
        api=FakeGitHub();checks=[]
        result=p.publish(plan(),api,stage_only=True,activation_check=lambda _:checks.append(True))
        self.assertTrue(result['success']);self.assertTrue(result['draft']);self.assertFalse(result['published']);self.assertTrue(api.release['draft'])
        self.assertEqual(len(api.assets),1);self.assertEqual(len(api.old_assets),2);self.assertEqual(checks,[])
        self.assertFalse(any(c[0] in ('PATCH','DELETE') for c in api.calls))
    def test_stage_resume_activate_then_guarded_prune(self):
        api=FakeGitHub();data=plan()
        p.publish(data,api,stage_only=True);api.calls=[]
        p.publish(data,api,stage_only=True)
        self.assertFalse(any(c[0] in ('POST','PATCH','DELETE') for c in api.calls))
        api.calls=[];activated=p.publish(data,api)
        self.assertTrue(activated['published']);self.assertFalse(activated['draft']);self.assertFalse(api.release['draft'])
        self.assertFalse(any(c[0] in ('POST','DELETE') for c in api.calls));self.assertEqual(sum(c[0]=='PATCH' for c in api.calls),1)
        api.calls=[]
        def inactive(_):raise ValueError('actual new download activation is still pending')
        with self.assertRaises(ValueError):p.publish(data,api,prune=True,activation_check=inactive)
        self.assertFalse(any(c[0]=='DELETE' for c in api.calls));self.assertEqual(len(api.old_assets),2)
        result=p.publish(data,api,prune=True,activation_check=lambda _:None)
        self.assertEqual(result['removedOlderAssets'],['old.part001']);self.assertEqual(api.old_assets,[{'id':78,'name':'unmanaged.txt'}])
    def test_stage_only_and_prune_rejected_before_any_api_call(self):
        api=FakeGitHub()
        with self.assertRaises(ValueError):p.publish(plan(),api,stage_only=True,prune=True)
        self.assertFalse(api.calls)
    def test_stage_only_cannot_relabel_an_already_public_release(self):
        api=FakeGitHub();data=plan();p.publish(data,api);api.calls=[]
        with self.assertRaises(ValueError):p.publish(data,api,stage_only=True)
        self.assertFalse(api.release['draft']);self.assertFalse(any(c[0] in ('POST','PATCH','DELETE') for c in api.calls))
    def test_bad_digest_during_stage_only_keeps_draft_and_previous_assets(self):
        api=FakeGitHub();api.bad_digest=True
        with self.assertRaises(ValueError):p.publish(plan(),api,stage_only=True)
        self.assertTrue(api.release['draft']);self.assertEqual(len(api.old_assets),2);self.assertFalse(any(c[0] in ('PATCH','DELETE') for c in api.calls))
    def test_external_publication_during_upload_cannot_be_reported_as_inactive(self):
        class ChangedAPI(FakeGitHub):
            def request(self,method,path,*args,**kwargs):
                if '/releases/tags/' in path and self.release is not None:self.release['draft']=False
                return super().request(method,path,*args,**kwargs)
        api=ChangedAPI()
        with self.assertRaises(ValueError):p.publish(plan(),api,stage_only=True)
        self.assertFalse(any(c[0] in ('PATCH','DELETE') for c in api.calls));self.assertEqual(len(api.old_assets),2)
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
