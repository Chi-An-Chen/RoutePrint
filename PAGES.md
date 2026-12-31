# Publishing the static demo

[Walking poster](https://chi-an-chen.github.io/Routeprint-public/?lang=en) · [Timeline](https://chi-an-chen.github.io/Routeprint-public/timeline/?lang=en) · [Self-hosting guide](SELF_HOST.md)

The public site uses GitHub Pages with `gh-pages` and its root directory as the publishing source. The branch holds only the reviewed output of `npm run build:pages`. Updating `main` alone leaves the live demo unchanged.

## Build and preview

Use Node.js 24 or later. From the source checkout, run the following commands.

```sh
npm ci
npm run build:pages
npm run smoke:pages
python3 -m http.server 4180 --bind 127.0.0.1 --directory dist-pages
```

Preview the [poster](http://127.0.0.1:4180/) and [Timeline](http://127.0.0.1:4180/timeline/) over HTTP. For standalone files, use the [offline build](README.md#build-the-offline-apps). The two builds use separate output directories.

- The root page has six Taipei locations, with routes from the bundled data. It omits the self-hosted city API. Google Maps only opens when a visitor follows a directions link.
- Timeline loads its own fixed map assets with its entry script. The poster never downloads them. No file picker triggers a request. The content security policy blocks network connections from the app after loading, including requests to `/api/`.
- `?lang=en` and `?lang=zh-TW` choose a language. The mode links pass only the language and light or dark theme. Use `#prints` at the end of the Timeline URL for monthly prints. A caption or a personal Timeline stays in its own tab when switching to the other app.
- The build check allows only the two HTML pages, their hashed scripts and stylesheets, and `.nojekyll`. There is no host database, credential, tracking script, third-party tile request or imported Timeline in that output.
- The browser test serves the site at a project subpath, exercises layouts in both languages, verifies downloads and imports a synthetic trip with networking disabled. It uses Chrome by default. Use `ENGINE=webkit npm run smoke:pages` with the Playwright WebKit browser installed.

## Publish an update

The following example assumes an existing `origin/gh-pages` and a fresh worktree path. Run it from the source checkout after testing the release and committing your source changes. A separate worktree keeps the generated assets out of `main`. Check your Git author and email before publishing.

```sh
git fetch origin gh-pages
git worktree add --detach ../routeprint-release origin/gh-pages
git -C ../routeprint-release rm -r -- assets timeline/assets
cp -R dist-pages/. ../routeprint-release/
git -C ../routeprint-release add -- .nojekyll index.html assets timeline
git -C ../routeprint-release diff --cached --stat
git -C ../routeprint-release ls-files
```

After checking that only the seven expected files are tracked, commit and push from the release worktree.

```sh
git -C ../routeprint-release commit -m "Publish static demo from $(git rev-parse --short HEAD)"
git -C ../routeprint-release push origin HEAD:gh-pages
git worktree remove ../routeprint-release
```

Wait for the Pages build to finish. Check the deployed site with `PAGES_URL=https://chi-an-chen.github.io/Routeprint-public/ npm run smoke:pages`. For a fork, use your own project URL with a trailing slash and configure [GitHub Pages publishing from a branch](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). Keep API keys and personal exports outside both branches.
