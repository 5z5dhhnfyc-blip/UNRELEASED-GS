import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { API_METHODS, type Bridge, type ImportProgress } from '../shared/types'

const calls = Object.fromEntries(API_METHODS.map(method =>
  [method, (...args: unknown[]) => ipcRenderer.invoke(`gs:${method}`, ...args)]))

contextBridge.exposeInMainWorld('gs', {
  ...calls,
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  onImportProgress: (listener: (p: ImportProgress) => void) => {
    const handler = (_: unknown, progress: ImportProgress) => listener(progress)
    ipcRenderer.on('import-progress', handler)
    return () => { ipcRenderer.removeListener('import-progress', handler) }
  },
  trackUrl: (id: number) => `gs://media/track/${id}`,
  artUrl: (name: string) => `gs://media/art/${encodeURIComponent(name)}`
} as Bridge)
