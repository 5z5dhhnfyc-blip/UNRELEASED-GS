// The phone library: song details, audio and artwork kept in IndexedDB inside the app.
import { parseBlob } from 'music-metadata'
import type { Track } from '../../src/shared/types'

export type Song = Track & { hash: string }

const TYPES: Record<string, string> = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav',
  flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm'
}

const request = <T>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => reject(r.error)
})
const finished = (t: IDBTransaction) => new Promise<void>((resolve, reject) => {
  t.oncomplete = () => resolve()
  t.onerror = t.onabort = () => reject(t.error ?? new Error('Could not save. The phone may be out of space.'))
})

let db: IDBDatabase
const audio = new Map<number, Blob>()
const art = new Map<string, Blob>()
const urls = new Map<string, string>()

function url(key: string, blob: Blob | undefined): string {
  if (!blob) return ''
  let existing = urls.get(key)
  if (!existing) urls.set(key, existing = URL.createObjectURL(blob))
  return existing
}
export const trackUrl = (id: number) => url(`t${id}`, audio.get(id))
export const artUrl = (name: string) => url(`a${name}`, art.get(name))
export const artBlob = (name: string) => art.get(name)

export async function open(): Promise<Song[]> {
  const opening = indexedDB.open('unreleased-gs', 1)
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore('tracks', { keyPath: 'id', autoIncrement: true })
    opening.result.createObjectStore('files')
    opening.result.createObjectStore('art')
  }
  db = await request(opening)
  navigator.storage?.persist?.().catch(() => {})

  const t = db.transaction(['tracks', 'files', 'art'])
  const [songs, fileKeys, files, artKeys, arts] = await Promise.all([
    request(t.objectStore('tracks').getAll()), request(t.objectStore('files').getAllKeys()),
    request(t.objectStore('files').getAll()), request(t.objectStore('art').getAllKeys()),
    request(t.objectStore('art').getAll())
  ])
  fileKeys.forEach((key, i) => audio.set(key as number, files[i]))
  artKeys.forEach((key, i) => art.set(key as string, arts[i]))
  return (songs as Song[]).sort((a, b) => b.addedAt - a.addedAt || b.id - a.id)
}

async function digest(data: ArrayBuffer, fallback: string) {
  if (!crypto.subtle) return fallback
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
}

/** Returns the new song, or null if it is already in the library. */
export async function add(file: File, existing: Song[]): Promise<Song | null> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const type = TYPES[ext]
  if (!type || !new Audio().canPlayType(type)) throw new Error('This iPhone cannot play that format')
  const data = await file.arrayBuffer()
  const hash = await digest(data, `${file.name}:${file.size}`)
  if (existing.some(s => s.hash === hash)) return null

  const blob = new Blob([data], { type })
  const meta = await parseBlob(blob, { duration: true }).catch(() => null)
  if (/alac/i.test(meta?.format.codec ?? '')) throw new Error('Apple Lossless is not supported yet')
  const picture = meta?.common.picture?.[0]
  const cover = picture ? new Blob([new Uint8Array(picture.data)], { type: picture.format }) : null
  const coverName = picture ? await digest(new Uint8Array(picture.data).buffer, hash) : null

  const song: Omit<Song, 'id'> = {
    hash,
    title: meta?.common.title?.trim() || file.name.replace(/\.[^.]+$/, ''),
    artist: meta?.common.artist?.trim() || 'Unknown Artist',
    album: meta?.common.album?.trim() || 'Unsorted',
    genre: meta?.common.genre?.[0] ?? '',
    year: meta?.common.year ?? null,
    trackNo: meta?.common.track.no ?? null,
    discNo: meta?.common.disk.no ?? null,
    duration: meta?.format.duration ?? 0,
    codec: meta?.format.codec ?? ext.toUpperCase(),
    sampleRate: meta?.format.sampleRate ?? null,
    bitrate: meta?.format.bitrate ?? null,
    bitDepth: meta?.format.bitsPerSample ?? null,
    channels: meta?.format.numberOfChannels ?? null,
    size: file.size, file: '', originalName: file.name, art: coverName,
    addedAt: Date.now(), lastPlayed: null, playCount: 0, favorite: false
  }

  // One transaction, so a song is either saved completely or not at all.
  const t = db.transaction(['tracks', 'files', 'art'], 'readwrite')
  const saved = finished(t)
  const adding = t.objectStore('tracks').add(song)
  adding.onsuccess = () => {
    t.objectStore('files').put(blob, adding.result)
    if (cover && coverName) t.objectStore('art').put(cover, coverName)
  }
  await saved
  const id = adding.result as number
  audio.set(id, blob)
  if (cover && coverName) art.set(coverName, cover)
  return { ...song, id }
}

export async function save(song: Song) {
  const t = db.transaction('tracks', 'readwrite')
  t.objectStore('tracks').put(song)
  await finished(t)
}

export async function remove(id: number) {
  const t = db.transaction(['tracks', 'files'], 'readwrite')
  t.objectStore('tracks').delete(id)
  t.objectStore('files').delete(id)
  await finished(t)
  audio.delete(id)
}
