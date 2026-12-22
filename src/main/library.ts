// Library core. No Electron imports, so it can be tested with plain Node.
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, mkdirSync, rmSync } from 'node:fs'
import { copyFile, readdir, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import type { ImportProgress, ImportResult, LibraryState, Playlist, Track } from '../shared/types'

export const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg', '.opus', '.webm']
const KNOWN_UNPLAYABLE = ['.aif', '.aiff', '.wma', '.alac', '.ape']

export interface Metadata {
  title?: string; artist?: string; album?: string; genre?: string; year?: number | null
  trackNo?: number | null; discNo?: number | null; duration?: number; codec?: string
  sampleRate?: number | null; bitrate?: number | null; bitDepth?: number | null
  channels?: number | null; picture?: { data: Uint8Array; mime: string } | null
}
export type MetadataReader = (path: string) => Promise<Metadata>

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hash TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL, artist TEXT NOT NULL, album TEXT NOT NULL, genre TEXT NOT NULL,
  year INTEGER, trackNo INTEGER, discNo INTEGER,
  duration REAL NOT NULL, codec TEXT NOT NULL,
  sampleRate INTEGER, bitrate INTEGER, bitDepth INTEGER, channels INTEGER,
  size INTEGER NOT NULL, file TEXT NOT NULL, originalName TEXT NOT NULL, art TEXT,
  addedAt INTEGER NOT NULL, lastPlayed INTEGER,
  playCount INTEGER NOT NULL DEFAULT 0, favorite INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS playlists (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, createdAt INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS playlist_tracks (
  playlistId INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  trackId INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  PRIMARY KEY (playlistId, trackId)
);`

function hashFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    createReadStream(path).on('error', reject).on('data', d => hash.update(d))
      .on('end', () => resolve(hash.digest('hex')))
  })
}

async function expand(paths: string[], failed: ImportResult['failed']): Promise<string[]> {
  const files: string[] = []
  async function visit(path: string, explicit: boolean) {
    try {
      const info = await stat(path)
      if (info.isDirectory()) {
        for (const entry of await readdir(path, { withFileTypes: true })) {
          if (entry.isSymbolicLink() || entry.name.startsWith('.')) continue
          await visit(join(path, entry.name), false)
        }
        return
      }
      const ext = extname(path).toLowerCase()
      if (AUDIO_EXTENSIONS.includes(ext)) files.push(path)
      // Folders often hold covers and text files; only report those the user picked.
      else if (explicit || KNOWN_UNPLAYABLE.includes(ext))
        failed.push({ name: basename(path), reason: 'Unsupported format' })
    } catch {
      failed.push({ name: basename(path), reason: 'Could not be read' })
    }
  }
  for (const p of paths) await visit(p, true)
  return [...new Set(files)]
}

export class Library {
  readonly musicDir: string
  readonly artDir: string
  private db: DatabaseSync
  private queue: Promise<unknown> = Promise.resolve()

  constructor(dataDir: string, private readMetadata: MetadataReader) {
    this.musicDir = join(dataDir, 'music')
    this.artDir = join(dataDir, 'artwork')
    mkdirSync(this.musicDir, { recursive: true })
    mkdirSync(this.artDir, { recursive: true })
    this.db = new DatabaseSync(join(dataDir, 'library.db'))
    this.db.exec(SCHEMA)
  }

  close() { this.db.close() }

  getState(): LibraryState {
    const tracks = (this.db.prepare('SELECT * FROM tracks ORDER BY addedAt DESC, id DESC').all() as any[])
      .map(({ hash, favorite, ...row }) => ({ ...row, favorite: !!favorite }) as Track)
    const links = this.db.prepare('SELECT playlistId, trackId FROM playlist_tracks ORDER BY position')
      .all() as { playlistId: number; trackId: number }[]
    const playlists = (this.db.prepare('SELECT * FROM playlists ORDER BY name COLLATE NOCASE').all() as any[])
      .map(p => ({ ...p, trackIds: links.filter(l => l.playlistId === p.id).map(l => l.trackId) }) as Playlist)
    return { tracks, playlists }
  }

  trackPath(id: number): string | null {
    const row = this.db.prepare('SELECT file FROM tracks WHERE id = ?').get(id) as { file: string } | undefined
    return row ? join(this.musicDir, row.file) : null
  }

  /** Imports run one at a time so two drops cannot race past duplicate detection. */
  importPaths(paths: string[], onProgress: (p: ImportProgress) => void = () => {}): Promise<ImportResult> {
    const run = this.queue.then(() => this.runImport(paths, onProgress))
    this.queue = run.catch(() => {})
    return run
  }

  private async runImport(paths: string[], onProgress: (p: ImportProgress) => void): Promise<ImportResult> {
    const result: ImportResult = { added: 0, duplicates: 0, failed: [] }
    const files = await expand(paths, result.failed)
    for (const [i, path] of files.entries()) {
      const name = basename(path)
      onProgress({ done: i, total: files.length, name })
      try {
        if (await this.importFile(path)) result.added++
        else result.duplicates++
      } catch (error) {
        result.failed.push({ name, reason: error instanceof Error ? error.message : String(error) })
      }
    }
    onProgress({ done: files.length, total: files.length, name: '' })
    return result
  }

  private async importFile(path: string): Promise<boolean> {
    const hash = await hashFile(path)
    if (this.db.prepare('SELECT 1 FROM tracks WHERE hash = ?').get(hash)) return false
    const meta = await this.readMetadata(path)
    if (/alac/i.test(meta.codec ?? '')) throw new Error('Apple Lossless (ALAC) cannot be played yet')

    const ext = extname(path).toLowerCase()
    const file = `${randomUUID()}${ext}`
    const target = join(this.musicDir, file)
    await copyFile(path, target)
    try {
      let art: string | null = null
      const type = meta.picture?.mime.match(/(jpe?g|png|webp)/i)?.[1].toLowerCase()
      if (meta.picture && type) {
        art = `${createHash('sha256').update(meta.picture.data).digest('hex')}.${type}`
        await writeFile(join(this.artDir, art), meta.picture.data)
      }
      const originalName = basename(path)
      this.db.prepare(`INSERT INTO tracks (hash, title, artist, album, genre, year, trackNo, discNo,
          duration, codec, sampleRate, bitrate, bitDepth, channels, size, file, originalName, art, addedAt)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        hash,
        meta.title?.trim() || basename(path, extname(path)),
        meta.artist?.trim() || 'Unknown Artist',
        meta.album?.trim() || 'Unsorted',
        meta.genre?.trim() || '',
        meta.year ?? null, meta.trackNo ?? null, meta.discNo ?? null,
        meta.duration ?? 0, meta.codec || ext.slice(1).toUpperCase(),
        meta.sampleRate ?? null, meta.bitrate ?? null, meta.bitDepth ?? null, meta.channels ?? null,
        (await stat(target)).size, file, originalName, art, Date.now())
      return true
    } catch (error) {
      rmSync(target, { force: true })
      throw error
    }
  }

  setFavorite(id: number, favorite: boolean) {
    this.db.prepare('UPDATE tracks SET favorite = ? WHERE id = ?').run(favorite ? 1 : 0, id)
  }

  markPlayed(id: number) {
    this.db.prepare('UPDATE tracks SET lastPlayed = ?, playCount = playCount + 1 WHERE id = ?').run(Date.now(), id)
  }

  /** Deletes the library's own copy. The file the user imported from is never touched. */
  removeTracks(ids: number[]) {
    for (const id of ids) {
      const path = this.trackPath(id)
      if (!path) continue
      rmSync(path, { force: true, maxRetries: 5, retryDelay: 100 })
      this.db.prepare('DELETE FROM tracks WHERE id = ?').run(id)
    }
  }

  private cleanName(name: string): string {
    const clean = String(name).trim().slice(0, 100)
    if (!clean) throw new Error('Playlist name cannot be empty')
    return clean
  }

  createPlaylist(name: string): number {
    return Number(this.db.prepare('INSERT INTO playlists (name, createdAt) VALUES (?, ?)')
      .run(this.cleanName(name), Date.now()).lastInsertRowid)
  }

  renamePlaylist(id: number, name: string) {
    this.db.prepare('UPDATE playlists SET name = ? WHERE id = ?').run(this.cleanName(name), id)
  }

  deletePlaylist(id: number) {
    this.db.prepare('DELETE FROM playlists WHERE id = ?').run(id)
  }

  /** Returns how many tracks were new to the playlist. */
  addToPlaylist(id: number, trackIds: number[]): number {
    const insert = this.db.prepare(`INSERT OR IGNORE INTO playlist_tracks (playlistId, trackId, position)
      VALUES (?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM playlist_tracks WHERE playlistId = ?))`)
    return trackIds.reduce((n, trackId) => n + Number(insert.run(id, trackId, id).changes), 0)
  }

  removeFromPlaylist(id: number, trackId: number) {
    this.db.prepare('DELETE FROM playlist_tracks WHERE playlistId = ? AND trackId = ?').run(id, trackId)
  }
}
