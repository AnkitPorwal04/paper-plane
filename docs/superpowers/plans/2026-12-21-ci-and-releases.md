# CI and Public Releases Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lint, test and package on every push. Publish a GitHub Release with the `.ipk` and a Homebrew Channel manifest when a `vX.Y.Z` tag is pushed. MIT license.

**Architecture:** One GitHub Actions workflow runs the npm scripts. `build.mjs` stamps the version from `APP_VERSION`. A new dependency-free `scripts/gen-manifest.mjs` writes the Homebrew Channel manifest from the built `.ipk`. ESLint 9 uses a flat config.

**Tech Stack:** Node 26, ESM, `node:test`, esbuild, ESLint 9 (`@eslint/js`, `globals`), `@webos-tools/cli` (`ares-package`), GitHub Actions, `gh`.

**Spec:** `docs/superpowers/specs/2026-12-21-ci-and-releases-design.md`

## Global Constraints

- Every CI and release build runs with `COLLECTOR=` set to empty, which turns telemetry off.
- The version comes only from the tag: tag `vX.Y.Z` gives `APP_VERSION=X.Y.Z`, and the version must match `^\d+\.\d+\.\d+$`.
- App id `com.rogger.paperplane`. The `.ipk` name is `com.rogger.paperplane_<version>_all.ipk`. The manifest name is `com.rogger.paperplane.manifest.json`, the same for every release.
- Repo URL: `https://github.com/RoggerFabri/paper-plane`.
- No new runtime dependencies. New devDependencies are limited to `eslint`, `@eslint/js`, `globals` and `@webos-tools/cli`.
- Tests use `node:test` and `node:assert/strict`, in `tests/*.test.js`, the same style as the existing tests.
- Don't change game behaviour. ESLint fixes are limited to unused variables and imports, and other changes that keep behaviour the same.
- Commit subjects follow the repo's style: imperative sentence case with no prefix (e.g. "Add ESLint and fix its findings").

## Review Focus

