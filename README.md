# UNRELEASED GS

A local music library and player for Windows 10 and 11.

## Run it on Windows

**Easiest:** extract the zip and double-click `install.bat`. It installs Node.js if needed, builds `release\UNRELEASED-GS-Setup.exe` and installs the app. After that, open UNRELEASED GS from the desktop or Start menu; it does not need Node.js or this folder.

For automatic updates, see [UPDATES.md](UPDATES.md).

**Manual setup:**

1. Install **Node.js 24 LTS** from https://nodejs.org (includes npm).
2. Unzip this project, for example to `C:\dev\unreleased-gs`.
3. Open PowerShell in that folder and run:

```powershell
npm install
npm start
```

The first `npm start` downloads the Electron runtime, so it needs internet and takes longer. After that the app works offline.

If PowerShell says scripts are disabled, use `npm.cmd install` and `npm.cmd start`.

Developer commands: `npm test`, `npm run typecheck`.

## Project structure

```
src/shared/types.ts         Data types and the API between UI and main process
src/main/main.ts            Window, dialogs, IPC, gs:// file protocol
src/main/preload.ts         Safe bridge exposed to the UI
src/main/library.ts         SQLite, importing, duplicates, playlists
src/main/metadata.ts        Tag and artwork reading (music-metadata)
src/main/stream.ts          Audio streaming with seek support
src/renderer/App.tsx        Layout, navigation, menus, import
src/renderer/player.ts      Queue, shuffle, repeat, playback
src/renderer/components/    Track list, player bar, dialogs
src/renderer/views/         Pages
tests/core.test.ts          Library, streaming and player tests
```

## Your data

Stored in `%APPDATA%\UNRELEASED GS` (`library.db`, `music\`, `artwork\`). Settings has a button to open it.
Imports are copies; your originals are never modified.

## Formats

MP3, WAV, FLAC, M4A/AAC, OGG, Opus and WebM. AIFF, WMA, APE and Apple Lossless are reported as not imported.

## Stage status

| Stage | Status |
|---|---|
| 1 Foundation and UI | Done |
| 2 Import and playback | Done |
| 3 Metadata and artwork editor | Next |
| 4 Playlists, favorites, search | Basics done; drag reorder, playlist artwork, backup/restore to do |
| 5 Spotify and Apple Music | Not started |
| 6 Windows installer | Configured, not yet run on Windows |

**AutoMix** (the crossed-curves button in the player) trims silence, matches tempo within 6%, lines up beats and crossfades. Songs in order on the same album are left alone. Beat matching is estimated and works best on music with a steady beat.

Gapless playback is not implemented yet.

## Verification

Tested on Linux: the library, streaming and player tests, plus the interface in Chromium against the real library code.
**Not yet run:** the Electron shell, the `music-metadata` tag reader, Windows media keys, drag and drop, and a full React type check.

## iPhone

See [IPHONE.md](IPHONE.md). The app lives in `mobile/` and reuses the player engine in `src/`.
