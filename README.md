# d2fn.com

From the project directory, run

```sh
nix develop
npm ci
serve
```

The shell provides Node.js 24, npm, rsync and two shortcuts, `serve` and
`deploy`. Run `npm ci` on the first checkout and when `package-lock.json`
changes. On later visits, just run `nix develop` and `serve`.

- `serve` runs `npm run dev` and accepts Vite options such as `--port 3000`.
- `npm run build` creates a clean static site in `dist/`.
- `npm run preview` serves the most recent build.

Run `dashboard` inside `nix develop` to start an SSH tunnel to `d@d2fn.com`
and open http://127.0.0.1:17890/ in your default browser. Leave the command
running while you use the dashboard. Press Ctrl-C to close the tunnel.

Edit the homepage in `index.html`. Each app has its own `index.html`.

| Dev server path | JavaScript entry |
| --- | --- |
| `/apps/fossilrecord/` | `apps/fossilrecord/app.js` |
| `/apps/astrocal/` | `apps/astrocal/app.js` |
| `/apps/halflife/` | `apps/halflife/app.js` |
| `/apps/kobayashi/` | `apps/kobayashi/app.js` |
| `/apps/rocks/` | `apps/rocks/main.js` |
| `/apps/sortingmachine/` | `apps/sortingmachine/app.js` |

Vite discovers every `apps/*/index.html` at build time. Use a module
script like `<script type="module" src="./main.js"></script>` and install
dependencies in the site root. The homepage and apps build together.

Vite copies `static/` to the web root unchanged. Keep app source under
`apps/` so Vite can bundle its dependencies. The old `/public/kobayashi/`
address redirects to `/apps/kobayashi/`.
The old Jekyll posts and layouts remain archived outside the build.

## Publish via Syncthing

Run `deploy` (or `npm run deploy`) on the Mac to rebuild and copy changed files into
`~/share/d2fn.com/`. Syncthing handles delivery to the homelab. GitHub
Actions only checks the build.

The copy overwrites matching paths, including apps. Make app changes in
this repo first. Files only present in the destination are preserved,
so remove retired files separately. To review changes without publishing,
run `npm run build && rsync -rcni dist/ ~/share/d2fn.com/`.

The web server needs directory indexes enabled and no SPA fallback.
Keep hidden directories such as `.git/` inaccessible from the web.

## Publish to Linode

Inside a fresh `nix develop` shell, run `publish-linode` to build, upload,
verify, seal and activate the current commit in one command. Start with a
clean working tree. No Git push is required.

To review before going live, run `deploy-linode` and wait for “Sealed for
review”. Then run `activate-linode <release-id>` with the printed ID.
Activation uses the existing release without rebuilding. To roll back,
activate a previous known-good release ID.

Inside `nix develop`, use `deploy-linode --prepare` to build and inventory
`dist/` locally. This mode permits uncommitted changes and makes no SSH
connection. Its ID is for preview only.

After reviewing and committing changes, run `deploy-linode` to stage a fresh
build. It requires a clean working tree, the existing SSH identity and a
verified host key for `d2fn-deploy@172.234.192.40` on port 22. Release IDs use
UTC time and the first 12 characters of the commit. The script calls
`d2fn-release begin` and stages `dist/` in a new incoming directory.
Rsync compares checksums against `/srv/d2fn.com/current` and hard-links
unchanged files on the Linode. Only new or changed files need data transfer.
Treat releases as immutable because they share files. The script reports
transfer statistics, verifies checksums with a dry run and calls `d2fn-release seal`
only on success. `deploy-linode` stops there. If staging fails, inspect
the incoming directory with the server operator before retrying with a new ID.

Reports and per-file manifests stay in `output/linode/<id>/` outside
the web root. To check the corresponding local build, run
`(cd dist && shasum -a 256 -c ../output/linode/<id>/SHA256SUMS)` with
the actual directory name. A report alone does not indicate successful
staging. Look for the final “Sealed for review” message.

The existing `deploy` command still publishes via Syncthing.
