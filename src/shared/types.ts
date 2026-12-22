export interface Track {
  id: number
  title: string
  artist: string
  album: string
  genre: string
  year: number | null
  trackNo: number | null
  discNo: number | null
  duration: number
  codec: string
  sampleRate: number | null
  bitrate: number | null
  bitDepth: number | null
  channels: number | null
  size: number
  file: string
  originalName: string
  art: string | null
  addedAt: number
  lastPlayed: number | null
  playCount: number
  favorite: boolean
}

export interface Playlist { id: number; name: string; createdAt: number; trackIds: number[] }
export interface LibraryState { tracks: Track[]; playlists: Playlist[] }
export interface ImportProgress { done: number; total: number; name: string }
export interface ImportResult {
  added: number
  duplicates: number
  failed: { name: string; reason: string }[]
}

export interface DiscordSettings { enabled: boolean; clientId: string; showTrack: boolean }
export type DiscordStatus = 'off' | 'connecting' | 'connected' | 'not-running' | 'rejected'
export interface NowPlaying { title: string; artist: string; startedAt: number; duration: number }

/** Every method the interface can call in the main process. */
export interface Api {
  getState(): Promise<LibraryState>
  importPaths(paths: string[]): Promise<ImportResult>
  pickFiles(): Promise<string[]>
  pickFolder(): Promise<string[]>
  setFavorite(id: number, favorite: boolean): Promise<void>
  markPlayed(id: number): Promise<void>
  removeTracks(ids: number[]): Promise<void>
  createPlaylist(name: string): Promise<number>
  renamePlaylist(id: number, name: string): Promise<void>
  deletePlaylist(id: number): Promise<void>
  addToPlaylist(id: number, trackIds: number[]): Promise<number>
  removeFromPlaylist(id: number, trackId: number): Promise<void>
  showTrackFile(id: number): Promise<void>
  openDataFolder(): Promise<void>
  getDiscord(): Promise<{ settings: DiscordSettings; status: DiscordStatus }>
  setDiscord(settings: DiscordSettings): Promise<void>
  setNowPlaying(now: NowPlaying | null): Promise<void>
}

export const API_METHODS: (keyof Api)[] = [
  'getState', 'importPaths', 'pickFiles', 'pickFolder', 'setFavorite', 'markPlayed',
  'removeTracks', 'createPlaylist', 'renamePlaylist', 'deletePlaylist', 'addToPlaylist',
  'removeFromPlaylist', 'showTrackFile', 'openDataFolder', 'getDiscord', 'setDiscord', 'setNowPlaying'
]

export interface Bridge extends Api {
  pathForFile(file: File): string
  onImportProgress(listener: (p: ImportProgress) => void): () => void
  trackUrl(id: number): string
  artUrl(name: string): string
}
