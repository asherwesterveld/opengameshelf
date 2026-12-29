# Static Pages publisher (NixOS, systemd user)

Protect main: the timer trusts every commit on main as approved for publication. It polls every ten minutes; it does not execute PRs. Public source and gh-pages must both have the expected domain. The separately installed controller fetches registry tarballs, then runs npm ci, tests and build inside an offline bubblewrap namespace without host home or Git credentials. Only the final Git push uses the external helper. A failed build leaves Pages untouched. Check the journal after a failed readback before retrying.

From this checkout, with Node 22+, Git, curl, Python 3 and Nix available:

```sh
nix shell nixpkgs#bubblewrap -c python3 -B -m unittest discover -s deploy
nix shell nixpkgs#bubblewrap -c python3 -I deploy/publish.py --dry-run
systemd-analyze --user verify deploy/opengameshelf.{service,timer}
```

After review, install `publish.py` into `~/.local/lib/opengameshelf/` outside any checkout. Place a trusted executable `git-credential-pages` alongside it, limited to HTTPS github.com/asherwesterveld/opengameshelf.git. Git runs with a clean environment and HOME=/nonexistent: use absolute paths to your secret manager, never a plaintext token. Ensure `nix shell --offline nixpkgs#bubblewrap` works with the service environment. Install the service and timer under `~/.config/systemd/user/`, reload the user manager and enable `opengameshelf.timer` only when ready to publish. Confirm with `journalctl --user -u opengameshelf.service` and compare the gh-pages subject to main. Stop with `systemctl --user disable --now opengameshelf.timer`. Updates to the controller or units require separate review and reinstallation.

## Independent PR checks (not Actions)

Only open **same-repository** heads qualify. Forks and deleted head repos are skipped, regardless of labels. Each tick examines the 50 most recently updated open PRs and runs at most one unchecked `(number, SHA)`; older PRs outside this window need manual attention. No merge simulation, publishing, artifacts or automatic controller updates. The PR controls its npm scripts, so green is not code review.

The isolated interpreter imports the installed publisher, not the PR. Anonymous Git fetches only `refs/pull/N/head` from the fixed repository and checks the full SHA before checkout. Regular files only (4096 entries, 16 MiB each, 64 MiB total); the lock must byte-match the **separately reviewed installed copy**. Review lock updates and pinned tarballs before replacing that copy; never auto-install from a PR. Only the controller downloads these packages. The sandbox gets read-only inputs, temporary writable storage, no host home/network/helper and no retained output. The user service adds CPU, memory, task, file and time limits; require working user cgroups, unprivileged bubblewrap and enough runtime tmpfs space. Run only on a patched, isolated host; namespaces share the kernel.

From a trusted checkout after review, with the publisher prerequisites above:

```sh
ci="$HOME/.local/lib/opengameshelf-ci"
units="$HOME/.config/systemd/user"
install -d -m 700 "$ci"
install -m 600 deploy/{pr_ci,publish}.py package-lock.json "$ci/"
# Anonymous; no receipts, no helper. Manual runs lack service cgroup limits.
TMPDIR="$XDG_RUNTIME_DIR" nix shell --offline nixpkgs#bubblewrap -c python3 -IB "$ci/pr_ci.py" --dry-run
systemd-analyze --user verify deploy/opengameshelf-ci.{service,timer}
install -D -m 644 -t "$units" deploy/opengameshelf-ci.{service,timer}
systemctl --user daemon-reload
# Only after authorizing GitHub writes:
systemctl --user enable --now opengameshelf-ci.timer
journalctl --user -u opengameshelf-ci.service
```

The absolute external `~/.local/lib/opengameshelf/git-credential-pages` must support `get` for the same HTTPS repository under the clean service environment. No token in arguments, files or build environment. Grant commit statuses read/write for `shelf/offline` pending and final states. On status-write 403 (excluding detected throttling), the controller rechecks the head and posts one SHA-specific final comment instead (requires PR or issue comment write access; **not** a required check). It reads back each write by ID. Do not require this check for skipped forks or comment-only operation.

Stop with `systemctl --user disable --now opengameshelf-ci.timer` and wait for any active service to finish. Inspect the journal and GitHub before retrying: `~/.local/state/opengameshelf-ci/NUMBER-SHA` (or XDG state equivalent) records verified results; an empty file blocks replay after interruption or uncertain writes. Reconcile any pending status or comment first, remove only the exact receipt to retry, then re-enable the timer. Keep one writer. Reinstall reviewed files for updates; leave the Pages installation untouched.
