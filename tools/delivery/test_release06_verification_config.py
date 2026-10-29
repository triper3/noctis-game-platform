"""No-network boundary fixtures for the public06 workflow configurator."""
import base64
import copy
import hashlib
import json
from pathlib import Path
import unittest
from unittest.mock import patch
from urllib.parse import urlparse

import configure_release06_verification as configure
import github_release as delivery


def plan():
    bodies = [b'first', b'middle', b'end']
    rows = [dict(name=f'ForestLetters-Windows-v0.6.0.zip.part{i:03d}', bytes=len(b),
        sha256=hashlib.sha256(b).hexdigest(), source=dict(kind='file', path='E:/private/' + str(i)))
        for i, b in enumerate(bodies, 1)]
    for name in ['NoctisLauncherSetup-v0.7.0.exe', 'delivery-manifest.json', 'SHA256SUMS.txt']:
        rows.append(dict(name=name, bytes=2, sha256='a' * 64, source=dict(kind='inline', text='ok')))
    result = dict(repository=delivery.REPOSITORY, version='0.6.0', assets=rows,
        gameSHA256=hashlib.sha256(b''.join(bodies)).hexdigest(), gameBytes=sum(map(len, bodies)), fullPartCount=3)
    result['fingerprint'] = delivery.canonical(result)
    return result


class Remote:
    def __init__(self, selected):
        self.plan = selected
        self.files = {'.github/verify_public_release.py': b'old05 generic verifier'}
        self.head = '1' * 40
        self.calls = []
        self.runs = []
        self.private = False
        self.draft = False
        self.bad_digest = False
        self.bad_body = False

    def request(self, method, path, payload=None):
        self.calls.append((method, path, payload))
        assert path.startswith(configure.PREFIX)
        suffix = path[len(configure.PREFIX):]
        if method == 'GET' and suffix == '':
            return dict(full_name=delivery.REPOSITORY, private=self.private)
        if method == 'GET' and suffix == '/releases/tags/v0.6.0':
            body = delivery.MARKER + '\n' + json.dumps(dict(fingerprint=self.plan['fingerprint'],
                names=[a['name'] for a in self.plan['assets']]), separators=(',', ':'))
            return dict(id=44, tag_name='v0.6.0', draft=self.draft, prerelease=False,
                body='wrong' if self.bad_body else body)
        if method == 'GET' and suffix == '/branches/main':
            return dict(commit=dict(sha=self.head))
        if suffix.startswith('/contents/'):
            target = urlparse(suffix).path[len('/contents/'):]
            if method == 'GET':
                raw = self.files.get(target)
                if raw is None:
                    return None
                return dict(type='file', encoding='base64', sha=hashlib.sha1(raw).hexdigest(),
                    content=base64.b64encode(raw).decode())
            assert method == 'PUT' and target in {configure.SCRIPT_PATH, configure.CONFIG_PATH, configure.WORKFLOW_PATH}
            assert payload['branch'] == 'main'
            raw = base64.b64decode(payload['content'])
            if target in self.files:
                assert payload['sha'] == hashlib.sha1(self.files[target]).hexdigest()
            else:
                assert 'sha' not in payload
            self.files[target] = raw
            self.head = hashlib.sha1(self.head.encode() + raw).hexdigest()
            return dict(commit=dict(sha=self.head))
        if method == 'POST' and suffix == '/actions/workflows/verify-release06.yml/dispatches':
            assert payload == {'ref': 'main'}
            self.runs.append(dict(id=123, run_number=4, head_sha=self.head, event='workflow_dispatch',
                status='queued', conclusion=None, html_url='https://github.com/' + delivery.REPOSITORY + '/actions/runs/123'))
            return None
        if method == 'GET' and suffix.startswith('/actions/workflows/verify-release06.yml/runs?'):
            return dict(workflow_runs=self.runs)
        if method == 'GET' and suffix.startswith('/actions/runs/'):
            return next(r for r in self.runs if r['id'] == int(suffix.rsplit('/', 1)[1]))
        raise AssertionError((method, suffix))

    def pages(self, path):
        assert path == configure.PREFIX + '/releases/44/assets'
        result = [dict(name=a['name'], size=a['bytes'], digest='sha256:' + a['sha256'], state='uploaded')
            for a in self.plan['assets']]
        if self.bad_digest:
            result[0]['digest'] = 'sha256:' + '0' * 64
        return result


