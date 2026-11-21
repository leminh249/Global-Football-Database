# Release Packaging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the existing Vite app as a Windows EXE, an Android APK, and an nginx Docker image, with one `v1.0.0` tag producing a GitHub Release and a GHCR image.

**Architecture:** Add thin native shells around the existing `dist` output: Tauri 2 for Windows, Capacitor 8 for Android. Serve the same `dist` through a multi-stage nginx container. One tag-driven GitHub Actions workflow builds all three, publishes the image to GHCR, and attaches the installers to a GitHub Release.

**Tech Stack:** Tauri 2, Capacitor 8, Docker/nginx, GitHub Actions, npm 11, Node 24.

**Spec:** `docs/superpowers/specs/2026-11-21-release-packaging-design.md`

## Global Constraints

- Do not change product behaviour, routes, storage, or simulation code.
- `npm run build` remains `tsc -b && vite build`; every native build consumes its `dist/` output.
- Version is exactly `1.0.0` in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.
- Release tag is exactly `v1.0.0`.
- Windows artifacts: `GlobalFootballDatabase-1.0.0-windows-x64-setup.exe` and `...-portable.exe`.
- Android artifact: `GlobalFootballDatabase-1.0.0-android-debug.apk`.
- Docker image: `ghcr.io/leminh249/global-football-database` with `latest` and `v1.0.0` tags; host port `8080`.
- No code signing, no Play Store signing, no iOS, no VPS deployment.
- Repository is private; releases and the GHCR package stay private.

## Review Focus

- The portable EXE must open the app with no console window and survive a route reload (Tauri must serve `index.html` for `/clubs/:id`).
- The APK must install by sideloading, load its bundled assets with no network, and keep IndexedDB data across restarts.
- Docker must serve a deep link (`/clubs/eng-arsenal`) with HTTP 200 and `index.html`, while hashed JS/CSS get long-lived caching.
- Re-running the release job must not fail because the release or assets already exist.
- Local `docker compose up --build` must work without GHCR credentials; pulling the published image requires a token with `read:packages`.

---

### Task 1: Windows desktop shell with Tauri 2

**Files:**
- Modify: `package.json`, `package-lock.json`
- Create: `src-tauri/Cargo.toml`, `src-tauri/build.rs`, `src-tauri/src/main.rs`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, `src-tauri/.gitignore`, `src-tauri/icons/*`
- Test: local build artifacts

**Interfaces:**
- Produces: `npm run desktop:dev` and `npm run desktop:build`.
- Produces: `src-tauri/target/release/global-football-database.exe` and `src-tauri/target/release/bundle/nsis/*-setup.exe`.

- [ ] **Step 1: Set version and scripts**

Set `"version": "1.0.0"` and add:
```json
"desktop:dev": "tauri dev",
"desktop:build": "tauri build"
```
Run `npm install -D @tauri-apps/cli@^2`.

- [ ] **Step 2: Create the Tauri scaffold**

`src-tauri/Cargo.toml` package `global-football-database`, version `1.0.0`, edition 2021, dependency `tauri = { version = "2", features = [] }`, build-dependency `tauri-build = { version = "2", features = [] }`.

`src-tauri/build.rs` calls `tauri_build::build()`.

`src-tauri/src/main.rs`:
```rust
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

`src-tauri/tauri.conf.json`: product name `Global Football Database`, version `1.0.0`, identifier `com.leminh249.globalfootballdatabase`, `frontendDist: "../dist"`, `beforeDevCommand: "npm run dev"`, `beforeBuildCommand: "npm run build"`, `devUrl: "http://localhost:5173"`, one 1440×900 window (min 1024×700), `bundle.targets: ["nsis"]`, `bundle.category: "Game"`, `security.csp: null`.

`src-tauri/capabilities/default.json`: identifier `default`, windows `["main"]`, permissions `["core:default"]`.

`src-tauri/.gitignore`: `/target/` and `/gen/schemas`.

- [ ] **Step 3: Generate icons**

Run `npx tauri icon public/assets/brand/logo-crest-rounded.png` and confirm `src-tauri/icons/icon.ico` exists.

- [ ] **Step 4: Build and verify**

Run `npm run desktop:build`.
Expected: exit 0; `src-tauri/target/release/global-football-database.exe` exists; an `.exe` exists under `src-tauri/target/release/bundle/nsis/`.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json src-tauri
git commit -m "chore(release): add Tauri desktop shell and 1.0.0 version"
```

