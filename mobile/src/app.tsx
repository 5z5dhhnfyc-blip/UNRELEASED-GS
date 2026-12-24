import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import type { Bridge } from '../../src/shared/types'
import { clock, plural } from '../../src/renderer/app-context'
import { Art, Icon, IconButton, type IconName } from '../../src/renderer/components/ui'
import { Player } from '../../src/renderer/player'
import * as store from './store'
import type { Song } from './store'

// The same screens run as a home-screen web app and inside the .ipa.
const native = 'Capacitor' in window
const installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
// Keeps music going with the silent switch on and the screen locked, where iOS supports it.
const session = (navigator as { audioSession?: { type: string } }).audioSession
if (session) session.type = 'playback'
if (!native && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {})

// The shared artwork component asks window.gs for image addresses.
window.gs = { artUrl: store.artUrl } as Bridge

let songs: Song[] = []
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const publish = (next: Song[]) => { songs = next; listeners.forEach(l => l()) }
const update = (id: number, patch: Partial<Song>) => {
  const song = songs.find(s => s.id === id)
  if (!song) return Promise.resolve()
  const next = { ...song, ...patch }
  publish(songs.map(s => s.id === id ? next : s))
  return store.save(next)
}

let say: (text: string) => void = () => {}
const player = new Player(new Audio(), store.trackUrl, {
  onStart: id => {
    const song = songs.find(s => s.id === id)
    if (song) update(id, { playCount: song.playCount + 1, lastPlayed: Date.now() }).catch(() => {})
  },
  onError: id => say(`Could not play “${songs.find(s => s.id === id)?.title ?? 'song'}”`)
}, 1)

/** Lock screen and Control Center controls. */
function connectLockScreen() {
  const media = navigator.mediaSession
  if (!media) return
  media.setActionHandler('play', () => player.resume())
  media.setActionHandler('pause', () => player.pause())
  media.setActionHandler('nexttrack', () => player.next())
  media.setActionHandler('previoustrack', () => player.previous())
  media.setActionHandler('seekto', e => { if (e.seekTime != null) player.seek(e.seekTime) })
  let shown: number | null = null
  player.subscribe(() => {
    const { playing, duration, time } = player.state
    const song = songs.find(s => s.id === player.currentId)
    media.playbackState = playing ? 'playing' : song ? 'paused' : 'none'
    if (duration) try { media.setPositionState({ duration, position: Math.min(time, duration) }) } catch { /* optional */ }
    if (!song || song.id === shown) return
    shown = song.id
    const show = (artwork: MediaImage[]) => {
      if (shown === song.id) media.metadata = new MediaMetadata({ title: song.title, artist: song.artist, album: song.album, artwork })
    }
    show([])
    const cover = song.art ? store.artBlob(song.art) : undefined
    if (cover) {
      const reader = new FileReader()
      reader.onload = () => show([{ src: reader.result as string, type: cover.type }])
      reader.readAsDataURL(cover)
    }
  })
}
connectLockScreen()

type Tab = 'library' | 'favorites' | 'settings'
type Sort = 'recent' | 'title' | 'artist'
const TABS: [Tab, string, IconName][] = [
  ['library', 'Library', 'library'], ['favorites', 'Favorites', 'heart'], ['settings', 'Settings', 'settings']
]

const fill = (value: number, max: number) => ({ ['--fill' as string]: `${max ? (value / max) * 100 : 0}%` })
const favorite = (song: Song) => {
  update(song.id, { favorite: !song.favorite }).catch(() => say('Could not save that change'))
}

function ImportButton({ onFiles }: { onFiles(files: File[]): void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={input} type="file" multiple hidden data-testid="files"
        accept="audio/*,.mp3,.m4a,.aac,.wav,.flac"
        onChange={e => { onFiles([...e.target.files ?? []]); e.target.value = '' }} />
      <button className="btn primary" onClick={() => input.current?.click()}><Icon name="plus" />Add songs</button>
    </>
  )
}

