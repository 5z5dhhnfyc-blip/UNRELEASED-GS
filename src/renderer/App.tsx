import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { LibraryState, Track } from '../shared/types'
import { getAnalysis, prepare } from './analyzer'
import { planMix } from './automix'
import { Mixer } from './mixer'
import { albumKey, Context, plural, type AppContext, type MenuItem, type Page } from './app-context'
import { Ambient } from './components/Ambient'
import { ContextMenu, Dialog, ImportStatus, Toasts, type DialogSpec, type Toast } from './components/overlays'
import { PlayerBar, QueuePanel } from './components/PlayerBar'
import { Icon, IconButton, ImportButtons, type IconName } from './components/ui'
import { Player } from './player'
import * as V from './views/views'

const NAV: [Page['name'] & string, string, IconName][] = [
  ['home', 'Home', 'home'], ['library', 'Your Library', 'library'], ['albums', 'Albums', 'album'],
  ['artists', 'Artists', 'artist'], ['playlists', 'Playlists', 'playlist'],
  ['recent', 'Recently Added', 'clock'], ['favorites', 'Favorites', 'heart'], ['settings', 'Settings', 'settings']
]

export function App() {
  const [library, setLibrary] = useState<LibraryState | null>(null)
  const [loadError, setLoadError] = useState('')
  const [page, setPage] = useState<Page>({ name: 'home' })
  const [query, setQuery] = useState('')
  const [queueOpen, setQueueOpen] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  const [dialog, setDialog] = useState<DialogSpec | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [dragging, setDragging] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const tracksRef = useRef<Track[]>([])
  const toastId = useRef(0)

  const notify = useCallback((text: string, error = false) => {
    const id = ++toastId.current
    setToasts(t => [...t.slice(-3), { id, text, error }])
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), error ? 9000 : 4000)
  }, [])
  const fail = useCallback((e: unknown) =>
    notify(String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), true), [notify])

  const reload = useCallback(async () => {
    const state = await window.gs.getState()
    tracksRef.current = state.tracks
    setLibrary(state)
  }, [])

  const [player] = useState(() => {
    let volume = 0.8
    try { volume = Number(localStorage.getItem('volume') ?? 0.8) } catch { /* storage unavailable */ }
    return new Player(new Mixer([new Audio(), new Audio()]), id => window.gs.trackUrl(id), {
      onStart: id => { window.gs.markPlayed(id).then(reload).catch(fail) },
      onError: id => notify(`Could not play “${tracksRef.current.find(t => t.id === id)?.title ?? 'song'}”. The file may be missing or damaged.`, true)
    }, volume)
  })

  useEffect(() => { reload().catch(e => setLoadError(String(e))) }, [reload])

  useEffect(() => player.subscribe(() => {
    try { localStorage.setItem('volume', String(player.state.volume)) } catch { /* ignore */ }
  }), [player])

  const [autoMix, setAutoMix] = useState(() => {
    try { return localStorage.getItem('automix') === 'on' } catch { return false }
  })
  const toggleAutoMix = () => {
    setAutoMix(!autoMix)
    try { localStorage.setItem('automix', autoMix ? 'off' : 'on') } catch { /* ignore */ }
    notify(autoMix ? 'AutoMix off' : 'AutoMix on. Songs will blend into each other.')
  }
  useEffect(() => {
    if (!autoMix) return
    const timer = setInterval(() => {
      const from = player.currentId, to = player.upcomingId
      if (from === null || to === null) return
      prepare(from)
      prepare(to)
      player.checkMix((a, b) => {
        const out = getAnalysis(a), next = getAnalysis(b)
        const x = tracksRef.current.find(t => t.id === a), y = tracksRef.current.find(t => t.id === b)
        // Songs that run in order on one album keep their own transitions.
        const inOrder = x && y && x.album !== 'Unsorted' && x.album === y.album &&
          x.trackNo != null && y.trackNo === x.trackNo + 1
        return out && next && !inOrder ? planMix(out, next) : null
      })
    }, 50)
    return () => clearInterval(timer)
  }, [autoMix, player])

  // Tell the main process what is playing, for Discord. Also resends after a seek.
  useEffect(() => {
    let lastId: number | null = null
    let lastStart = 0
    return player.subscribe(() => {
      const track = player.state.playing ? tracksRef.current.find(t => t.id === player.currentId) : undefined
      const id = track?.id ?? null
      const startedAt = track ? Date.now() - player.state.time * 1000 : 0
      if (id === lastId && Math.abs(startedAt - lastStart) < 3000) return
      lastId = id
      lastStart = startedAt
      window.gs.setNowPlaying(track ? {
        title: track.title, artist: track.artist, startedAt,
        duration: player.state.duration || track.duration
      } : null).catch(() => {})
    })
  }, [player])

  // Windows media keys and the system media overlay.
  useEffect(() => {
    const media = navigator.mediaSession
    if (!media) return
    media.setActionHandler('play', () => player.resume())
    media.setActionHandler('pause', () => player.pause())
    media.setActionHandler('nexttrack', () => player.next())
    media.setActionHandler('previoustrack', () => player.previous())
    let shown: Track | undefined
    return player.subscribe(() => {
      const track = tracksRef.current.find(t => t.id === player.currentId)
      media.playbackState = player.state.playing ? 'playing' : track ? 'paused' : 'none'
      if (track && track.id !== shown?.id) {
        media.metadata = new MediaMetadata({ title: track.title, artist: track.artist, album: track.album })
      }
      shown = track
    })
  }, [player])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      const typing = target.matches('input:not([type=range]), textarea')
      if (e.key === 'Escape') { setMenu(null); setDialog(null) }
      else if (e.ctrlKey && e.key.toLowerCase() === 'f') { e.preventDefault(); search.current?.focus() }
      else if (typing) return
      else if (e.code === 'Space' && !target.matches('button')) { e.preventDefault(); player.toggle() }
      else if (e.ctrlKey && e.key === 'ArrowRight') { e.preventDefault(); player.next() }
      else if (e.ctrlKey && e.key === 'ArrowLeft') { e.preventDefault(); player.previous() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [player])

  const runImport = useCallback(async (paths: string[]) => {
    if (!paths.length) return
    try {
      const { added, duplicates, failed } = await window.gs.importPaths(paths)
      await reload()
      const parts = [`Added ${plural(added, 'song')}`]
      if (duplicates) parts.push(`skipped ${plural(duplicates, 'duplicate')}`)
      if (added || duplicates || !failed.length) notify(parts.join(', '))
      if (failed.length) notify(`${plural(failed.length, 'file')} not imported. ` +
        failed.slice(0, 3).map(f => `${f.name}: ${f.reason}`).join('; '), true)
    } catch (e) { fail(e) }
  }, [reload, notify, fail])

  const go = useCallback((next: Page) => { setPage(next); setQuery('') }, [])

  const context = useMemo<AppContext | null>(() => {
    if (!library) return null
    const byId = new Map(library.tracks.map(t => [t.id, t]))
    const act: AppContext['act'] = async (change, success) => {
      try { await change(); await reload(); if (success) notify(success) } catch (e) { fail(e) }
    }
    const askName: AppContext['askName'] = (title, initial, onSubmit) =>
      setDialog({ title, initial, action: 'Save', onSubmit })
    const confirm: AppContext['confirm'] = (title, message, action, onConfirm) =>
      setDialog({ title, message, action, onSubmit: onConfirm })
    const openMenu: AppContext['openMenu'] = (x, y, items) => setMenu({ x, y, items })

    const trackMenu: AppContext['trackMenu'] = (x, y, track, playlistId) => openMenu(x, y, [
      { label: 'Play next', run: () => player.enqueue(track.id, true) },
      { label: 'Add to queue', run: () => player.enqueue(track.id) },
      ...library.playlists.filter(p => p.id !== playlistId).map(p => ({
        label: `Add to ${p.name}`,
        run: () => { act(async () => {
          const added = await window.gs.addToPlaylist(p.id, [track.id])
          notify(added ? `Added to ${p.name}` : `Already in ${p.name}`)
        }) }
      })),
      { label: 'Add to new playlist…', run: () => askName('New playlist', 'My playlist', name => act(async () => {
          await window.gs.addToPlaylist(await window.gs.createPlaylist(name), [track.id])
        }, `Added to ${name}`)) },
      ...(playlistId ? [{ label: 'Remove from this playlist',
        run: () => { act(() => window.gs.removeFromPlaylist(playlistId, track.id)) } }] : []),
      { label: 'Go to album', run: () => go({ name: 'album', key: albumKey(track) }) },
      { label: 'Go to artist', run: () => go({ name: 'artist', key: track.artist }) },
      { label: 'File information', run: () => setDialog({
          title: track.title, action: 'Done', onSubmit: () => {},
          message: [
            `Original file: ${track.originalName}`,
            `Format: ${track.codec}`,
            track.sampleRate ? `Sample rate: ${track.sampleRate / 1000} kHz` : '',
            track.bitDepth ? `Bit depth: ${track.bitDepth}-bit` : '',
            track.bitrate ? `Bitrate: ${Math.round(track.bitrate / 1000)} kbps` : '',
            track.channels ? `Channels: ${track.channels}` : '',
            `Size: ${(track.size / 1048576).toFixed(1)} MB`
          ].filter(Boolean).join('\n')
        }) },
      { label: 'Show in Explorer', run: () => { window.gs.showTrackFile(track.id).catch(fail) } },
      { label: 'Remove from library', danger: true, run: () => confirm('Remove song?',
          `“${track.title}” and the app’s copy of it will be deleted. The file you imported it from is not touched.`,
          'Remove', () => {
            player.remove([track.id])
            act(() => window.gs.removeTracks([track.id]), 'Song removed')
          }) }
    ])

    return {
      ...library, byId, player, go, act, openMenu, trackMenu, askName, confirm,
      importFrom: source => {
        (source === 'files' ? window.gs.pickFiles() : window.gs.pickFolder()).then(runImport).catch(fail)
      }
    }
  }, [library, player, go, reload, notify, fail, runImport])

  if (!context) return (
    <div className="boot">
      {loadError ? <><h2>The library could not be opened</h2><p>{loadError}</p>
        <button className="btn" onClick={() => location.reload()}>Try again</button></>
        : <><div className="spinner" /><p>Opening your library…</p></>}
    </div>
  )

  const newPlaylist = () => context.askName('New playlist', 'My playlist', name => context.act(async () => {
    go({ name: 'playlist', id: await window.gs.createPlaylist(name) })
  }))
  const section = page.name === 'album' ? 'albums' : page.name === 'artist' ? 'artists'
    : page.name === 'playlist' ? 'playlists' : page.name

  const view = () => {
    if (query.trim()) return <V.SearchResults query={query.trim()} />
    switch (page.name) {
      case 'home': return <V.Home />
      case 'library': return <V.SongPage key="lib" title="Your Library" empty="No songs yet"
        tracks={[...context.tracks].sort((a, b) => a.title.localeCompare(b.title))} />
      case 'recent': return <V.SongPage key="recent" title="Recently Added" empty="Nothing added yet" tracks={context.tracks} />
      case 'favorites': return <V.SongPage key="fav" title="Favorites" empty="No favorites yet"
        tracks={context.tracks.filter(t => t.favorite)} />
      case 'albums': return <V.Albums />
      case 'artists': return <V.Artists />
      case 'playlists': return <V.Playlists create={newPlaylist} />
      case 'settings': return <V.Settings />
      case 'playlist': return <V.PlaylistPage key={page.id} id={page.id} />
      case 'album':
      case 'artist': return <V.Group key={page.key} kind={page.name} groupKey={page.key} />
    }
  }

  const isFileDrag = (e: React.DragEvent) => e.dataTransfer.types.includes('Files')

  return (
    <Context.Provider value={context}>
      <div className={`app ${queueOpen ? 'with-queue' : ''}`}
        onDragOver={e => { if (isFileDrag(e)) { e.preventDefault(); setDragging(true) } }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }}
        onDrop={e => {
          e.preventDefault()
          setDragging(false)
          runImport([...e.dataTransfer.files].map(f => window.gs.pathForFile(f)).filter(Boolean))
        }}>
        <Ambient />
        <nav className="sidebar">
          <div className="brand">UNRELEASED<b>GS</b></div>
          {NAV.map(([name, label, icon]) => (
            <button key={name} className={!query && section === name ? 'active' : ''}
              onClick={() => go({ name } as Page)}><Icon name={icon} /><span>{label}</span></button>
          ))}
          <div className="side-lists">
            <div className="side-head"><span>Your playlists</span>
              <IconButton icon="plus" label="New playlist" onClick={newPlaylist} /></div>
            {context.playlists.map(p => (
              <button key={p.id} className={page.name === 'playlist' && page.id === p.id && !query ? 'active' : ''}
                onClick={() => go({ name: 'playlist', id: p.id })}><span>{p.name}</span></button>
            ))}
          </div>
        </nav>

        <div className="content">
          <div className="topbar">
            <label className="search">
              <Icon name="search" />
              <input ref={search} type="search" aria-label="Search" value={query}
                placeholder="Search songs, artists, albums, playlists, genres"
                onChange={e => setQuery(e.target.value)} />
            </label>
            <ImportButtons />
          </div>
          <main>{view()}</main>
        </div>

        {queueOpen && <QueuePanel close={() => setQueueOpen(false)} />}
        <PlayerBar autoMix={autoMix} toggleAutoMix={toggleAutoMix} queueOpen={queueOpen} toggleQueue={() => setQueueOpen(o => !o)} />
        {dragging && <div className="drop-veil">Drop to add to your library</div>}
        <ImportStatus />
        {menu && <ContextMenu {...menu} close={() => setMenu(null)} />}
        {dialog && <Dialog key={dialog.title} spec={dialog} close={() => setDialog(null)} />}
        <Toasts toasts={toasts} dismiss={id => setToasts(t => t.filter(x => x.id !== id))} />
      </div>
    </Context.Provider>
  )
}