---

### Task 2: Android shell with Capacitor 8

**Files:**
- Modify: `package.json`, `package-lock.json`, `.gitignore`
- Create: `capacitor.config.ts`, `assets/icon.png`
- Generated (ignored): `android/`
- Test: `android/app/build/outputs/apk/debug/app-debug.apk`

**Interfaces:**
- Produces: `npx cap add android`, `npx cap sync android`, `npx capacitor-assets generate --android`.
- Produces: installable debug APK at `android/app/build/outputs/apk/debug/app-debug.apk`.

- [ ] **Step 1: Install Capacitor**

Run:
```bash
npm install @capacitor/core@^8
npm install -D @capacitor/cli@^8 @capacitor/android@^8 @capacitor/assets@^4
```

- [ ] **Step 2: Configure the app**

Create `capacitor.config.ts` with `appId: 'com.leminh249.globalfootballdatabase'`, `appName: 'Global Football Database'`, `webDir: 'dist'`.

Copy `public/assets/brand/logo-crest-rounded.png` to `assets/icon.png`.

Append `/android/` to `.gitignore` with a comment that it is generated by `npx cap add android`.

- [ ] **Step 3: Generate and build locally**

Run:
```bash
npm run build
npx cap add android
npx capacitor-assets generate --android
npx cap sync android
cd android
./gradlew assembleDebug        # Windows PowerShell: .\gradlew.bat assembleDebug
```