1. Manifest `ipkHash.sha256` and `ipkSize` must describe the exact `.ipk` that gets uploaded. If they don't, Homebrew Channel refuses to install. Task 3's test checks them against a real file.
2. A tag like `v1.2` or `v1.2.3-beta` must fail the release rather than publish a wrong version. Task 2's test checks this.
3. Building without `APP_VERSION` must leave the local workflow unchanged (`npm run serve`, `npm run deploy`). Task 2's test checks this.
4. The release must never contain telemetry. The workflow sets `COLLECTOR=` on the package step (checked in Task 4's review).
5. `ipkUrl` must point at that tag's download, not at `latest`, so an old manifest still matches its own hash. Task 3's test checks this.

---

### Task 1: MIT license and ESLint

**Files:**
- Create: `LICENSE`, `eslint.config.js`
- Modify: `package.json` (add `"license": "MIT"`, the `lint` script and devDependencies), plus any source file ESLint flags

**Interfaces:**
- Produces: `npm run lint`, which exits 0 on a clean tree

- [ ] **Step 1:** Write `LICENSE` with the standard MIT text: `Copyright (c) 2026 Rogger Fabri`.
- [ ] **Step 2:** `npm install -D eslint@9 @eslint/js globals`
- [ ] **Step 3:** Write `eslint.config.js` (flat config):
  - `@eslint/js` `recommended`;
  - ignore `dist/`, `out/`, `results/`, `static/vendor/` and `node_modules/`;
  - `src/**` gets `globals.browser` plus `__COLLECTOR__: 'readonly'` (esbuild defines it in `build.mjs`);
  - `build.mjs`, `eslint.config.js`, `scripts/**` and `tests/**` get `globals.node`;
  - `sourceType: 'module'`, `ecmaVersion: 'latest'`.
- [ ] **Step 4:** Add `"lint": "eslint ."` and `"license": "MIT"` to `package.json`.
- [ ] **Step 5:** Run `npm run lint`. Fix every finding without changing behaviour. If a finding can only be fixed by changing behaviour, stop and report it as DONE_WITH_CONCERNS instead of disabling the rule.
- [ ] **Step 6:** Run `npm run lint && npm test`. Expected: lint exits 0, and every test passes.
- [ ] **Step 7:** Commit: "Add MIT license and ESLint, fix lint findings"

### Task 2: Version stamping and local `ares-package`

**Files:**
- Create: `scripts/app-version.mjs`, `tests/app-version.test.js`
- Modify: `build.mjs`, `package.json` (devDependency `@webos-tools/cli`)

**Interfaces:**
- Produces: `export function appVersion(value: string | undefined): string | null` in `scripts/app-version.mjs`. It returns `null` when `value` is `undefined` or `''`. It returns `value` when `value` matches `^\d+\.\d+\.\d+$`. Otherwise it throws an `Error` whose message contains the value and `X.Y.Z`.
- Produces: `APP_VERSION=X.Y.Z npm run build` writes `version: "X.Y.Z"` into `dist/appinfo.json`.

- [ ] **Step 1: Write the failing tests** in `tests/app-version.test.js`:
  - `appVersion(undefined) === null` and `appVersion('') === null`;
  - `appVersion('0.2.0') === '0.2.0'` and `appVersion('10.20.30') === '10.20.30'`;
  - `assert.throws(() => appVersion(x), /X\.Y\.Z/)` for each x in `['v0.2.0', '1.2', '1.2.3-beta', '1.2.3.4', ' 1.2.3']`.
- [ ] **Step 2:** Run `node --test tests/app-version.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement `appVersion` in `scripts/app-version.mjs`.
- [ ] **Step 4:** Run `node --test tests/app-version.test.js`. Expected: PASS.
- [ ] **Step 5:** In `build.mjs`, after `fs.cpSync('static', 'dist', …)`, read `appVersion(process.env.APP_VERSION)`. When it is not null, rewrite `dist/appinfo.json` with `version` replaced. Keep `JSON.stringify(…, null, 2)` formatting plus a trailing newline. Never modify `static/appinfo.json`. Add the version to the final log line: `built dist/ v<version> (telemetry …)`, using the stamped version or the one from `static/appinfo.json`.
- [ ] **Step 6:** `npm install -D @webos-tools/cli`. The `package` script already calls `ares-package`, and npm puts the local bin on PATH.
- [ ] **Step 7:** Verify:
  - `APP_VERSION=0.2.0 COLLECTOR= npm run package && ls out/`. Expected: `com.rogger.paperplane_0.2.0_all.ipk`, and `dist/appinfo.json` has `"version": "0.2.0"`.
  - `APP_VERSION=1.2 npm run build`. Expected: non-zero exit, and the message mentions `X.Y.Z`.
  - `COLLECTOR= npm run build`. Expected: `v0.1.0`.
  - Run `npm run lint && npm test`. Expected: green.
- [ ] **Step 8:** Commit: "Stamp the app version from APP_VERSION and package with the local webOS CLI"

### Task 3: Homebrew Channel manifest generator

**Files:**
- Create: `scripts/gen-manifest.mjs`, `tests/gen-manifest.test.js`

**Interfaces:**
- Consumes: `dist/appinfo.json` and `dist/icon.png` (from `npm run build`), the `.ipk` in `out/`, and `description` in `package.json`.
- Produces: `export function manifest({ appinfo, ipkName, ipkBytes, iconBytes, description, repoUrl, tag })`. It returns this object, with keys in this order: `{ id, version, type, title, appDescription, iconUri, sourceUrl, rootRequired, ipkUrl, ipkSize, ipkHash: { sha256 } }`.
  - `iconUri` = `data:image/png;base64,<iconBytes base64>`;
  - `sourceUrl` = `repoUrl`;
  - `rootRequired` = `false`;
  - `ipkUrl` = `` `${repoUrl}/releases/download/${tag}/${ipkName}` ``;
  - `ipkSize` = `ipkBytes.length`;
  - `sha256` = lowercase hex SHA-256 of `ipkBytes`.
- Produces: CLI `node scripts/gen-manifest.mjs <tag>`. It finds the single `out/*.ipk` and fails if there are zero or several. It fails if the version in `<tag>` minus its leading `v` differs from `appinfo.version`. It writes `out/com.rogger.paperplane.manifest.json` (2-space JSON plus a newline) and prints its path. Run the CLI only when the module is the entry point (`import.meta.url` compared with `process.argv[1]` via `pathToFileURL`), so tests can import it.

- [ ] **Step 1: Write the failing tests** in `tests/gen-manifest.test.js`. Use `ipkBytes = Buffer.from('fake ipk')`, `iconBytes = Buffer.from([1,2,3])`, `tag = 'v0.2.0'` and `appinfo = { id: 'com.rogger.paperplane', version: '0.2.0', type: 'web', title: 'Paper Plane' }`. Assert:
  - `sha256` equals `crypto.createHash('sha256').update(ipkBytes).digest('hex')`;
  - `ipkSize === 8`;
  - `ipkUrl === 'https://github.com/RoggerFabri/paper-plane/releases/download/v0.2.0/com.rogger.paperplane_0.2.0_all.ipk'`;
  - `iconUri === 'data:image/png;base64,AQID'`;
  - `rootRequired === false`;
  - `id`, `version`, `type` and `title` are copied from `appinfo`;
  - `Object.keys(result)` equals the order above.
  Add a second test that runs the CLI in a temp directory, with `execFileSync(process.execPath, [script, 'v9.9.9'], { cwd: tmp })` and a `dist/appinfo.json` at version `0.2.0`. It must throw.
- [ ] **Step 2:** Run `node --test tests/gen-manifest.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement `scripts/gen-manifest.mjs`, using only `node:fs`, `node:path`, `node:crypto` and `node:url`. The CLI resolves paths against `process.cwd()`.
- [ ] **Step 4:** Run `node --test tests/gen-manifest.test.js`. Expected: PASS.
- [ ] **Step 5:** End-to-end: `APP_VERSION=0.2.0 COLLECTOR= npm run package && node scripts/gen-manifest.mjs v0.2.0`. Then check the manifest's `ipkHash.sha256` against `shasum -a 256 out/*.ipk`, and `ipkSize` against `stat -f %z out/*.ipk`. Both must match.
- [ ] **Step 6:** Run `npm run lint && npm test`. Expected: green.
- [ ] **Step 7:** Commit: "Generate the Homebrew Channel manifest for releases"

### Task 4: CI workflow and README

**Files:**
- Create: `.github/workflows/ci.yml`
- Modify: `README.md`

**Interfaces:**
- Consumes: `npm run lint`, `npm test`, `npm run package` (Tasks 1–2), and `node scripts/gen-manifest.mjs <tag>` (Task 3).

- [ ] **Step 1:** Write `.github/workflows/ci.yml`:
  - `name: CI`;
  - `on: push` (`branches: ['**']`, `tags: ['v*.*.*']`) and `pull_request`;
  - `concurrency: ci-${{ github.ref }}` with `cancel-in-progress: true` on non-tag refs only;
  - `permissions: contents: read` at the top, and `permissions: contents: write` on the job, because `gh release create` needs it.
  - One job, `build`, on `ubuntu-latest`, running these steps in order:
    1. `actions/checkout` (current major);
    2. `actions/setup-node` (current major) with `node-version: 26` and `cache: npm`;
    3. `npm ci`;
    4. `npm run lint`;
    5. `npm test`;
    6. a package step with `env: COLLECTOR: ''` and this shell: `if [ "$GITHUB_REF_TYPE" = tag ]; then export APP_VERSION="${GITHUB_REF_NAME#v}"; fi; npm run package`.
    7. when not a tag: `actions/upload-artifact` (current major) with name `paper-plane-ipk`, path `out/*.ipk` and `retention-days: 7`;
    8. when a tag: `node scripts/gen-manifest.mjs "$GITHUB_REF_NAME"`, then `gh release create "$GITHUB_REF_NAME" out/*.ipk out/com.rogger.paperplane.manifest.json --title "$GITHUB_REF_NAME" --generate-notes`, with `GH_TOKEN: ${{ github.token }}`.
- [ ] **Step 2:** Validate the YAML locally: `npx --yes @action-validator/cli .github/workflows/ci.yml`, or, if that's unavailable, `node -e` parsing with the `yaml` package via `npx --yes -p yaml`. Expected: no errors. Note in the report which one you used.
- [ ] **Step 3:** README changes:
  - add an **Install** section after the features. It covers downloading `com.rogger.paperplane_<version>_all.ipk` from GitHub Releases, then installing it on a TV in Developer Mode with webOS Dev Manager, or with `ares-install --device <tv> <ipk>`. Mention that the release also carries a Homebrew Channel manifest;
  - add a **Release** section after "Deploy to the TV": `git tag vX.Y.Z && git push origin vX.Y.Z`. CI lints, tests and builds with telemetry off, then publishes the `.ipk` and the manifest. Its `manifestUrl` is `https://github.com/RoggerFabri/paper-plane/releases/latest/download/com.rogger.paperplane.manifest.json`;
  - add a **License** section at the end: MIT (see `LICENSE`), except `static/vendor/webOSTV.js`, which is LG Electronics' webOSTV.js library and is distributed under LG's terms;
  - in "Develop", add `npm run lint` next to `npm test`.
  Keep one line per paragraph or bullet; don't hard-wrap.
- [ ] **Step 4:** Run `npm run lint && npm test`. Expected: green.
- [ ] **Step 5:** Commit: "Add CI that lints, tests and packages, and publishes releases on version tags"
