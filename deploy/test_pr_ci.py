import json
import os
import shutil
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import publish


class CI(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=os.environ['TMPDIR'])
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.git = lambda *args: publish.git(self.root, *args).decode().strip()
        self.git('init', '-q')
        self.lock = b'{"lockfileVersion":3,"packages":{}}'
        (self.root / 'package-lock.json').write_bytes(self.lock)
        scripts = dict(postinstall='exit 1', test='test ! -e /home && test ! -e /work/.git && '
                       'test -z "$CANARY" && node -e \'if(Object.keys(require("os").networkInterfaces()).some(n=>n!="lo"))process.exit(1)\'',
                       build='echo built > artifact')
        (self.root / 'package.json').write_text(json.dumps({'scripts': scripts}))

    def test_disposable(self):
        work = self.root / 'work'
        work.mkdir()
        for f in self.root.glob('package*.json'):
            f.rename(work / f.name)
        with patch.dict(os.environ, CANARY='secret'):
            publish.build(work, disposable=True)
        self.assertFalse((work / 'artifact').exists())

    def source(self):
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture')
        self.git('update-ref', 'refs/pull/7/head', 'HEAD')
        return self.git('rev-parse', 'HEAD')

    def test_local_dry_run(self):
        import pr_ci as ci
        sha = self.source()
        pr = dict(number=7, state='open', head=dict(sha=sha, repo=dict(full_name=ci.REPO)))
        with patch.object(ci, 'api', return_value=[pr]) as api:
            self.assertEqual(ci.poll(self.root.as_uri(), self.lock), 'success')
            api.assert_called_once_with(ci.PULLS)
        self.assertEqual(self.git('rev-parse', 'HEAD'), sha)

    def test_reject_source(self):
        import pr_ci as ci
        sha = self.source()
        with patch.object(publish, 'build') as build:
            for expected, lock in [('a'*40, self.lock), (sha, b'wrong')]:
                with self.assertRaises(ValueError):
                    ci.check(self.root.as_uri(), 7, expected, lock)
            (self.root / 'link').symlink_to('package.json')
            with self.assertRaises(ValueError):
                ci.check(self.root.as_uri(), 7, self.source(), self.lock)
            build.assert_not_called()

    def test_policy(self):
        import pr_ci as ci
        for n, repo, sha in [(True, ci.REPO, 'a'*40), (1, 'fork', 'a'*40),
                             (1, ci.REPO, 'HEAD'), (1, None, 'a'*40)]:
            pr = dict(number=n, state='open', head=dict(sha=sha, repo=dict(full_name=repo)))
            self.assertIsNone(ci.head(pr))

    def report(self, denied=False, corrupt=False):
        import pr_ci as ci
        sha = self.source()
        pr = dict(number=7, state='open', head=dict(sha=sha, repo=dict(full_name=ci.REPO)))
        writes = []

        def api(path, payload=None, token=None):
            if path == ci.PULLS:
                return [pr]
            if path == '/pulls/7':
                return pr
            if payload:
                self.assertEqual(token, 'fixture')
                if denied and 'state' in payload:
                    raise ci.StatusDenied()
                writes.append(payload)
                return dict(id=23)
            if path == '/issues/comments/23':
                return dict(id=23, issue_url='https://api.github.com/repos/'+ci.REPO+'/issues/7',
                            body='wrong' if corrupt else writes[-1]['body'])
            self.assertEqual(path, '/commits/'+sha+'/statuses')
            return [dict(writes[-1], id=23, state='wrong' if corrupt else writes[-1]['state'])]

        with (patch.object(ci, 'api', api), patch.object(ci, 'credential', return_value='fixture'),
              patch.object(publish, 'build', side_effect=ValueError() if denied else None) as build):
            args = (self.root.as_uri(), self.lock, Path('/fake/git-credential-pages'), self.root)
            self.assertEqual(ci.poll(*args), 'failure' if denied else 'success')
            self.assertEqual(ci.poll(*args), 'idle')
            build.assert_called_once()
        if denied:
            self.assertEqual(len(writes), 1)
            self.assertIn(sha, writes[0]['body'])
            self.assertIn('failure', writes[0]['body'])
        else:
            self.assertEqual([w['state'] for w in writes], ['pending', 'success'])

    def test_status(self):
        self.report()

    def test_comment(self):
        self.report(denied=True)

    def test_bad_readback(self):
        with self.assertRaises(RuntimeError):
            self.report(corrupt=True)

    def test_bad_comment(self):
        with self.assertRaises(RuntimeError):
            self.report(denied=True, corrupt=True)

    def test_helper(self):
        import pr_ci as ci
        with self.assertRaises(ValueError):
            ci.credential(Path('git-credential-pages'))
        helper = self.root / 'git-credential-pages'
        helper.write_text('#!' + shutil.which('sh') + '\n' + r'''set -eu
read protocol; read host; read repo
[ "$1" = get ] && [ "$protocol" = protocol=https ] && [ "$host" = host=github.com ] &&
[ "$repo" = path=asherwesterveld/opengameshelf.git ] && [ -z "${CANARY-}" ] || exit 1
printf 'password=fixture\n'
''')
        helper.chmod(0o700)
        with patch.dict(os.environ, CANARY='secret'):
            self.assertEqual(ci.credential(helper), 'fixture')

    def test_forbidden(self):
        import pr_ci as ci
        with patch.object(ci.http.client, 'HTTPSConnection') as https:
            response = https.return_value.getresponse.return_value
            response.status = 403
            response.getheader.return_value = None
            response.read.return_value = b'{}'
            with self.assertRaises(ci.StatusDenied):
                ci.api('/statuses/' + 'a'*40, dict(state='pending'), 'fixture')
            response.read.return_value = b'rate limit'
            with self.assertRaises(RuntimeError):
                ci.api('/statuses/' + 'a'*40, dict(state='pending'), 'fixture')

    def test_large_tree(self):
        import pr_ci as ci
        sha = self.source()
        with patch.object(ci, 'TREE_LIMIT', 32), self.assertRaisesRegex(ValueError, 'large tree'):
            ci.check(self.root.as_uri(), 7, sha, self.lock)
