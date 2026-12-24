import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, shell } from 'electron'
import { basename, join } from 'node:path'
import { API_METHODS, type Api, type NowPlaying } from '../shared/types'
import { DiscordPresence, loadSettings, saveSettings, toActivity } from './discord'
import { AUDIO_EXTENSIONS, Library } from './library'
import { readMetadata } from './metadata'
import { serveFile } from './stream'
import { startUpdater } from './updater'

protocol.registerSchemesAsPrivileged([
  { scheme: 'gs', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }
])

let window: BrowserWindow | null = null

function createWindow() {
  window = new BrowserWindow({
    width: 1360, height: 860, minWidth: 940, minHeight: 620,
    backgroundColor: '#0b0b0e', title: 'UNRELEASED GS', show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#b9b6c4', height: 40 },
    webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false }
  })
  window.once('ready-to-show', () => window?.show())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.loadFile(join(__dirname, 'renderer', 'index.html'))
}

function start() {
  const library = new Library(app.getPath('userData'), readMetadata)

  protocol.handle('gs', request => {
    const [kind, name] = new URL(request.url).pathname.slice(1).split('/')
    const path = kind === 'track' ? library.trackPath(Number(name))
      : kind === 'art' && name ? join(library.artDir, basename(decodeURIComponent(name))) : null
    return path ? serveFile(path, request.headers.get('range')) : new Response('Not found', { status: 404 })
  })

  const pick = async (properties: ('openFile' | 'openDirectory' | 'multiSelections')[], filters?: Electron.FileFilter[]) =>
    (await dialog.showOpenDialog(window!, { properties, filters })).filePaths

  const discordFile = join(app.getPath('userData'), 'discord.json')
  const discord = new DiscordPresence()
  let discordSettings = loadSettings(discordFile)
  let nowPlaying: NowPlaying | null = null
  const applyDiscord = () => {
    discord.configure(discordSettings.enabled ? discordSettings.clientId : '')
    discord.set(toActivity(nowPlaying, discordSettings.showTrack))
  }
  applyDiscord()

  const api: Api = {
    getDiscord: async () => ({ settings: discordSettings, status: discord.status }),
    setDiscord: async next => { discordSettings = saveSettings(discordFile, next); applyDiscord() },
    setNowPlaying: async now => { nowPlaying = now; applyDiscord() },
    getState: async () => library.getState(),
    importPaths: paths => library.importPaths(paths, p => window?.webContents.send('import-progress', p)),
    pickFiles: () => pick(['openFile', 'multiSelections'],
      [{ name: 'Audio', extensions: AUDIO_EXTENSIONS.map(e => e.slice(1)) }]),
    pickFolder: () => pick(['openDirectory', 'multiSelections']),
    setFavorite: async (id, favorite) => library.setFavorite(id, favorite),
    markPlayed: async id => library.markPlayed(id),
    removeTracks: async ids => library.removeTracks(ids),
    createPlaylist: async name => library.createPlaylist(name),
    renamePlaylist: async (id, name) => library.renamePlaylist(id, name),
    deletePlaylist: async id => library.deletePlaylist(id),
    addToPlaylist: async (id, ids) => library.addToPlaylist(id, ids),
    removeFromPlaylist: async (id, trackId) => library.removeFromPlaylist(id, trackId),
    showTrackFile: async id => {
      const path = library.trackPath(id)
      if (path) shell.showItemInFolder(path)
    },
    openDataFolder: async () => { await shell.openPath(app.getPath('userData')) }
  }
  for (const method of API_METHODS) {
    ipcMain.handle(`gs:${method}`, (_event, ...args) => (api[method] as (...a: unknown[]) => unknown)(...args))
  }

  Menu.setApplicationMenu(null)
  createWindow()
  startUpdater(() => window)
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow() })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => { if (window?.isMinimized()) window.restore(); window?.focus() })
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox('UNRELEASED GS could not start', String(error?.stack ?? error))
    app.quit()
  })
  app.on('window-all-closed', () => app.quit())
}
