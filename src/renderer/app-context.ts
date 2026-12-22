import { createContext, useContext, useSyncExternalStore } from 'react'
import type { Bridge, LibraryState, Track } from '../shared/types'
import type { Player } from './player'

declare global { interface Window { gs: Bridge } }

export type Page =
  | { name: 'home' | 'library' | 'albums' | 'artists' | 'playlists' | 'recent' | 'favorites' | 'settings' }
  | { name: 'album' | 'artist'; key: string }
  | { name: 'playlist'; id: number }

export interface MenuItem { label: string; run(): void; danger?: boolean }

export interface AppContext extends LibraryState {
  byId: Map<number, Track>
  player: Player
  go(page: Page): void
  /** Runs a library change, reloads, and reports any error. */
  act(change: () => Promise<unknown>, success?: string): Promise<void>
  importFrom(source: 'files' | 'folder'): void
  openMenu(x: number, y: number, items: MenuItem[]): void
  trackMenu(x: number, y: number, track: Track, playlistId?: number): void
  askName(title: string, initial: string, onSubmit: (name: string) => void): void
  confirm(title: string, message: string, action: string, onConfirm: () => void): void
}

export const Context = createContext<AppContext | null>(null)
export const useApp = () => useContext(Context)!
export const usePlayer = () => {
  const { player } = useApp()
  return useSyncExternalStore(player.subscribe, player.snapshot)
}

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds || 0))
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60
  const tail = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${tail}` : `${m}:${tail}`
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export const albumKey = (t: Track) => `${t.album}\u0000${t.album === 'Unsorted' ? '' : t.artist}`

export function groupBy(tracks: Track[], key: (t: Track) => string) {
  const groups = new Map<string, Track[]>()
  for (const t of tracks) groups.set(key(t), [...(groups.get(key(t)) ?? []), t])
  return [...groups].sort((a, b) => a[0].localeCompare(b[0]))
}

export const albumOrder = (a: Track, b: Track) =>
  (a.discNo ?? 1) - (b.discNo ?? 1) || (a.trackNo ?? 999) - (b.trackNo ?? 999) || a.title.localeCompare(b.title)
