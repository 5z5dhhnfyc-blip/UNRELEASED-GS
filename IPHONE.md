# UNRELEASED GS on iPhone (web app)

No Mac, cable or AltStore needed.

## Set up GitHub once
In your repository open **Settings > Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**.

## Publish
Run `upload.bat` with the newest zip. Under **Actions**, wait for **iPhone web app** to get a green check.

## Install on the iPhone
1. In **Safari**, open `https://5z5dhhnfyc-blip.github.io/UNRELEASED-GS/`
2. Tap **Share**, then **Add to Home Screen**.
3. Open it from the new icon, then add your songs.

## Good to know
- Songs stay on the iPhone. They are never uploaded. The app's page itself is public.
- Keep your original files. Removing the icon or clearing website data can delete the songs.
- Updates arrive by themselves: after a new upload, close the app fully and reopen it.
- Background playback depends on iOS and can be less reliable than in a native app.
- Playlists, AutoMix and the metadata editor are not in the iPhone app yet.

## The .ipa route
The **iPhone** workflow still builds an `.ipa` for AltStore. It only runs when you start it from the Actions tab.
