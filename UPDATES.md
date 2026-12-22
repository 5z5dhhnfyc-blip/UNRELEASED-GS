# Automatic updates

## One-time setup

1. Create a free account at https://github.com and install **GitHub Desktop** (https://desktop.github.com).
2. Extract the project zip to a folder you will keep.
3. In GitHub Desktop: File > Add local repository > choose that folder > **create a repository** (leave "Initialize with README" unchecked).
4. Click **Publish repository** and uncheck **Keep this code private**.
5. On github.com, open the repository's **Actions** tab and wait for "Release" to finish with a green check.
6. Open **Releases**, download `UNRELEASED-GS-Setup.exe` and run it. This is the last time you install by hand.

## Pushing an update

1. Change files in the project folder.
2. In GitHub Desktop, write a short summary, click **Commit to main**, then **Push origin**.
3. When the Actions run finishes, the app downloads the update the next time it opens (or within an hour) and asks to restart.

## Turn on the Discord status

1. Go to https://discord.com/developers/applications and click **New Application**. Name it `UNRELEASED GS`; that name is what your profile shows.
2. Optionally add an app icon, then copy the **Application ID**.
3. In the app: Settings > Discord status, paste the ID, tick **Show on my Discord profile**, then Save.
4. In Discord, make sure activity sharing is enabled in your privacy settings.

## Notes

- The repository must be public so the app can download updates without a password. Your code is visible to anyone; your music and library are never part of it. Do not copy audio files into the project folder.
- A failed build publishes nothing, so your installed app keeps working.
