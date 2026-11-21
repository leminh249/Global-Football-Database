# Release Packaging Design

**Date**: 2026-11-21
**Topic**: Windows EXE, Android APK, Docker image, and tag-driven GitHub Releases
**Size**: small project (build/packaging infrastructure, no product behaviour change)

---

## 1. Intent and the Why

The application is a browser-only Vite SPA. There is no way to install it as a desktop or Android app, no container image, and no release pipeline. The user wants the 46 local commits pushed (done), then a first public build of the product as:

- a Windows `.exe`,
- an Android `.apk`,
- a Docker-packaged web build,

all attached to a GitHub Release and reproducible from a version tag.

Success means a single `git push origin v1.0.0` produces a release containing an installable Windows build and an installable Android build, plus a runnable container image in GHCR.

---

## 2. Goals, Non-Goals, Anti-Goals

### Goals

- Build a Windows desktop app from the existing Vite output.
- Build an installable Android APK from the existing Vite output.
- Serve the web build through a small nginx container with SPA fallback.
- Publish the container image to GHCR with `latest` and version tags.
- Create one GitHub Release per `v*` tag with three assets:
  - `GlobalFootballDatabase-1.0.0-windows-x64-setup.exe` (NSIS installer)
  - `GlobalFootballDatabase-1.0.0-windows-x64-portable.exe`
  - `GlobalFootballDatabase-1.0.0-android-debug.apk`
- Keep the app local-first: no backend, no login, no remote runtime dependency.
- Document how to run the Docker build and the local development builds.

### Non-Goals

- Windows code signing or SmartScreen reputation.
- Play Store signing, AAB, or store listing.
- Auto-update.
- iOS.
- A real VPS deployment; the user chose local Docker + GHCR only.
- Changing product features, routes, storage, or simulation behaviour.

### Anti-Goals

- Do not add a backend or move data off-device.
- Do not replace the existing browser build; it remains the primary artifact.
- Do not commit generated Android project output that can be reproduced from `capacitor.config.ts`.

---

## 3. Constraints

- Node 24 locally and in CI; npm 11.
- Existing `npm run build` (`tsc -b && vite build`) must remain the single web build command.
- React Router currently uses `createBrowserRouter`. Tauri's asset protocol and Capacitor's local server both fall back to `index.html`, so the router does not need to change.
- The app uses IndexedDB and a Web Worker. Both Tauri (WebView2) and Capacitor (Android WebView) support them.
- Repository is private. Releases and GHCR packages are therefore private by default.
- Windows builds must run on a Windows runner; Android builds on Linux with JDK 21; Docker builds on Linux.
- Tauri first build is slow (Rust dependencies); CI must cache Cargo artifacts.

---

## 4. Approaches Considered

### Desktop shell

1. **Tauri 2 (selected)** — uses the OS WebView2 runtime, produces a small executable and NSIS installer, Rust toolchain already installed locally, native SPA fallback. Trade-off: first build downloads many crates.
2. **Electron** — predictable Chromium runtime, but ~100 MB installer and extra main-process code to serve `dist` safely.
3. **PWA only** — no installer; does not satisfy the EXE requirement.

### Android shell

1. **Capacitor 8 (selected)** — official wrapper, generates a standard Gradle project from `dist`, supports IndexedDB and Web Workers, debug APK is installable without a keystore.
2. **Trusted Web Activity / Bubblewrap** — requires a public HTTPS site and Play Store style verification; not suitable for a private, offline app.
3. **Hand-written WebView shell** — more custom Android code for no benefit.

### Release pipeline

1. **GitHub Actions on `v*` tags (selected)** — one reproducible path, artifacts attached automatically, no local machine dependency for future releases.
2. **Local scripts + `gh release create`** — faster first run but not reproducible and requires Windows/Android toolchains on every release machine.

### Container

1. **Multi-stage Node build + nginx:alpine (selected)** — standard for static SPAs, small runtime image, easy SPA fallback and cache headers.
2. **Node `vite preview` container** — not a production server.
3. **Caddy** — viable, but nginx is more familiar and already sufficient.

---

## 5. What Gets Built

### Versioning