function NowPlaying({ close }: { close(): void }) {
  const state = useSyncExternalStore(player.subscribe, player.snapshot)
  const all = useSyncExternalStore(subscribe, () => songs)
  const song = all.find(s => s.id === state.queue[state.index])
  if (!song) return null
  const duration = state.duration || song.duration
  const upcoming = state.queue.slice(state.index + 1, state.index + 21)
  return (
    <div className="full">
      <div className="full-top">
        <IconButton icon="down" label="Close player" onClick={close} />
        <span>{song.album}</span>
        <IconButton icon="heart" label="Favorite" filled={song.favorite} active={song.favorite} onClick={() => favorite(song)} />
      </div>
      <Art track={song} />
      <h2>{song.title}</h2>
      <p>{song.artist}</p>
      <input type="range" aria-label="Seek" min={0} max={duration || 1} step={0.1}
        value={Math.min(state.time, duration)} style={fill(state.time, duration)}
        onChange={e => player.seek(Number(e.target.value))} />
      <div className="times"><span>{clock(state.time)}</span><span>{clock(duration)}</span></div>
      <div className="controls">
        <IconButton icon="shuffle" label="Shuffle" active={state.shuffle} onClick={() => player.toggleShuffle()} />
        <IconButton icon="prev" label="Previous" filled onClick={() => player.previous()} />
        <IconButton icon={state.playing ? 'pause' : 'play'} label={state.playing ? 'Pause' : 'Play'} filled
          className="play" onClick={() => player.toggle()} />
        <IconButton icon="next" label="Next" filled onClick={() => player.next()} />
        <IconButton icon="repeat" label={`Repeat: ${state.repeat}`} active={state.repeat !== 'off'}
          className={state.repeat === 'one' ? 'one' : ''} onClick={() => player.cycleRepeat()} />
      </div>
      {!!upcoming.length && <h3>Up next</h3>}
      {upcoming.map((id, i) => {
        const s = all.find(x => x.id === id)
        return s && <button key={id} className="row-main next" onClick={() => player.jump(state.index + 1 + i)}>
          <Art track={s} /><span><strong>{s.title}</strong><small>{s.artist}</small></span>
        </button>
      })}
    </div>
  )
}

