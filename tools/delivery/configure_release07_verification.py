"""Configure and dispatch public07 HTTP verification in the binary-only repo.

Default configuration is a local read-only description. --apply changes only
three fixed generic/public files. --dispatch is explicit and is never retried
automatically after an uncertain outcome. No Actions artifacts or cache uploads.
"""
import argparse
import ast
import base64
import datetime as dt
import hashlib
import json
from pathlib import Path
import re

import github_release as delivery
import release07
import verify_release_plan as verifier

REPOSITORY = delivery.REPOSITORY
PREFIX = '/repos/' + REPOSITORY
SCRIPT_PATH = '.github/verify_release_plan.py'
CONFIG_PATH = '.github/release-verification-v0.7.0.json'
WORKFLOW_PATH = '.github/workflows/verify-release07.yml'
WORKFLOW_NAME = 'Verify current07 public release'
REPORT = release07.NATIVE / 'Saved/Reports/Release07'

WORKFLOW = '''name: Verify current07 public release
on: workflow_dispatch
permissions:
  contents: read
concurrency:
  group: current07-public-http-verification
  cancel-in-progress: false
jobs:
  verify:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v5
        with:
          persist-credentials: false
      - name: Read every public fragment and verify the whole ZIP SHA
        run: python3 .github/verify_release_plan.py --config .github/release-verification-v0.7.0.json
'''


def require(condition, message):
    if not condition:
        raise ValueError(message)


def public_config(plan):
    config = release07.verification_config(plan)
    require(config['version'] == '0.7.0', 'Only approved07 verification is supported')
    verifier.full_assets(config)
    names = []
    for row in config['assets']:
        name = row['name']
        require(isinstance(name, str) and re.fullmatch(
            r'(?:ForestLetters-Windows-v0\.7\.0\.zip\.part\d{3}|'
            r'ForestLetters-Delta-v0\.6\.0-to-v0\.7\.0\.zip\.part\d{3}|'
            r'NoctisLauncherSetup-v0\.7\.0\.exe|delivery-manifest\.json|SHA256SUMS\.txt)', name),
            'Unexpected public asset name')
        require(type(row['bytes']) is int and 0 < row['bytes'] < 2 * 1024**3,
            'Invalid public asset byte count')
        require(isinstance(row['sha256'], str) and re.fullmatch('[a-f0-9]{64}', row['sha256']),
            'Invalid public asset digest')
        require(set(row) == {'name', 'bytes', 'sha256'}, 'Private fields cannot enter public metadata')
        names.append(name)
    require(len(names) <= 1000 and len(set(names)) == len(names), 'Repeated public asset metadata')
    require(set(config) == {'repository', 'version', 'gameSHA256', 'gameBytes', 'fullPartCount', 'assets'},
        'Unexpected public config fields')
    return config


def generic_verifier():
    raw = Path(__file__).with_name('verify_release_plan.py').read_bytes()
    text = raw.decode('utf-8-sig')
    ast.parse(text)
    require(all(marker in text for marker in (
        "REPOSITORY='triper3/forest-letters-downloads'", 'def public_fragment(',
        'def full_assets(', 'def run(', 'whole.hexdigest()')),
        'The selected export is not the bounded public HTTP verifier')
    require(not re.search(r'(?:(?<![A-Za-z0-9])[A-Za-z]:[\\/]|BEGIN (?:RSA )?PRIVATE KEY|'
        r'UPDATE_SIGNING_PRIVATE_KEY|credential|Authorization)', text),
        'The public verifier contains local paths or authentication logic')
    return raw


def public_files(plan):
    config = public_config(plan)
    return {
        SCRIPT_PATH: generic_verifier(),
        CONFIG_PATH: (json.dumps(config, ensure_ascii=False, indent=2) + '\n').encode(),
        WORKFLOW_PATH: WORKFLOW.encode(),
    }


