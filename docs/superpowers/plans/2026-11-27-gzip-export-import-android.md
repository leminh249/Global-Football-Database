# Streaming Gzip Export/Import & Android Verification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut world exports from ~500 MiB to ~50 MiB losslessly with streaming `.json.gz`, keep legacy `.json` import working, and verify Export/Import on an Android emulator.

**Architecture:** Feed the existing `jsonChunks(envelope)` generator into `CompressionStream('gzip')`. Web collects compressed parts into a Blob; Capacitor writes base64 binary slices to `Directory.Cache` then opens the Share sheet. Import sniffs `0x1f 0x8b`, pipes blob slices through `DecompressionStream('gzip')` into the existing incremental JSON parser. No schema change, no dependencies.

**Tech Stack:** TypeScript, React, Capacitor 8, Web Streams (`CompressionStream`/`DecompressionStream`), Vitest, Android SDK emulator.

**Spec:** `docs/superpowers/specs/2026-11-26-gzip-export-import-android-design.md`

## Global Constraints

- Zero data loss: decompressed JSON must match `ExportEnvelope` (`SCHEMA_VERSION = 1`) byte-for-byte and pass `exportEnvelopeSchema` + `assertReferentialIntegrity`.
- Never materialize a monolithic >512M-char JS string during compression or decompression.
- Legacy uncompressed `.json` imports must keep working.
- No third-party compression dependencies.
- Filename: `gfd-career-<seed>-<YYYYMMDD>.json.gz` when compression is available, otherwise `.json`.
- File inputs accept `.json`, `.json.gz`, `.gz`, `application/json`, `application/gzip`, `application/x-gzip`.
- `summary.bytes` reports the on-disk file size (compressed when `.json.gz`).

---

### Task 1: Streaming gzip helpers and compressed size estimate

**Files:**
- Modify: `src/lib/exportImport.ts`
- Test: `src/lib/exportImport.test.ts`

**Interfaces:**
- Produces: `async function compressExport(envelope: ExportEnvelope, sink: (chunk: Uint8Array) => void | Promise<void>): Promise<void>`
- Produces: `function bytesToBase64(bytes: Uint8Array): string`
- Produces: `exportFileName(seed: string, date?: Date, compressed?: boolean): string`
- Produces: `estimateExportBytesAsync(state: GameState, appVersion?: string): Promise<number>` (compressed when supported)

- [ ] **Step 1: Write failing tests**

```ts
it('estimates the compressed export size when gzip is available', async () => {
  const state = makeIntegrityValidState(80);
  const raw = estimateExportBytes(state, '0.1.0');
  const compressed = await estimateExportBytesAsync(state, '0.1.0');
  expect(compressed).toBeGreaterThan(0);
  expect(compressed).toBeLessThan(raw);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/exportImport.test.ts -t "compressed export size"`
Expected: FAIL because the async estimate still returns raw bytes.

- [ ] **Step 3: Implement**

Add `compressExport` (writer/reader pump, yields every ~12 ms), `bytesToBase64`, `GZIP_AVAILABLE`, and switch `estimateExportBytesAsync` to count compressed output. Keep `estimateExportBytes` as the raw synchronous estimate for the warning threshold.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/exportImport.test.ts -t "compressed export size"`
Expected: PASS

---

### Task 2: Compressed web and native export

**Files:**
- Modify: `src/lib/exportImport.ts`
- Test: `src/lib/exportImport.test.ts`

**Interfaces:**
- Consumes: `compressExport`, `bytesToBase64` from Task 1
- Produces: `exportCareer` returns `{ filename, bytes, method }` where `bytes` is the compressed on-disk size

- [ ] **Step 1: Write failing tests**

```ts
it('downloads a gzip blob and round-trips it', async () => {
  // capture URL.createObjectURL blob, assert type === 'application/gzip',
  // gunzip the bytes, JSON.parse, assert seed survives.
});

