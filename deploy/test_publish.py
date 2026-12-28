import json
import os
from pathlib import Path
from subprocess import CalledProcessError
import tempfile
import unittest
from unittest.mock import patch
import publish as p


class Publisher(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(tmp.cleanup)
        self.repo = Path(tmp.name)
        self.git = lambda *args: p.git(self.repo, *args).decode().strip()
        self.git('init', '-q', '-b', 'gh-pages')
        (self.repo / 'CNAME').write_text('opengameshelf.org\n')
        self.git('add', 'CNAME')
        self.git('commit', '-qm', 'old')
        self.old = self.git('rev-parse', 'HEAD')
        self.git('switch', '-qc', 'main')
        (self.repo / 'public').mkdir()
        (self.repo / 'public/CNAME').write_text('opengameshelf.org\n')
        for name in ('LICENSE', 'NOTICE-CarJam.txt'):
            (self.repo / name).write_text(name)
        (self.repo / 'package-lock.json').write_text('{"lockfileVersion":3,"packages":{}}')
        self.build = '''node -e 'const fs=require("fs");fs.mkdirSync("dist");fs.writeFileSync("dist/.nojekyll","");
            fs.copyFileSync("public/CNAME","dist/CNAME");fs.writeFileSync("dist/index.html","hi")' '''
        self.source()

    def source(self, extra=''):
        scripts = {'postinstall': 'exit 1', 'test': 'test ! -e /home && test ! -e /run && '
                   'test ! -e /work/.git && test -z "$CANARY" && '
                   'node -e \'if(Object.keys(require("os").networkInterfaces()).some(n=>n!="lo"))process.exit(1)\'',
                   'build': self.build + extra}
        (self.repo / 'package.json').write_text(json.dumps({'scripts': scripts}))
        self.git('add', '.')
        self.git('commit', '-qm', 'source')

    def test_cname(self):
        self.source('; echo wrong >dist/CNAME')
        with self.assertRaisesRegex(ValueError, 'CNAME'):
            p.run(self.repo.as_uri(), None)

    def test_link(self):
        self.source("; node -e 'require(\"fs\").symlinkSync(\"../LICENSE\",\"dist/link\")'")
        with self.assertRaisesRegex(ValueError, 'unsafe'):
            p.run(self.repo.as_uri(), None)

    def test_publish(self):
        os.environ['CANARY'] = 'not-for-build'
        remote = self.repo.as_uri()
        self.assertEqual(p.run(remote, None), 'dry-run')
        self.assertEqual(self.git('rev-parse', 'gh-pages'), self.old)
        self.assertEqual(p.run(remote, '/bin/false'), 'published')
        self.assertEqual(self.git('rev-parse', 'gh-pages^'), self.old)
        for name in ('LICENSE', 'NOTICE-CarJam.txt'):
            self.assertEqual(self.git('show', 'gh-pages:' + name), name)
        self.assertEqual(p.run(remote, '/bin/false'), 'already published')

    def assert_push_rejects_pages_change(self, replacement):
        git = p.git

        def change_pages_before_push(root, *args):
            if 'push' in args:
                if replacement is None:
                    self.git('update-ref', '-d', p.PAGES)
                else:
                    # Expose the ancestor so a plain push could fast-forward it.
                    git(root, 'fetch', '-q', '--unshallow', self.repo.as_uri(), p.PAGES)
                    self.git('update-ref', p.PAGES, replacement)
            return git(root, *args)

        with patch.object(p, 'git', side_effect=change_pages_before_push):
            with self.assertRaises(CalledProcessError) as failure:
                p.run(self.repo.as_uri(), '/bin/false')
        self.assertIn('push', failure.exception.cmd)
        expected = '' if replacement is None else f'{replacement}\t{p.PAGES}'
        self.assertEqual(self.git('ls-remote', '--refs', '.', p.PAGES), expected)

    def test_publish_rejects_pages_deleted_after_refs_check(self):
        self.assert_push_rejects_pages_change(None)

    def test_publish_rejects_pages_rolled_back_after_refs_check(self):
        tree = self.git('rev-parse', self.old + '^{tree}')
        tip = self.git('commit-tree', tree, '-p', self.old, '-m', 'new pages tip')
        self.git('update-ref', p.PAGES, tip)
        self.assert_push_rejects_pages_change(self.old)
