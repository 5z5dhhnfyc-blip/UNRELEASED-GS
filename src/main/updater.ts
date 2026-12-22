import { app, dialog, type BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** Downloads new releases in the background and asks before restarting. */
export function startUpdater(getWindow: () => BrowserWindow | null) {
  // Only builds published by the release workflow carry an update address.
  if (!app.isPackaged || !existsSync(join(process.resourcesPath, 'app-update.yml'))) return

  let asked = ''
  autoUpdater.on('error', error => console.error('Update check failed:', error))
  autoUpdater.on('update-downloaded', async info => {
    const window = getWindow()
    if (!window || asked === info.version) return
    asked = info.version
    const { response } = await dialog.showMessageBox(window, {
      type: 'info',
      title: 'Update ready',
      message: `UNRELEASED GS ${info.version} is ready to install.`,
      detail: 'Restart now, or it will install when you next close the app. Your library is not affected.',
      buttons: ['Restart now', 'Later'],
      defaultId: 0,
      cancelId: 1
    })
    if (response === 0) autoUpdater.quitAndInstall(true, true)
  })

  const check = () => { autoUpdater.checkForUpdates().catch(() => {}) } // offline is fine
  check()
  setInterval(check, 60 * 60 * 1000)
}
