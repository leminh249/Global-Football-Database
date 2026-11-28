# Streaming Gzip Export/Import & Android Emulator Verification Design

**Date**: 2026-11-26
**Topic**: Lossless `.json.gz` world export (~91% smaller), backward-compatible `.json`/`.json.gz` import, and end-to-end Android Emulator verification
**Size**: small change

---

## 1. Intent and the Why

Uncompressed JSON world exports reach ~217 MiB in Season 1 Week 1 and ~549 MiB by Season 2, making files slow to write, download, and share across PC and Android. The user wants export size reduced dramatically while keeping **100% of world data** intact, and wants the Export/Import flow verified directly on a local Android Emulator.

## 2. Goals, Non-Goals, Anti-Goals

- **Goals**:
  - Export worlds as lossless Gzip-compressed `.json.gz` files (`gfd-career-<seed>-<YYYYMMDD>.json.gz`) when `CompressionStream('gzip')` is available (~91% smaller: ~19 MiB Week 1, ~49 MiB Season 2), falling back to `.json` only when `CompressionStream` is absent.
  - Keep estimated export size on the Data page aligned with the actual compressed export size (or show compressed estimate) without blocking the UI thread.
  - Stream compressed binary chunks (~256 KiB base64 slices) to `Directory.Cache` on Capacitor Android via `Filesystem.writeFile` + `Filesystem.appendFile` (binary mode, no UTF-8 corruption) before opening Android's native Share sheet.
  - Auto-detect Gzip magic bytes (`0x1f 0x8b`) during Import (`parseExportFile`) on both `DataPage` and `Welcome → Import World`, streaming through `DecompressionStream('gzip')` into the chunked JSON parser while keeping legacy uncompressed `.json` backups 100% supported.
  - Provision an x86_64 Android system image + AVD locally, build & install `app-debug.apk`, and verify world creation, Export, and Import on the Android Emulator.
- **Non-Goals**: Changing `ExportEnvelope` / `GameState` schema (`SCHEMA_VERSION` remains `1`), Play Store release signing, or altering Cloud Sync's wire format (aside from keeping local export/import self-contained).
- **Anti-Goals**: Dropping any historical matches, events, stats, or players; adding third-party compression dependencies.

## 3. Constraints

- Zero data loss: decompressed JSON must match `ExportEnvelope` (`SCHEMA_VERSION = 1`) byte-for-byte and pass `exportEnvelopeSchema` + `assertReferentialIntegrity`.
- Must never materialize a single monolithic >512M-char JS string during either compression or decompression (stream chunks end-to-end).
- File inputs on `DataPage` and `ImportWorldModal` must accept `.json.gz`, `.gz`, `application/gzip`, `application/x-gzip`, and `.json` / `application/json` (Android's file picker often types `.gz` as `application/gzip` or `application/octet-stream`).

## 4. Approaches

1. **Streaming Web `CompressionStream('gzip')` / `DecompressionStream('gzip')` over `ExportEnvelope` JSON chunks (selected)** — ~91% smaller (~549 MiB → ~49 MiB), 100% lossless, zero dependencies, schema unchanged, full `.json` backward compatibility.
2. **Columnar / key-shortened custom schema** — only ~35–45% smaller (>300 MiB in Season 2) and requires invasive schema migration. Rejected.
3. **Pruning historical match events** — loses data, violating user requirement. Rejected.

## 5. Design Decisions

- **Filename & format** (*builder default*): `exportFileName(seed, date, compressed)` returns `gfd-career-<seed>-<YYYYMMDD>.json.gz` when `typeof CompressionStream === 'function'` (default `true`), else `.json`.
- **Streaming Gzip export**: `jsonChunks(envelope)` feeds UTF-8 `Uint8Array` chunks into a `ReadableStream` piped through `new CompressionStream('gzip')`. Web collects compressed `Uint8Array` parts into `new Blob(parts, { type: 'application/gzip' })`; Capacitor Android encodes compressed chunks in ~256 KiB binary slices (base64 without `Encoding.UTF8`, aligning 3-byte boundaries across slices so Capacitor decodes exact raw gzip bytes) via `writeFile` + `appendFile`.
- **Size estimate on DataPage** (*builder default*): `estimateExportBytesAsync` streams chunks through `CompressionStream('gzip')` when available so the displayed "Estimated size" reflects the real ~19–50 MiB `.json.gz` file size rather than misleadingly showing 500+ MiB.
- **Dual-format streaming import (`parseExportFile`)**: Reads the first 2 bytes of the `Blob`; if `0x1f 0x8b`, streams `Blob.slice` chunks through `DecompressionStream('gzip')` and `TextDecoder('utf-8', { fatal: true })` into the incremental batch JSON parser; otherwise uses the existing uncompressed slice reader. `summary.bytes` reports `file.size` (actual file size on disk).
- **Android Emulator verification** (*builder default*): Install `android` CLI / SDK `system-images;android-35;google_apis;x86_64` (matching installed SDK tooling and `minSdk 24` / `targetSdk 36`), create a phone AVD, build `dist` + sync Capacitor + `./gradlew assembleDebug`, install on the booted emulator, and test real Export & Import via `adb` + `android screen`/`layout`.

## 6. Left to the Builder

- Exact chunk/buffer sizes (`~256 KiB` divisibility by 3 for base64 chunk writes on Capacitor `Filesystem` so `appendFile` appends raw bytes cleanly), UI copy tweaks mentioning `.json.gz` / `.json` support, unit tests covering `.json.gz` + legacy `.json` + Capacitor binary chunk writes, and emulator cleanup prompt after verification.
