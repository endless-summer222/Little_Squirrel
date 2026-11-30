# Little Squirrel

[![License: MIT](https://img.shields.io/badge/License-MIT-9DFFEB.svg)](LICENSE)
![Language](https://img.shields.io/github/languages/top/endless-summer222/PixelUV)
![Platform](https://img.shields.io/badge/Platform-Android-3DDC84)
![Version](https://img.shields.io/badge/Version-0.11--preview-9DFFEB)

[中文](README.md) | **English**

<img src="android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" width="96" align="right" alt="Little Squirrel icon" />

A mobile pixel drawing tool. Draw 1×1 – 1024×1024 pixel art and textures on your phone: multi-layer editing with blend modes, selections, color wheel, bucket, lightness/saturation brushes, reference overlay, grids, PNG export and `.uvproj` projects.

**Release: `0.11-preview` (versionCode 11, Android)**

## Releases

| Version | Date | Type | versionCode | Artifact | Notes |
|---|---|---|---|---|---|
| **0.11-preview** | 2026-11-29 | Preview (signed) | 11 | `apk/LittleSquirrel-0.11-preview.apk` | Layer/clipping masks, auto grid correction, duplicate project, feather/polygon/nested groups, full-card drag |
| 0.10 | 2026-11-27 | Internal (unreleased) | 10 | Archived | First 0.10 candidate |
| 0.10_preview | 2026-11-26 | Preview | 10 | Unreleased | First public preview |
| 0.9 | 2026-11-26 | Internal | — | Unreleased | Selections, gestures, export path, grid look |
| 0.8 | 2026-11-26 | Internal | — | Unreleased | Multi-layer document, layer folders, reference overlay |
| 0.7 | 2026-11-26 | Internal | — | Unreleased | Dark UI, custom canvas, palette, layer reorder |

> Current release: **0.11-preview**. The signed APK lives at `apk/LittleSquirrel-0.11-preview.apk`; package `com.icanfly.pixeluv`.

Third-party notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

Release notes and checklist: [docs/release-0.11.md](docs/release-0.11.md)

## Features

| Area | Capabilities |
|---|---|
| Canvas | 1×1 – 1024×1024, non-square supported; viewport rendering, 0.1×–64× zoom draws only visible pixels; resize canvas/image in-editor with 3×3 anchor |
| Drawing | Pencil/eraser 1–50 px, bucket (tolerance + contiguous/global + current/all layers), eyedropper (1×1/3×3 + long-press loupe), lightness/saturation brush, pixel-perfect |
| Layers | Multi-layer, 16 blend modes, opacity, visibility, lock, alpha lock, layer mask, clipping mask, background color, thumbnails, drag reorder, nested folders, merge down, rename/clear |
| Selection | Rect/ellipse/lasso/polygon/magic wand, boolean ops, expand/shrink, marching ants; move/flip/rotate/free transform, fill/clear/copy-cut-paste, selection HSL, floating cut chain |
| Color | Hue ring + SV square, HSV/RGBA/HEX, auto palette (max 64), manage/clear |
| Reference | Import any reference image, toggle visibility and opacity; excluded from export |
| Grid | Configurable line color; always-on overlay with 1×1–32×32 grid size |
| Gestures | Pinch zoom/pan, two-finger tap undo, three-finger tap redo, long-press pick, double-tap 100%/fit, long-press 8th slot for hand tool |
| Library | Drag reorder (follow card + drop highlight), move in/out of folders, card ⋮ menu (duplicate/export/rename/delete), auto grid correction import with preview and grid size editing |
| Projects | IndexedDB persistence + 1.2 s debounced autosave; `.uvproj` import/export (JSON + base64 pixels) |
| Export | Editor toolbar or library long-press, 1×/4× nearest; Android writes `Documents/LittleSquirrel/` and opens share sheet |
| Look | Dark UI with cyan accent (`#9DFFEB`), pixel icon, adaptive launcher icon, dark splash |

## Screenshots

![Library](docs/preview-library.png)
![Editor](docs/preview-editor.png)
![Selection](docs/preview-selection.png)
![Layers](docs/preview-layers.png)

## Install

Copy `apk/LittleSquirrel-0.11-preview.apk` to your phone, or install over ADB:

```powershell
& "C:\development\android-sdk\platform-tools\adb.exe" install -r apk\LittleSquirrel-0.11-preview.apk
```

Package `com.icanfly.pixeluv`. Chinese locale shows 「小松鼠」, other locales show “Little Squirrel”.

## Development

```powershell
pnpm install
pnpm run dev        # http://127.0.0.1:5173
pnpm run build
```

Android build (JDK 21 + Android SDK):

```powershell
$env:JAVA_HOME = "C:\development\jdk21"
$env:ANDROID_HOME = "C:\development\android-sdk"
node node_modules/@capacitor/cli/bin/capacitor sync android
cd android
C:\development\gradle-8.13\bin\gradle.bat :app:assembleDebug -I init-mirrors.gradle
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`; release builds use `:app:assembleRelease` and `android/keystore.properties`.

## Layout

```
src/
├─ core/        # pixels, layers, selection, export, project files, IndexedDB, i18n
├─ components/  # CanvasStage, color wheel, icons
├─ screens/     # library, editor, settings, sheets
├─ state/       # zustand store
└─ styles/      # dark tokens and component styles
android/        # Capacitor project, icons and splash
apk/            # build artifacts
docs/           # previews and release notes
项目文档.md      # PRD, technical design, acceptance checklist (Chinese)
```

## Known limitations

- Expand/shrink UI only exposes 1 px; 4/8 px logic exists but the entry was removed when the dropdown was simplified
- Normal selection rotates clockwise only; counter-clockwise is available for floating content only
- Bucket has no “expand 0–2 px”, no secondary color/background-color eraser
- Layer groups support nesting but no group opacity/blend mode
- Feather is fixed at 2 px; fill/HSL still treat the selection as binary
- Free transform is piecewise affine (triangles), not a smooth perspective mesh
- Auto grid correction may fail on noisy images without a clear grid; columns/rows can be set manually
- Blend modes use Canvas `globalCompositeOperation` for both preview and export; no pixel-level `blend.ts` W3C validation yet
- Undo uses whole-layer snapshots with a 64 MB budget; no tiling/RLE yet
- Measured ~42 FPS at 1024² continuous painting (≥30 target, below 60)
- No app-store release planned; GitHub Releases and the website download page are handled by the release process / a separate project
- English UI uses a runtime string table covering the main screens and toasts; a few dynamic strings may still appear in Chinese

## License

MIT. See [LICENSE](LICENSE).