Expected: `app-debug.apk` exists. Verify it contains the web bundle:
```bash
jar tf app/build/outputs/apk/debug/app-debug.apk | Select-String 'assets/public/index.html'
```
Expected: one matching line.

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json capacitor.config.ts assets .gitignore
git commit -m "feat(android): add Capacitor packaging"
```

---

### Task 3: Docker image and compose

**Files:**
- Create: `Dockerfile`, `nginx.conf`, `docker-compose.yml`, `.dockerignore`
- Test: local container over HTTP

**Interfaces:**
- Produces: image `ghcr.io/leminh249/global-football-database:latest` on port 80.
- Produces: `docker compose up --build -d` on host port 8080.

- [ ] **Step 1: Create the multi-stage image**

Build stage `node:24-bookworm-slim`: copy `package.json` + `package-lock.json`, `npm ci`, copy the rest, `npm run build`.

Runtime stage `nginx:alpine`: copy `nginx.conf` to `/etc/nginx/conf.d/default.conf`, copy `dist` to `/usr/share/nginx/html`, expose 80, add a `wget` healthcheck.

- [ ] **Step 2: Configure nginx**

SPA fallback `try_files $uri $uri/ /index.html`; gzip; security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, CSP allowing self, inline styles, workers, data/blob images); `expires 1y` for JS/CSS/fonts; `expires 7d` for images; `expires -1` for `index.html`.

- [ ] **Step 3: Add compose and ignore file**

Compose service `web` with `image: ghcr.io/leminh249/global-football-database:latest`, `build: .`, `ports: ["8080:80"]`, `restart: unless-stopped`, healthcheck.

`.dockerignore`: `node_modules`, `dist`, `.git`, `.github`, `.superpowers`, `src-tauri`, `android`, `docs`, `assets`, logs.

- [ ] **Step 4: Build and verify**

Run `docker compose up --build -d`, wait for healthy, then:
```bash
curl -fsS -o NUL -w "%{http_code}" http://localhost:8080/
curl -fsS -o NUL -w "%{http_code}" http://localhost:8080/clubs/eng-arsenal
```
Expected: `200` for both. Confirm the deep-link response contains `<div id="root">`. Check `Cache-Control` on a hashed JS asset. Run `docker compose down`.

- [ ] **Step 5: Commit**

```bash
git add Dockerfile nginx.conf docker-compose.yml .dockerignore
git commit -m "feat(docker): add nginx image and compose"
```

---

### Task 4: Tag-driven GitHub Actions release

**Files:**
- Create: `.github/workflows/release.yml`
- Modify: `README.md`
- Test: workflow run on `v1.0.0`

**Interfaces:**
- Consumes: `desktop:build`, Capacitor commands, Dockerfile, version `1.0.0`.
- Produces: GitHub Release `v1.0.0` with the three named assets and GHCR tags `latest`, `v1.0.0`.

- [ ] **Step 1: Write the workflow**

Trigger: `push` tags `v*`. Permissions: `contents: write`, `packages: write`.

Jobs:
1. `verify` (ubuntu): checkout, Node 24 with npm cache, `npm ci`, `npm run build`, `npm test`.
2. `windows` (windows-latest, needs verify): checkout, Node 24, `dtolnay/rust-toolchain@stable`, `Swatinem/rust-cache` with `src-tauri -> target`, `npm ci`, `npm run desktop:build`; rename the portable and NSIS EXEs using the tag without `v`; upload artifact `windows`.
3. `android` (ubuntu, needs verify): checkout, Node 24, JDK 21 temurin, `android-actions/setup-android`, `npm ci`, `npm run build`, `npx cap add android`, `npx capacitor-assets generate --android`, `npx cap sync android`, patch `versionCode` to `github.run_number` and `versionName` to the tag without `v` in `android/app/build.gradle`, run `./gradlew assembleDebug --no-daemon`, rename APK; upload artifact `android`.
4. `docker` (ubuntu, needs verify): checkout, buildx, GHCR login with `GITHUB_TOKEN`, metadata tags `latest` and `v1.0.0`, build/push with GHA cache.
5. `release` (ubuntu, needs windows + android + docker): download all artifacts merged, then `gh release view "$GITHUB_REF_NAME" || gh release create "$GITHUB_REF_NAME" --generate-notes --title "Global Football Database $GITHUB_REF_NAME"`, followed by `gh release upload "$GITHUB_REF_NAME" release/* --clobber`.

- [ ] **Step 2: Document usage**

Add a README section covering:
- desktop dev/build commands and output paths,
- Android generate/build commands and APK path,
- `docker compose up --build -d` and `http://localhost:8080`,
- pulling the GHCR image with a `read:packages` token,
- private-release, unsigned-EXE, and debug-APK caveats.

Add the desktop scripts to the Available Scripts table.

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/release.yml README.md docs/superpowers/specs/2026-11-21-release-packaging-design.md docs/superpowers/plans/2026-11-21-release-packaging.md
git commit -m "ci(release): build EXE, APK, and GHCR image on tags"
```

---

### Task 5: Publish v1.0.0 and verify

**Files:**
- No new files.
- Verify: git history, GitHub Release, GHCR package.

- [ ] **Step 1: Run the full local gate**

Run `npm run typecheck`, `npm run build`, `npm test`, and `docker compose up --build -d` + the two HTTP checks. Expected: all pass.

- [ ] **Step 2: Push and tag**

```bash
git push origin master
git tag -a v1.0.0 -m "Global Football Database 1.0.0"
git push origin v1.0.0
```

- [ ] **Step 3: Watch the workflow**

Run `gh run list --workflow=release.yml` and `gh run watch <run-id> --exit-status`.
Expected: all jobs green.

- [ ] **Step 4: Verify the release assets**

Run:
```bash
gh release view v1.0.0 --json tagName,assets --jq '.assets[] | "\(.name) \(.size)"'
```
Expected: exactly the three named assets, each with a non-trivial size (EXE > 1 MB, APK > 1 MB).

- [ ] **Step 5: Verify the GHCR image**

Confirm the `docker` job pushed both tags in its logs. If the local token can read packages, run `docker manifest inspect ghcr.io/leminh249/global-football-database:v1.0.0`; otherwise record that the package is private and visible in the repo's Packages tab.

- [ ] **Step 6: Final report**

Report the release URL, asset sizes, image tags, and the private/unsigned/debug caveats. Do not claim success for any artifact that was not verified.
