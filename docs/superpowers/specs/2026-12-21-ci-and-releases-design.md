# CI and public releases

## Why

The repo is going public so other people can install Paper Plane on their own LG TVs. They need a versioned `.ipk` to download, plus a Homebrew Channel manifest so the app can be listed in webosbrew's repository. Every push should also be linted, tested and built, since today nothing runs unless it's run by hand.

## Goals

- Every push and pull request: lint, test, build and package.
- Pushing a `vX.Y.Z` tag publishes a GitHub Release with the `.ipk` and a Homebrew Channel manifest.
- The repo is MIT licensed.

## Non-goals

- Installing on the TV. `npm run deploy` stays as it is, for development.
- Making the repo public and submitting to webosbrew's apps-repo. Both happen after this ships.
- Replacing LG's `webOSTV.js`.

## Anti-goals

- A public build that sends telemetry. Release and CI builds always build with `COLLECTOR=` (empty).
- Versions invented by CI. The tag is the version.

## Approaches

1. **Chosen: release when a tag is pushed.** Rogger decides what is a release. Every push is still checked.
2. Release every push to `main`, numbered by run: too noisy, and the versions mean nothing.
3. release-please or semantic-release: these need conventional-commit messages, which the repo doesn't use.

## Design

- **Lint:** ESLint 9 with a flat `eslint.config.js`: `@eslint/js` recommended rules, plus `globals` (browser for `src/`, node for `build.mjs`, `scripts/` and `tests/`). Ignore `dist/`, `out/` and `static/vendor/`. Add an `npm run lint` script. Fix the existing findings without changing behaviour.
- **Packaging tool:** add `@webos-tools/cli` to `devDependencies`, so `npm run package` uses the repo's own `ares-package` on the Mac and in CI.
- **Version:** `build.mjs` reads `APP_VERSION`. When it is set, it must match `^\d+\.\d+\.\d+$` (otherwise the build fails), and it replaces `version` in `dist/appinfo.json`. When unset, the version from `static/appinfo.json` stays.
- **Manifest:** a new `scripts/gen-manifest.mjs`, with no new dependencies. It reads `dist/appinfo.json` and the `.ipk` in `out/`, and writes `out/com.rogger.paperplane.manifest.json` in the Homebrew Channel format:
  - `id`, `version`, `type` and `title` come from `appinfo.json`;
  - `appDescription` comes from `package.json`;
  - `iconUri` is a `data:` URI of `dist/icon.png`;
  - `sourceUrl` is the GitHub repo;
  - `rootRequired` is `false`;
  - `ipkUrl` is the absolute release download URL for that tag;
  - `ipkSize` and `ipkHash.sha256` come from the `.ipk` itself.

  The manifest's file name never changes, so `releases/latest/download/com.rogger.paperplane.manifest.json` always points to the newest release. A unit test checks the hash, size, URL and version against a small fake `.ipk`.
- **Workflow:** one file, `.github/workflows/ci.yml`. It runs on a push to any branch, on pull requests and on `v*.*.*` tags. One job, on Node 26 with npm cache:
  - steps on every run: `npm ci` → `npm run lint` → `npm test` → `COLLECTOR= npm run package`, with `APP_VERSION` set from the tag on tag runs;
  - on branch and PR runs, the `.ipk` is uploaded as a workflow artifact that is kept for 7 days;
  - on tag runs, it also generates the manifest and runs `gh release create <tag> --generate-notes` with the `.ipk` and the manifest attached, using `permissions: contents: write`.
- **License:** an MIT `LICENSE` file (Copyright (c) 2026 Rogger Fabri) and `"license": "MIT"` in `package.json`. The README notes that `static/vendor/webOSTV.js` is LG's library and isn't covered by MIT.
- **README:**
  - an **Install** section for users: download the `.ipk` from Releases, then install it with webOS Dev Manager or `ares-install` on a Dev Mode TV;
  - a **Release** section for the maintainer: `git tag vX.Y.Z && git push origin vX.Y.Z`.

## Left to the builder

- The exact ESLint fixes.
- The workflow step names and the action versions (use the current major versions).