def get_file(remote, path, ref='main'):
    require(path in {SCRIPT_PATH, CONFIG_PATH, WORKFLOW_PATH}, 'Remote file boundary rejected')
    require(ref == 'main' or re.fullmatch('[0-9a-f]{40}', ref), 'Unexpected source ref')
    item = remote.request('GET', PREFIX + '/contents/' + path + '?ref=' + ref)
    if item is None:
        return None, None
    require(item.get('type') == 'file' and item.get('encoding') == 'base64' and
        re.fullmatch('[0-9a-f]{40}', item.get('sha', '')), 'Remote content is not a bounded file')
    return item['sha'], base64.b64decode(item['content'], validate=False)


def verify_published_release(remote, plan):
    repo = remote.request('GET', PREFIX)
    require(repo and repo.get('full_name') == REPOSITORY and repo.get('private') is False,
        'Only the existing public binary repository may be changed')
    selected = remote.request('GET', PREFIX + '/releases/tags/v0.7.0')
    require(selected and selected.get('tag_name') == 'v0.7.0' and not selected.get('draft') and
        not selected.get('prerelease'), 'Publish the complete stable07 release before public verification')
    expected_body = delivery.MARKER + '\n' + json.dumps(dict(
        fingerprint=plan['fingerprint'], names=[a['name'] for a in plan['assets']]), separators=(',', ':'))
    require(selected.get('body') == expected_body, 'Published release provenance differs')
    rows = remote.pages(PREFIX + '/releases/' + str(selected['id']) + '/assets')
    by_name = {a['name']: a for a in rows}
    require(len(by_name) == len(rows) and set(by_name) == {a['name'] for a in plan['assets']},
        'Published asset set differs')
    for asset in plan['assets']:
        current = by_name[asset['name']]
        require(current.get('state') == 'uploaded' and current.get('size') == asset['bytes'] and
            current.get('digest') == 'sha256:' + asset['sha256'], 'Published asset digest differs')
    return selected['id']


def configure(remote, plan):
    files = public_files(plan)
    release_id = verify_published_release(remote, plan)
    changes = []
    for path, raw in files.items():
        previous_sha, previous = get_file(remote, path)
        if previous == raw:
            continue
        payload = dict(message='Configure public07 binary HTTP verification', branch='main',
            content=base64.b64encode(raw).decode())
        if previous_sha:
            payload['sha'] = previous_sha
        response = remote.request('PUT', PREFIX + '/contents/' + path, payload)
        head = response.get('commit', {}).get('sha', '') if response else ''
        require(re.fullmatch('[0-9a-f]{40}', head), 'Source file update not confirmed')
        changes.append(dict(path=path, commit=head))
    branch = remote.request('GET', PREFIX + '/branches/main')
    head = branch.get('commit', {}).get('sha', '') if branch else ''
    require(re.fullmatch('[0-9a-f]{40}', head), 'Main branch identity unavailable')
    for path, raw in files.items():
        _, actual = get_file(remote, path, head)
        require(actual == raw, 'Public source readback differs')
    return dict(configured=True, repository=REPOSITORY, version='0.7.0', releaseId=release_id,
        mainHead=head, files=[dict(path=p, bytes=len(b), sha256=hashlib.sha256(b).hexdigest())
            for p, b in files.items()], changes=changes, privateProductSourcePublished=False,
        standardPublicRunner=True, paidRunnerOrArtifacts=False, dispatched=False)


def run_rows(remote):
    response = remote.request('GET', PREFIX + '/actions/workflows/verify-release07.yml/runs'
        '?event=workflow_dispatch&per_page=20')
    require(response and isinstance(response.get('workflow_runs'), list), 'Workflow run list unavailable')
    return response['workflow_runs']


