# Static Pages publisher (NixOS, systemd user)

Protect main: the timer trusts every commit on main as approved for publication. It polls every ten minutes; it does not execute PRs. Public source and gh-pages must both have the expected domain. The separately installed controller fetches registry tarballs, then runs npm ci, tests and build inside an offline bubblewrap namespace without host home or Git credentials. Only the final Git push uses the external helper. A failed build leaves Pages untouched. Check the journal after a failed readback before retrying.

From this checkout, with Node 22+, Git, curl, Python 3 and Nix available:

```sh
nix shell nixpkgs#bubblewrap -c python3 -B -m unittest discover -s deploy
nix shell nixpkgs#bubblewrap -c python3 -I deploy/publish.py --dry-run
systemd-analyze --user verify deploy/opengameshelf.{service,timer}
```

After review, install `publish.py` into `~/.local/lib/opengameshelf/` outside any checkout. Place a trusted executable `git-credential-pages` alongside it, limited to HTTPS github.com/asherwesterveld/opengameshelf.git. Git runs with a clean environment and HOME=/nonexistent: use absolute paths to your secret manager, never a plaintext token. Ensure `nix shell --offline nixpkgs#bubblewrap` works with the service environment. Install the service and timer under `~/.config/systemd/user/`, reload the user manager and enable `opengameshelf.timer` only when ready to publish. Confirm with `journalctl --user -u opengameshelf.service` and compare the gh-pages subject to main. Stop with `systemctl --user disable --now opengameshelf.timer`. Updates to the controller or units require separate review and reinstallation.
