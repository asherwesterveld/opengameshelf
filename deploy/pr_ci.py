"""Installed controller only. No imports or commands from the fetched tree."""
import argparse
import http.client
import json
import os
from pathlib import Path
import re
import subprocess as sp
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))  # python -I; reviewed sibling only
import publish

REPO = 'asherwesterveld/opengameshelf'
PULLS = '/pulls?state=open&sort=updated&direction=desc&per_page=50'
CONTEXT = 'shelf/offline'
TREE_LIMIT = 2**20


def head(pr):
    n, h = pr['number'], pr['head']
    if (pr['state'] == 'open' and type(n) is int and 0 < n < 10**10
            and (h['repo'] or {}).get('full_name') == REPO
            and isinstance(h['sha'], str) and re.fullmatch('[0-9a-f]{40}', h['sha'])):
        return n, h['sha']


def check(remote, n, sha, lock):
    with tempfile.TemporaryDirectory(dir=os.environ['TMPDIR']) as tmp:
        root = Path(tmp)
        work = root / 'work'

        def git(*args):
            return publish.git(root, *args)

        git('init', '--bare', '-q')
        git('-c', 'fetch.unpackLimit=1', '-c', 'fetch.fsckObjects=true', 'fetch', '-q',
            '--no-tags', '--depth=1', remote, f'refs/pull/{n}/head:refs/source')
        if git('rev-parse', 'refs/source').strip() != sha.encode():
            raise ValueError('head moved')
        with sp.Popen(['git', 'ls-tree', '-rlz', sha], cwd=root, env=publish.ENV,
                      stdin=sp.DEVNULL, stdout=sp.PIPE) as child:
            tree = child.stdout.read(TREE_LIMIT + 1)
            if len(tree) > TREE_LIMIT or tree.count(b'\0') > 4096:
                child.kill()
                raise ValueError('large tree')
            if child.wait():
                raise ValueError('invalid tree')
        total = 0
        for row in tree.rstrip(b'\0').split(b'\0'):
            info, path = row.split(b'\t', 1)
            mode, kind, _, size = info.split()
            if (mode not in (b'100644', b'100755') or kind != b'blob' or len(path) > 512
                    or path.count(b'/') > 20 or int(size) > 16 << 20):
                raise ValueError('unsafe source')
            total += int(size)
        if total > 64 << 20 or git('show', sha + ':package-lock.json') != lock:
            raise ValueError('large source or unreviewed lock')
        work.mkdir()
        git('read-tree', sha)
        git('--work-tree=' + str(work), 'checkout-index', '-a')
        (work / 'package-lock.json').write_bytes(lock)
        publish.build(work, disposable=True)


class StatusDenied(Exception):
    pass


def api(path, payload=None, token=None):
    headers = {'User-Agent': 'shelf-ci', 'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    conn = http.client.HTTPSConnection('api.github.com', timeout=20)
    try:
        conn.request('POST' if payload else 'GET', '/repos/' + REPO + path,
                     json.dumps(payload) if payload else None, headers)
        response = conn.getresponse()
        data = response.read(8 * 1024**2 + 1)
        if (payload and path.startswith('/statuses/') and response.status == 403
                and response.getheader('X-RateLimit-Remaining') != '0'
                and not response.getheader('Retry-After') and b'rate limit' not in data.lower()):
            raise StatusDenied
        if len(data) > 8 * 1024**2 or response.status != (201 if payload else 200):
            raise RuntimeError('GitHub HTTP', response.status)
        return json.loads(data)
    finally:
        conn.close()


def credential(helper):
    if not helper.is_absolute() or helper.name != 'git-credential-pages':
        raise ValueError('expected absolute git-credential-pages')
    result = sp.check_output([helper, 'get'], env=publish.ENV, stderr=sp.DEVNULL,
                             input=f'protocol=https\nhost=github.com\npath={REPO}.git\n\n',
                             text=True, timeout=20)
    for line in result.splitlines():
        if re.fullmatch(r'password=[!-~]+', line):
            return line[9:]
    raise RuntimeError('missing credential')


def status(helper, sha, state):
    data = dict(context=CONTEXT, state=state, description='Offline npm test + build')
    token = credential(helper)
    try:
        posted = api('/statuses/' + sha, data, token)
    except StatusDenied:
        return False
    rows = api(f'/commits/{sha}/statuses', token=token)
    if not any(row['id'] == posted['id'] and data.items() <= row.items() for row in rows):
        raise RuntimeError('status readback failed')
    return True


def comment(helper, n, sha, state):
    if head(api(f'/pulls/{n}')) != (n, sha):
        raise RuntimeError('PR moved')
    body = f'{CONTEXT} — `{sha}`: **{state}** (offline npm test + build)'
    token = credential(helper)
    ident = api(f'/issues/{n}/comments', dict(body=body), token)['id']
    row = api(f'/issues/comments/{ident}', token=token)
    if (row['id'] != ident or row['body'] != body or
            row['issue_url'] != f'https://api.github.com/repos/{REPO}/issues/{n}'):
        raise RuntimeError('comment readback failed')


def poll(remote, lock, helper=None, state=None):
    for pr in api(PULLS)[:50]:
        if not (target := head(pr)):
            continue
        n, sha = target
        if helper:
            receipt = state / f'{n}-{sha}'
            if receipt.exists():
                continue
            receipt.touch(exist_ok=False)  # uncertain writes require manual reconciliation
        print('PR', n, sha, flush=True)
        pending = helper and status(helper, sha, 'pending')
        try:
            check(remote, n, sha, lock)
            result = 'success'
        except (ValueError, OSError, sp.SubprocessError) as exc:
            print('check failed:', type(exc).__name__)
            result = 'failure'
        if helper:
            if not pending or not status(helper, sha, result):
                comment(helper, n, sha, result)
            receipt.write_text(result + '\n')
        return result
    return 'idle'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(allow_abbrev=False)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--dry-run', action='store_true')
    mode.add_argument('--report-with-helper', type=Path)
    helper = parser.parse_args().report_with_helper
    state = Path(os.environ['STATE_DIRECTORY']) if helper else None
    result = poll(publish.REMOTE, (HERE / 'package-lock.json').read_bytes(), helper, state)
    print(result)
    sys.exit(result == 'failure')
