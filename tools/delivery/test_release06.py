"""Boundary fixtures for new06 metadata; no external writes or downloads."""
import copy
import hashlib
import io
import json
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import uuid

import github_release as delivery
import release06 as release
import verify_release_plan as public
from test_github_release import FakeGitHub


def manifest(bodies):
    return dict(schema=1,status='ready',version='0.6.0',fileName=release.FILENAME,totalBytes=sum(map(len,bodies)),sha256=hashlib.sha256(b''.join(bodies)).hexdigest(),
                parts=[dict(index=index,path=release.PREFIX+release.FILENAME+f'.part{index:03d}',bytes=len(body),sha256=hashlib.sha256(body).hexdigest()) for index,body in enumerate(bodies,1)])


class Release06Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.output=release.PLATFORM/'output'/('release06-boundary-fixtures-'+uuid.uuid4().hex[:8]);cls.output.mkdir(parents=True)
        cls.setup=(release.PLATFORM/'public/downloads/noctis/releases/v0.7.0/NoctisLauncherSetup.exe').read_bytes()
        assert len(cls.setup)==release.LAUNCHER_BYTES and hashlib.sha256(cls.setup).hexdigest()==release.LAUNCHER_SHA

    def fixture(self):
        native=self.output/uuid.uuid4().hex;distribution=native/'Builds/Distribution/v0.6.0';parts=distribution/'parts';parts.mkdir(parents=True)
        bodies=[b'first full fragment',b'second full fragment',b'last exact fragment'];full=manifest(bodies)
        for part,body in zip(full['parts'],bodies):(parts/Path(part['path']).name).write_bytes(body)
        (distribution/'manifest.json').write_text(json.dumps(full),encoding='utf-8')
        (distribution/'game-files.json').write_text(json.dumps(dict(schema=1,files=[dict(path='ForestLetters.exe',bytes=3,sha256='a'*64)])),encoding='utf-8')
        launcher=native/'Builds/LauncherUpdate-20261020/fixed07/NoctisLauncherSetup.exe';launcher.parent.mkdir(parents=True);launcher.write_bytes(self.setup)
        out=native/'Saved/Reports/Release06/publish-plan.json'
        with patch.object(release,'NATIVE',native):plan=release.prepare(native,launcher,out)
        return native,distribution,plan,out

    def test_real07_installer_and_variable_part_count(self):
        native,_,plan,_=self.fixture();self.assertEqual(plan['fullPartCount'],3);self.assertEqual(len(plan['assets']),6)
        self.assertIs(release.validate_plan(plan,native),plan)

    def test_part_boundary_rejects_legacy_volume_and_path(self):
        original=manifest([b'data'])
        for key,value in [('volume','y'),('path',release.PREFIX+'../../secrets'),('bytes',True),('index',2),('sha256','G'*64)]:
            row=copy.deepcopy(original);row['parts'][0][key]=value
            with self.subTest(key=key),self.assertRaises(ValueError):release.parts_of(row)

    def test_ordered_whole_hash_mismatch_blocks_plan(self):
        native,distribution,_,_=self.fixture();value=json.loads((distribution/'manifest.json').read_text());value['sha256']='0'*64;(distribution/'manifest.json').write_text(json.dumps(value))
        with patch.object(release,'NATIVE',native),self.assertRaises(ValueError):release.prepare(native,native/'Builds/LauncherUpdate-20261020/fixed07/NoctisLauncherSetup.exe',native/'Saved/Reports/Release06/bad.json')

    def test_modified_fragment_is_rejected_before_network(self):
        native,_,plan,_=self.fixture();Path(plan['assets'][0]['source']['path']).write_bytes(b'corrupt')
        with self.assertRaises(ValueError):release.validate_plan(plan,native)

    def test_unchanged_fingerprint_rejects_metadata_tamper(self):
        native,_,plan,_=self.fixture();plan['gameBytes']+=1
        with self.assertRaises(ValueError):release.validate_plan(plan,native)

    def test_private_file_cannot_be_exported_as_fragment(self):
        native,distribution,plan,_=self.fixture();private=distribution/'private'/plan['assets'][0]['name'];private.parent.mkdir();private.write_bytes(b'first full fragment')
        plan['assets'][0]['source']['path']=str(private);plan['fingerprint']=delivery.canonical(plan)
        with self.assertRaises(ValueError):release.validate_plan(plan,native)

    def test_unknown_asset_and_inline_fragment_are_rejected(self):
        native,_,original,_=self.fixture()
        for kind in ('extra','inline'):
            plan=copy.deepcopy(original)
            if kind=='extra':plan['assets'].append(dict(name='secret.txt',bytes=1,sha256='a'*64,source=dict(kind='inline',text='x')))
            else:plan['assets'][0]['source']=dict(kind='inline',text='first full fragment')
            plan['fingerprint']=delivery.canonical(plan)
            with self.subTest(kind=kind),self.assertRaises(ValueError):release.validate_plan(plan,native)

    def test_existing_different_report_is_preserved(self):
        native,_,plan,path=self.fixture();old=path.read_bytes()
        with self.assertRaises(ValueError):release.pin_json(path,dict(different=True),native)
        self.assertEqual(path.read_bytes(),old)

    def test_public_verification_config_has_no_source_paths(self):
        _,_,plan,_=self.fixture();config=release.verification_config(plan);text=json.dumps(config)
        self.assertNotIn('source',text);self.assertNotIn(str(self.output),text);self.assertEqual(config['fullPartCount'],3)

    def test_old_assets_wait_for_actual_activation(self):
        _,_,plan,_=self.fixture();api=FakeGitHub()
        def inactive(_):raise ValueError('new website not yet active')
        with self.assertRaises(ValueError):delivery.publish(plan,api,prune=True,activation_check=inactive)
        self.assertEqual(api.release['tag_name'],'v0.6.0');self.assertFalse(any(call[0]=='DELETE' for call in api.calls));self.assertEqual(len(api.old_assets),2)

    def test_authenticated_wrapper_preserves_draft_only_until_later_activation(self):
        native,_,plan,_=self.fixture();api=FakeGitHub()
        receipt=native/'Saved/Reports/Release06/draft-only.json'
        validate=release.validate_plan
        with patch.object(release,'NATIVE',native),patch.object(release,'authenticated',return_value=api),patch.object(release,'validate_plan',side_effect=lambda value:validate(value,native)):
            result=release.publish(plan,receipt,stage_only=True)
        self.assertTrue(result['privateSourceRepositoriesVerified']);self.assertTrue(result['draft']);self.assertFalse(result['published'])
        self.assertTrue(api.release['draft']);self.assertEqual(len(api.old_assets),2)
        self.assertFalse(any(call[0] in ('PATCH','DELETE') for call in api.calls));self.assertEqual(json.loads(receipt.read_text())['stageOnly'],True)

    def test_wrapper_stage_and_prune_rejected_before_authentication_or_plan_reads(self):
        with patch.object(release,'authenticated') as authentication,patch.object(release,'validate_plan') as validation:
            with self.assertRaises(ValueError):release.publish({},'unused',prune=True,stage_only=True)
        authentication.assert_not_called();validation.assert_not_called()

    def test_account_privacy_failure_never_returns_write_client(self):
        class Opener:
            def open(self,request,timeout):
                if request.full_url.endswith('/user'):value={'login':'triper3'}
                else:value={'private':not request.full_url.endswith('/forest-letters')}
                return io.BytesIO(json.dumps(value).encode())
        fake=SimpleNamespace(returncode=0,stdout='username=triper3\npassword=fixture-not-a-token\n')
        with patch.object(release.subprocess,'run',return_value=fake),patch.object(release.urllib.request,'build_opener',return_value=Opener()),self.assertRaises(ValueError):release.authenticated()

    def test_generic_public_verifier_uses_actual_config_identity(self):
        bodies=[b'alpha',b'beta',b'gamma'];full=manifest(bodies)
        config=dict(repository=delivery.REPOSITORY,version='0.6.0',gameBytes=full['totalBytes'],gameSHA256=full['sha256'],fullPartCount=3,
                    assets=[dict(name=Path(part['path']).name,bytes=part['bytes'],sha256=part['sha256']) for part in full['parts']])
        rows={asset['name']:body for asset,body in zip(config['assets'],bodies)}
        result=public.run(config,fetch=lambda _,a:rows[a['name']],progress=False);self.assertTrue(result['success']);self.assertEqual(result['publicHTTPParts'],3)
        config['gameSHA256']='0'*64
        with self.assertRaises(AssertionError):public.run(config,fetch=lambda _,a:rows[a['name']],progress=False)

    def test_generic_public_verifier_rejects_gaps_and_corruption(self):
        body=b'alpha';full=manifest([body]);config=dict(repository=delivery.REPOSITORY,version='0.6.0',gameBytes=len(body),gameSHA256=full['sha256'],fullPartCount=1,assets=[dict(name=release.FILENAME+'.part001',bytes=len(body),sha256=full['parts'][0]['sha256'])])
        with self.assertRaises(AssertionError):public.run(config,fetch=lambda *_:b'other',progress=False)
        config['assets'][0]['name']=release.FILENAME+'.part002'
        with self.assertRaises(AssertionError):public.full_assets(config)


if __name__=='__main__':unittest.main()