function App() {
  const all = useSyncExternalStore(subscribe, () => songs)
  const state = useSyncExternalStore(player.subscribe, player.snapshot)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('library')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [full, setFull] = useState(false)
  const [sheet, setSheet] = useState<Song | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [toast, setToast] = useState('')
  const [busy, setBusy] = useState('')

  useEffect(() => {
    store.open().then(list => { publish(list); setReady(true) }).catch(e => setError(String(e?.message ?? e)))
  }, [])

  useEffect(() => {
    let timer = 0
    say = text => { setToast(text); clearTimeout(timer); timer = window.setTimeout(() => setToast(''), 6000) }
  }, [])

  async function importFiles(files: File[]) {
    let added = 0, duplicates = 0
    const failed: string[] = []
    for (const [i, file] of files.entries()) {
      setBusy(`Adding ${i + 1} of ${files.length}: ${file.name}`)
      try {
        const song = await store.add(file, songs)
        if (song) { publish([song, ...songs]); added++ } else duplicates++
      } catch (e) {
        failed.push(`${file.name}: ${e instanceof Error ? e.message : e}`)
      }
    }
    setBusy('')
    say([`Added ${plural(added, 'song')}`, duplicates && `skipped ${plural(duplicates, 'duplicate')}`,
      failed.length && `not added: ${failed.slice(0, 3).join('; ')}`].filter(Boolean).join(', '))
  }

  if (error) return <div className="empty"><h2>The library could not be opened</h2><p>{error}</p></div>
  if (!ready) return <div className="empty"><p>Opening your library…</p></div>

  const q = query.trim().toLowerCase()
  const list = all
    .filter(s => tab !== 'favorites' || s.favorite)
    .filter(s => !q || [s.title, s.artist, s.album, s.genre].some(v => v.toLowerCase().includes(q)))
    .sort((a, b) => sort === 'recent' ? b.addedAt - a.addedAt || b.id - a.id : a[sort].localeCompare(b[sort]))
  const ids = list.map(s => s.id)
  const current = all.find(s => s.id === state.queue[state.index])
  const title = TABS.find(t => t[0] === tab)![1]
  const closeSheet = () => { setSheet(null); setConfirming(false) }

  return (
    <>
      <div className="ambient">{current?.art && <img key={current.art} src={store.artUrl(current.art)} alt="" />}</div>
      <main>
        <h1>{title}</h1>
        {tab === 'settings' ? <>
          <p>{plural(all.length, 'song')}, using {(all.reduce((n, s) => n + s.size, 0) / 1048576).toFixed(1)} MB.</p>
          <p className="muted">Songs are copied into this app and stay on this iPhone. Deleting the app deletes them,
            so keep your original files.</p>
          {native && <p className="muted">A free Apple ID install expires after 7 days. Refresh it in AltStore.</p>}
        </> : <>
          {!native && !installed && <p className="hint">Before adding songs, tap Share in Safari, then
            <strong> Add to Home Screen</strong>, and open the app from that icon. Songs added here in the browser
            may not show up there.</p>}
          <input type="search" aria-label="Search" placeholder="Search" value={query} onChange={e => setQuery(e.target.value)} />
          <div className="bar">
            {tab === 'library' && <ImportButton onFiles={importFiles} />}
            {!!list.length && <button className="btn" onClick={() => player.shuffleAll(ids)}><Icon name="shuffle" />Shuffle</button>}
            <select aria-label="Sort by" value={sort} onChange={e => setSort(e.target.value as Sort)}>
              <option value="recent">Recently added</option><option value="title">Title</option><option value="artist">Artist</option>
            </select>
          </div>
          {!list.length && <div className="empty"><Art />
            <p>{q ? 'No results' : tab === 'favorites' ? 'No favorites yet'
              : 'Your vault is empty. Tap Add songs and pick files from the Files app.'}</p></div>}
          {list.map((song, i) => (
            <div key={song.id} className={`song ${current?.id === song.id ? 'current' : ''}`}>
              <button className="row-main" onClick={() => player.playList(ids, i)}>
                <Art track={song} /><span><strong>{song.title}</strong><small>{song.artist}</small></span>
              </button>
              <IconButton icon="more" label={`Options for ${song.title}`} onClick={() => setSheet(song)} />
            </div>
          ))}
        </>}
      </main>

      <div className="dock">
        {current && <div className="mini">
          <button className="row-main" aria-label="Open player" onClick={() => setFull(true)}>
            <Art track={current} /><span><strong>{current.title}</strong><small>{current.artist}</small></span>
          </button>
          <IconButton icon={state.playing ? 'pause' : 'play'} label={state.playing ? 'Pause' : 'Play'} filled
            onClick={() => player.toggle()} />
          <IconButton icon="next" label="Next" filled onClick={() => player.next()} />
        </div>}
        <nav>{TABS.map(([id, label, icon]) =>
          <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            <Icon name={icon} />{label}</button>)}</nav>
      </div>

      {full && <NowPlaying close={() => setFull(false)} />}
      {sheet && <div className="backdrop" onClick={closeSheet}>
        <div className="sheet" onClick={e => e.stopPropagation()}>
          <h3>{sheet.title}</h3>
          {confirming ? <>
            <p className="muted">Delete this song from the app? Your original file is not touched.</p>
            <button className="danger" onClick={() => {
              player.remove([sheet.id])
              store.remove(sheet.id).then(() => publish(songs.filter(s => s.id !== sheet.id)))
                .catch(() => say('Could not delete that song'))
              closeSheet()
            }}>Delete song</button>
          </> : <>
            <button onClick={() => { player.enqueue(sheet.id, true); closeSheet() }}>Play next</button>
            <button onClick={() => { player.enqueue(sheet.id); closeSheet() }}>Add to queue</button>
            <button onClick={() => { favorite(sheet); closeSheet() }}>
              {sheet.favorite ? 'Remove from favorites' : 'Add to favorites'}</button>
            <button className="danger" onClick={() => setConfirming(true)}>Delete</button>
          </>}
          <button onClick={closeSheet}>Cancel</button>
        </div>
      </div>}
      {(busy || toast) && <div className="toast" role="status" onClick={() => setToast('')}>{busy || toast}</div>}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