- `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml` become `1.0.0`.
- Git tag `v1.0.0` is the release trigger.
- CI sets the APK `versionCode` to the GitHub run number and `versionName` to the tag without `v`, so future releases stay installable as upgrades.

### Desktop (Tauri 2)

- Add `@tauri-apps/cli` as a dev dependency and `tauri` scripts.
- Add `src-tauri/` with:
  - `Cargo.toml`, `Cargo.lock`, `build.rs`, `src/main.rs`
  - `tauri.conf.json`: product name, identifier, window, `frontendDist: "../dist"`, NSIS bundle target
  - generated icons from `public/assets/brand/logo-crest-rounded.png`
  - default capability (`core:default`)
- Build produces the raw `.exe` and an NSIS `-setup.exe`.
- No code signing; Windows SmartScreen may warn.

### Android (Capacitor 8)

- Add `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, and `@capacitor/assets`.
- Add `capacitor.config.ts` with:
  - app ID `com.leminh249.globalfootballdatabase`
  - app name `Global Football Database`
  - `webDir: "dist"`
- Add `assets/icon.png` from the existing brand crest and generate Android icons in CI.
- CI generates `android/` with `npx cap add android`, syncs `dist`, and runs `./gradlew assembleDebug`.
- The release asset is debug-signed and clearly named `-android-debug.apk`.

### Docker

- `Dockerfile`: `node:24-bookworm-slim` build stage, `nginx:alpine` runtime stage.
- `nginx.conf`: SPA fallback, gzip, immutable caching for hashed JS/CSS/fonts, one-week caching for images, basic security headers.
- `docker-compose.yml`: service `web`, image `ghcr.io/leminh249/global-football-database:latest`, build fallback, host port `8080`, healthcheck, `restart: unless-stopped`.
- `.dockerignore` excludes `node_modules`, `dist`, `.git`, `src-tauri/target`, `android`, and local tooling output.
- Image tags: `latest` and the pushed version tag.
- GHCR authentication uses `GITHUB_TOKEN` with `packages: write` in CI. Local users pull with a PAT that has `read:packages`.

### GitHub Actions

One workflow, `.github/workflows/release.yml`, triggered by `push` tags matching `v*`:

1. **verify** (ubuntu): `npm ci`, `npm run build`, `npm test`.
2. **windows** (windows-latest): Rust toolchain + Cargo cache, `npm ci`, `npm run desktop:build`, rename artifacts, upload.
3. **android** (ubuntu): JDK 21, `npm ci`, `npm run build`, `npx cap add android`, icon generation, `./gradlew assembleDebug`, rename APK, upload.
4. **docker** (ubuntu): buildx, GHCR login, metadata, build and push.
5. **release** (ubuntu): download Windows and Android artifacts, create or update the GitHub Release for the tag, upload all assets, generate release notes.

Permissions: `contents: write`, `packages: write`.

### Documentation

- README gains a "Desktop, Android & Docker" section with build/run commands and release download notes.
- README notes the private-package caveat and the unsigned/debug caveats.

---

## 6. Acceptance Criteria

- `npm run build`, `npm run typecheck`, and `npm test` pass on the release commit.
- `docker compose up --build -d` serves the app at `http://localhost:8080`, and a deep link such as `/clubs/eng-arsenal` returns the SPA (HTTP 200, `index.html`).
- `npm run desktop:build` produces an `.exe` and NSIS installer locally, or the Windows CI job produces both.
- `npx cap add android` + Gradle produces `app-debug.apk` locally or in CI.
- Pushing `v1.0.0` creates a GitHub Release with exactly the three named assets.
- The GHCR package exists with `latest` and `v1.0.0` tags.

---

## 7. Risks and Open Notes

- **Private repository**: the GitHub Release and GHCR package will only be visible to authenticated users with access. Making them public is a repository/package visibility decision outside this change.
- **Unsigned EXE**: SmartScreen may show "Windows protected your PC".
- **Debug APK**: installable by sideloading, not Play Store ready.
- **First Tauri build**: 5–15 minutes locally and in CI; cached afterwards.
- **GHCR local push**: the local `gh` token lacks `write:packages`; publishing is done by CI with `GITHUB_TOKEN`. Local verification only builds and runs the image.
- **Release reruns**: the release job uses `gh release upload --clobber` so a failed run can be retried without deleting the tag.