it('writes base64 binary slices to cache on a device', async () => {
  isNativePlatform.mockReturnValue(true);
  const state = makeIntegrityValidState(900);
  await exportCareer(state, 'Large Phone World');
  const chunks = [writeFile.mock.calls[0][0].data, ...appendFile.mock.calls.map((c) => c[0].data)];
  for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(400_000);
  const gz = Buffer.concat(chunks.map((c) => Buffer.from(c as string, 'base64')));
  const json = JSON.parse(gunzipSync(gz).toString('utf8'));
  expect(json.career.players['player:899'].displayName).toBe('Player "899" \\ O\'Connor');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/exportImport.test.ts -t "gzip blob|base64 binary"`
Expected: FAIL because export still writes UTF-8 JSON.

- [ ] **Step 3: Implement**

- `exportFileName` appends `.gz` when `compressed`.
- Web path: collect compressed parts, `new Blob(parts, { type: 'application/gzip' })`.
- Native path: accumulate compressed output into 255 KiB slices, base64-encode each slice, `writeFile` (first) / `appendFile` (rest) without `encoding`.
- Fall back to the old UTF-8 JSON path when `CompressionStream` is missing.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/exportImport.test.ts`
Expected: PASS

---

### Task 3: Gzip-aware streaming import with legacy JSON support

**Files:**
- Modify: `src/lib/exportImport.ts`
- Test: `src/lib/exportImport.test.ts`

**Interfaces:**
- Produces: `parseExportFile(file: Blob): Promise<ImportPreview>` handles both formats
- Internal: `interface ChunkReader { read(): Promise<Uint8Array | null> }`

- [ ] **Step 1: Write failing tests**

```ts
it('imports a gzip export and a legacy plain JSON export', async () => {
  const state = makeIntegrityValidState(80);
  const envelope = createExportEnvelope(state, '0.1.0');
  const json = serializeExport(envelope);
  const gz = new Blob([gzipSync(json)], { type: 'application/gzip' });
  const legacy = new Blob([json], { type: 'application/json' });

  const fromGzip = await parseExportFile(gz);
  const fromJson = await parseExportFile(legacy);
  expect(fromGzip.summary.players).toBe(80);
  expect(fromJson.summary.players).toBe(80);
  expect(fromGzip.summary.bytes).toBe(gz.size);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/exportImport.test.ts -t "gzip export"`
Expected: FAIL because the parser sees gzip bytes as invalid JSON.

- [ ] **Step 3: Implement**

- Replace `parseJsonBlob(file)` with `parseJsonReader(reader: ChunkReader)`.
- `createBlobReader(blob)` reads 4 MiB slices (works in jsdom, no `Blob.stream()` dependency).
- `createGzipReader(blob)` pumps blob slices into `DecompressionStream('gzip')` and yields decompressed chunks.
- `parseExportFile` sniffs the first two bytes; report a clear error if gzip is unsupported or corrupt.
- `summary.bytes` uses `file.size`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/exportImport.test.ts`
Expected: PASS

---

### Task 4: UI copy and file picker support

**Files:**
- Modify: `src/features/data/DataPage.tsx`
- Modify: `src/features/welcome/ImportWorldModal.tsx`
- Test: `src/features/data/DataPage.test.tsx`, `src/features/welcome/WelcomePage.test.tsx`

- [ ] **Step 1: Update copy and `accept`**

```
accept="application/json,application/gzip,application/x-gzip,.json,.json.gz,.gz"
```

Button: `Export world (.json.gz)`. Description: compressed file is ~10x smaller and keeps every match, player and history.

- [ ] **Step 2: Update tests that match old labels**

Run: `npx vitest run src/features/data/DataPage.test.tsx src/features/welcome/WelcomePage.test.tsx`
Expected: PASS

---

### Task 5: Android emulator end-to-end verification

**Files:** none (verification only)

- [ ] **Step 1: Install system image and create AVD**

```powershell
sdkmanager "system-images;android-36;google_apis;x86_64"
avdmanager create avd -n gfd-test -k "system-images;android-36;google_apis;x86_64" -d pixel_6
emulator -avd gfd-test -no-snapshot -no-audio -gpu swiftshader_indirect
```

- [ ] **Step 2: Build and install**

```powershell
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.leminh249.globalfootballdatabase/.MainActivity
```

- [ ] **Step 3: Export on emulator**

Create a world, open Data, tap Export, confirm the shared file ends in `.json.gz`, copy it off the device with `adb pull`, and gunzip it locally to verify the envelope parses and player count matches.

- [ ] **Step 4: Import on emulator**

Push the exported `.json.gz` back to the device, import it from Data/Welcome, and confirm the preview shows the same seed, season, clubs and players.

- [ ] **Step 5: Record results**

Report compressed vs raw size, export/import outcome, and any device-specific issue.
