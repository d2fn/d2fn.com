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