class VerificationConfigurationTests(unittest.TestCase):
    def test_only_public_metadata_exported(self):
        files = configure.public_files(plan())
        self.assertEqual(set(files), {configure.SCRIPT_PATH, configure.CONFIG_PATH, configure.WORKFLOW_PATH})
        self.assertNotIn(b'E:/private', files[configure.CONFIG_PATH])
        data = json.loads(files[configure.CONFIG_PATH])
        self.assertTrue(all(set(a) == {'name', 'bytes', 'sha256'} for a in data['assets']))
        self.assertEqual(data['fullPartCount'], 3)

    def test_variable_full_part_identity_is_preserved(self):
        p = plan();config = configure.public_config(p)
        self.assertEqual(config['gameSHA256'], p['gameSHA256'])
        self.assertEqual(config['gameBytes'], 14)

    def test_unknown_public_asset_rejected(self):
        p = plan();p['assets'].append(dict(name='private-game-source.zip', bytes=3,
            sha256='a' * 64, source=dict(kind='inline', text='bad')))
        p['fingerprint'] = delivery.canonical(p)
        with self.assertRaises(ValueError):configure.public_files(p)

    def test_changed_plan_fingerprint_rejected(self):
        p = plan();p['assets'][0]['sha256'] = '0' * 64
        with self.assertRaises(ValueError):configure.public_files(p)

    def test_other_repository_rejected(self):
        p = plan();p['repository'] = 'triper3/forest-letters';p['fingerprint'] = delivery.canonical(p)
        with self.assertRaises(ValueError):configure.public_files(p)

    def test_stable_standard_readonly_workflow(self):
        self.assertIn('runs-on: ubuntu-24.04', configure.WORKFLOW)
        self.assertIn('contents: read', configure.WORKFLOW)
        for forbidden in ['contents: write', 'upload-artifact', 'actions/cache', 'self-hosted', 'GH_TOKEN']:
            self.assertNotIn(forbidden, configure.WORKFLOW)

    def test_idempotent_configuration_preserves_old_source(self):
        p = plan();remote = Remote(p)
        first = configure.configure(remote, p)
        self.assertEqual(len(first['changes']), 3)
        self.assertEqual(remote.files['.github/verify_public_release.py'], b'old05 generic verifier')
        second = configure.configure(remote, p)
        self.assertEqual(second['changes'], [])
        self.assertEqual(first['mainHead'], second['mainHead'])
        self.assertFalse(any(method in ('DELETE', 'PATCH') for method, _, _ in remote.calls))

    def test_private_download_repo_rejected_before_put(self):
        p = plan();remote = Remote(p);remote.private = True
        with self.assertRaises(ValueError):configure.configure(remote, p)
        self.assertFalse(any(m == 'PUT' for m, _, _ in remote.calls))

    def test_draft_rejected_before_put(self):
        p = plan();remote = Remote(p);remote.draft = True
        with self.assertRaises(ValueError):configure.configure(remote, p)
        self.assertFalse(any(m == 'PUT' for m, _, _ in remote.calls))

    def test_changed_remote_asset_rejected_before_put(self):
        p = plan();remote = Remote(p);remote.bad_digest = True
        with self.assertRaises(ValueError):configure.configure(remote, p)
        self.assertFalse(any(m == 'PUT' for m, _, _ in remote.calls))

    def test_wrong_release_body_rejected_before_put(self):
        p = plan();remote = Remote(p);remote.bad_body = True
        with self.assertRaises(ValueError):configure.configure(remote, p)

    def test_fixed_file_boundary(self):
        with self.assertRaises(ValueError):configure.get_file(Remote(plan()), '.github/private-source.py')

    def test_dispatch_status_does_not_redispatch(self):
        p = plan();remote = Remote(p);proof = configure.configure(remote, p)
        proof['runsBeforeDispatch'] = []
        remote.request('POST', configure.PREFIX + '/actions/workflows/verify-release06.yml/dispatches', {'ref':'main'})
        proof = configure.update_status(remote, proof)
        self.assertEqual(proof['run']['id'], 123)
        remote.runs[0].update(status='completed', conclusion='success')
        proof = configure.update_status(remote, proof)
        self.assertEqual(proof['run']['conclusion'], 'success')
        self.assertEqual(sum(m == 'POST' for m, _, _ in remote.calls), 1)

    def test_multiple_new_runs_require_selection(self):
        p = plan();remote = Remote(p);proof = configure.configure(remote, p)
        remote.request('POST', configure.PREFIX + '/actions/workflows/verify-release06.yml/dispatches', {'ref':'main'})
        other = copy.deepcopy(remote.runs[0]);other['id'] = 124;remote.runs.append(other)
        with self.assertRaises(ValueError):configure.update_status(remote, proof)

    def test_wrong_run_head_rejected(self):
        p = plan();remote = Remote(p);proof = configure.configure(remote, p)
        remote.request('POST', configure.PREFIX + '/actions/workflows/verify-release06.yml/dispatches', {'ref':'main'})
        proof = configure.update_status(remote, proof)
        remote.runs[0]['head_sha'] = '0' * 40
        with self.assertRaises(ValueError):configure.update_status(remote, proof)


if __name__ == '__main__':
    unittest.main()