def update_status(remote, proof):
    require(proof.get('repository') == REPOSITORY and proof.get('version') == '0.7.0' and
        re.fullmatch('[0-9a-f]{40}', proof.get('mainHead', '')), 'Verification receipt identity differs')
    if proof.get('run'):
        run_id = proof['run']['id']
        require(type(run_id) is int and run_id > 0, 'Invalid workflow run ID')
        row = remote.request('GET', PREFIX + '/actions/runs/' + str(run_id))
    else:
        baseline = set(proof.get('runsBeforeDispatch', []))
        candidates = [r for r in run_rows(remote) if r.get('id') not in baseline and
            r.get('head_sha') == proof['mainHead'] and r.get('event') == 'workflow_dispatch']
        require(len(candidates) <= 1, 'Multiple new verification runs require explicit selection')
        row = candidates[0] if candidates else None
    if row:
        require(row.get('head_sha') == proof['mainHead'] and row.get('event') == 'workflow_dispatch',
            'Workflow result is for another source state')
        proof['run'] = dict(id=row['id'], number=row['run_number'], head=row['head_sha'],
            status=row['status'], conclusion=row.get('conclusion'), url=row['html_url'])
        if proof.get('dispatchAttempted'):
            proof.update(dispatched=True, dispatchOutcome='observed-run')
    proof['statusCheckedAt'] = dt.datetime.now().astimezone().isoformat()
    return proof


def write_receipt(path, proof):
    path = release07.report_path(path, release07.NATIVE)
    require(path.is_relative_to(REPORT), 'Receipt must remain in Release07 reports')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(proof, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='mode', required=True)
    setup = sub.add_parser('configure')
    setup.add_argument('--plan', required=True)
    setup.add_argument('--receipt', required=True)
    setup.add_argument('--apply', action='store_true')
    setup.add_argument('--dispatch', action='store_true')
    status = sub.add_parser('status')
    status.add_argument('--receipt', required=True)
    args = parser.parse_args()
    receipt = release07.report_path(args.receipt, release07.NATIVE)
    require(receipt.is_relative_to(REPORT), 'Receipt must remain in Release07 reports')
    if args.mode == 'status':
        require(receipt.is_file(), 'Existing dispatch receipt required')
        proof = delivery.read(receipt)
        require(proof.get('dispatchAttempted') is True, 'This receipt has no dispatch attempt')
        proof = update_status(release07.authenticated(), proof)
        write_receipt(receipt, proof)
        print(json.dumps(proof))
        return
    require(not receipt.exists(), 'Existing dispatch/configuration receipt protected; inspect status instead')
    plan, _ = release07.read_json(args.plan, REPORT, 2 * 1024 * 1024)
    files = public_files(plan)
    if not args.apply:
        require(not args.dispatch, '--dispatch also requires --apply')
        print(json.dumps(dict(prepared=True, remoteChanged=False, files=[
            dict(path=p, bytes=len(b), sha256=hashlib.sha256(b).hexdigest()) for p, b in files.items()])))
        return
    remote = release07.authenticated()
    proof = configure(remote, plan)
    proof['configuredAt'] = dt.datetime.now().astimezone().isoformat()
    if args.dispatch:
        proof['runsBeforeDispatch'] = [r['id'] for r in run_rows(remote)]
        proof['dispatchAttempted'] = True
        proof['dispatchOutcome'] = 'pending'
        write_receipt(receipt, proof)  # Prevent an automatic duplicate after lost response.
        try:
            remote.request('POST', PREFIX + '/actions/workflows/verify-release07.yml/dispatches', {'ref': 'main'})
        except Exception:
            proof['dispatchOutcome'] = 'unknown'
            write_receipt(receipt, proof)
            raise RuntimeError('Dispatch outcome unknown; inspect this receipt with status, never automatically resend') from None
        proof.update(dispatched=True, dispatchOutcome='accepted')
        write_receipt(receipt, proof)
        proof = update_status(remote, proof)  # One snapshot only; parent controls later waits.
    write_receipt(receipt, proof)
    print(json.dumps(proof))


if __name__ == '__main__':
    main()
