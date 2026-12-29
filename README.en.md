# Little Squirrel

[![License: MIT](https://img.shields.io/badge/License-MIT-9DFFEB.svg)](LICENSE)
![Language](https://img.shields.io/github/languages/top/endless-summer222/PixelUV)
![Platform](https://img.shields.io/badge/Platform-Android-3DDC84)
![Version](https://img.shields.io/badge/Version-0.12-9DFFEB)

[中文](README.md) | **English**

<img src="android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png" width="96" align="right" alt="Little Squirrel icon" />

A mobile pixel drawing tool. Draw 1×1 – 1024×1024 pixel art and textures on your phone: multi-layer editing with blend modes, selections, color wheel, bucket, lightness/saturation brushes, reference overlay, grids, PNG export and `.uvproj` projects. Since 0.12 it also supports multi-frame animation: frame panel, onion skin, FPS playback, and frame-sequence / sprite-sheet import and export.

**Current version: `0.12` (versionCode 12, Android)** — APK packaged (`apk/LittleSquirrel-0.12.apk`), not published on GitHub Releases yet.

## Releases

| Version | Date | Type | versionCode | Artifact | Notes |
|---|---|---|---|---|---|
| **0.12** | 2026-12-27 | Packaged (unpublished) | 12 | `apk/LittleSquirrel-0.12.apk` | Multi-frame animation, onion skin, playback, frame-sequence / sprite-sheet import and export, recycle bin (auto-purge after 7 days), no drawing on hidden layers, canvas crop (draggable crop box) |
| **0.11** | 2026-12-04 | Release (signed) | 11 | `apk/LittleSquirrel-0.11.apk` | Layer/clipping masks, auto grid correction, duplicate project, feather/polygon/nested groups, full-card drag |
| 0.10 | 2026-11-27 | Internal (unreleased) | 10 | Archived | First 0.10 candidate |
| 0.10_preview | 2026-11-26 | Preview | 10 | Unreleased | First public preview |
| 0.9 | 2026-11-26 | Internal | — | Unreleased | Selections, gestures, export path, grid look |
| 0.8 | 2026-11-26 | Internal | — | Unreleased | Multi-layer document, layer folders, reference overlay |
| 0.7 | 2026-11-26 | Internal | — | Unreleased | Dark UI, custom canvas, palette, layer reorder |

> The latest published APK is still **0.11** (`apk/LittleSquirrel-0.11.apk`); 0.12 is packaged locally as `apk/LittleSquirrel-0.12.apk`, package `com.icanfly.pixeluv`, release-signed, and replaces 0.11 once published (see `docs/release-0.12.md`).

Third-party notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

Release notes and checklist: [docs/release-0.12.md](docs/release-0.12.md) (history: [docs/release-0.11.md](docs/release-0.11.md))

## Features

| Area | Capabilities |
|---|---|
| Canvas | 1×1 – 1024×1024, non-square supported; viewport rendering, 0.1×–64× zoom draws only visible pixels; resize canvas/image in-editor with 3×3 anchor; “Crop / adjust canvas” lets you drag a crop box on the canvas (8 handles, aspect-ratio lock, 9 anchors): everything outside is cropped, and a larger size adds empty space around the anchor |
| Drawing | Pencil/eraser 1–50 px, bucket (tolerance + contiguous/global + current/all layers), eyedropper (1×1/3×3 + long-press loupe), lightness/saturation brush, pixel-perfect |
| Layers | Multi-layer, 16 blend modes, opacity, visibility, lock, alpha lock, layer mask, clipping mask, background color, thumbnails, drag reorder, nested folders, merge down, rename/clear; hidden or locked layers reject strokes and pixel writes, and a hidden layer shows a “Cannot draw on a hidden layer” toast |
| Animation | Multi-frame timeline (add/duplicate/delete/move earlier/later, frame thumbnails in the bottom dock), FPS playback (1–60 fps), onion skin (up to 3 frames before/after, adjustable opacity and colors), import frame sequence (multiple images), import sprite sheet (split by rows/columns, skip empty cells), export frame sequence (one PNG per frame), export sprite sheet (frames per row configurable) |
| Selection | Rect/ellipse/lasso/polygon/magic wand, boolean ops, expand/shrink, marching ants; move/flip/rotate/free transform, fill/clear/copy-cut-paste, selection HSL, floating cut chain |
| Color | Hue ring + SV square, HSV/RGBA/HEX, auto palette (max 64), manage/clear |
| Reference | Import any reference image as an independent object: switch it below or above the canvas, drag it, scale it from the corners or with a slider, then "Pin reference" to lock it in place; toggle visibility and opacity; never part of canvas pixels or export |
| Grid | Configurable line color; always-on overlay with 1×1–32×32 grid size |
| Gestures | Pinch zoom/pan, two-finger tap undo, three-finger tap redo, long-press pick, double-tap 100%/fit, long-press 8th slot for hand tool |
| Library | Drag reorder (follow card + drop highlight), move in/out of folders, card ⋮ menu (duplicate/export/rename/delete), auto grid correction import with preview and grid size editing, recycle bin (from the Other page in the bottom nav: restore / delete forever / empty; deleted projects are kept 7 days, then purged automatically); the bottom nav has two pages, Create and Other, switched by tapping the tabs, and the center + button stays put; opening and closing a project uses a shared-element transition: the surroundings exit first, the thumbnail grows into the canvas position, then the editor UI appears, and closing reverses it |
| Projects | IndexedDB persistence + 1.2 s debounced autosave; `.uvproj` import/export (JSON + base64 pixels) keeps all frames, the active frame, FPS and onion-skin settings; duplicate deep-copies every frame |
| Export | Editor toolbar or library long-press, 1×/4× nearest; single PNG, frame sequence or sprite sheet; Android writes `Documents/LittleSquirrel/` and opens share sheet |
| Look | Dark UI with cyan accent (`#9DFFEB`), pixel icon, adaptive launcher icon, dark splash |

## Screenshots

![Library](docs/preview-library.png)
![Editor](docs/preview-editor.png)
![Selection](docs/preview-selection.png)
![Layers](docs/preview-layers.png)

## Install

Copy `apk/LittleSquirrel-0.12.apk` (current version) to your phone, or install over ADB:

```powershell
& "C:\development\android-sdk\platform-tools\adb.exe" install -r apk\LittleSquirrel-0.12.apk
```

Package `com.icanfly.pixeluv`. Chinese locale shows 「小松鼠」, other locales show “Little Squirrel”.

## Development

```powershell
pnpm install
pnpm run dev        # http://127.0.0.1:5173
pnpm run build
pnpm run check      # typecheck + tests + dependency licenses + AI-context audit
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
├─ core/        # pixels, layers, selection, frames, sprite sheet, export, project files, IndexedDB, i18n
├─ components/  # CanvasStage, color wheel, icons
├─ screens/     # library, editor, settings, sheets
├─ state/       # zustand store
└─ styles/      # dark tokens and component styles
android/        # Capacitor project, icons and splash
apk/            # build artifacts
docs/           # previews, release notes, AI-context audit
项目文档.md      # scope, stack, hard limits and known limitations (Chinese, short)
```

## License

MIT. See [LICENSE](LICENSE).
