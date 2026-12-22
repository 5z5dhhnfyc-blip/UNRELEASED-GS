import type { ReactNode } from 'react'
import type { Playlist, Track } from '../../shared/types'
import { albumKey, albumOrder, clock, groupBy, plural, useApp } from '../app-context'
import { DiscordSettings } from '../components/DiscordSettings'
import { TrackList } from '../components/TrackList'
import { Art, Empty, Icon, ImportButtons } from '../components/ui'

const artOf = (tracks: Track[]) => tracks.find(t => t.art) ?? tracks[0]

function Card({ title, subtitle, track, round, onOpen, onPlay }:
  { title: string; subtitle: string; track?: Track; round?: boolean; onOpen(): void; onPlay?: () => void }) {
  return (
    <div className="card">
      <button className="card-main" onClick={onOpen}>
        <Art track={track} round={round} /><strong>{title}</strong><span>{subtitle}</span>
      </button>
      {onPlay && <button className="card-play" aria-label={`Play ${title}`} onClick={onPlay}>
        <Icon name="play" filled /></button>}
    </div>
  )
}

function Header({ title, tracks, children, kicker }:
  { title: string; tracks?: Track[]; children?: ReactNode; kicker?: string }) {
  const { player } = useApp()
  const total = tracks?.reduce((n, t) => n + t.duration, 0) ?? 0
  return (
    <header className="page-head">
      {kicker && <span className="muted">{kicker}</span>}
      <h1>{title}</h1>
      {tracks && <span className="muted">{plural(tracks.length, 'song')}{total > 0 && `, ${clock(total)}`}</span>}
      <div className="row">
        {!!tracks?.length && <>
          <button className="btn primary" onClick={() => player.playList(tracks.map(t => t.id))}>
            <Icon name="play" filled />Play</button>
          <button className="btn" onClick={() => player.shuffleAll(tracks.map(t => t.id))}>
            <Icon name="shuffle" />Shuffle</button>
        </>}
        {children}
      </div>
    </header>
  )
}

function SongCards({ tracks }: { tracks: Track[] }) {
  const { player } = useApp()
  const play = (i: number) => player.playList(tracks.map(t => t.id), i)
  return <div className="grid">{tracks.map((t, i) =>
    <Card key={t.id} title={t.title} subtitle={t.artist} track={t} onOpen={() => play(i)} onPlay={() => play(i)} />)}</div>
}

export function Home() {
  const { tracks } = useApp()
  if (!tracks.length) return (
    <Empty title="Your vault is empty">
      <p>Drop songs or folders anywhere in this window. They are copied into your library and stay on this PC.</p>
      <ImportButtons />
    </Empty>
  )
  const played = tracks.filter(t => t.lastPlayed).sort((a, b) => b.lastPlayed! - a.lastPlayed!).slice(0, 12)
  return (
    <>
      <Header title="Home" tracks={tracks} />
      <h2>Recently added</h2>
      <SongCards tracks={tracks.slice(0, 12)} />
      <h2>Recently played</h2>
      {played.length ? <SongCards tracks={played} /> : <p className="muted">Songs you play will show up here.</p>}
    </>
  )
}

export function SongPage({ title, tracks, empty }: { title: string; tracks: Track[]; empty: string }) {
  return (
    <>
      <Header title={title} tracks={tracks} />
      {tracks.length ? <TrackList tracks={tracks} /> : <Empty title={empty} />}
    </>
  )
}

export function Albums() {
  const { tracks, go, player } = useApp()
  const albums = groupBy(tracks, albumKey)
  return (
    <>
      <Header title="Albums" />
      {!albums.length && <Empty title="No albums yet"><ImportButtons /></Empty>}
      <div className="grid">{albums.map(([key, list]) =>
        <Card key={key} title={list[0].album} track={artOf(list)}
          subtitle={list[0].album === 'Unsorted' ? plural(list.length, 'song') : list[0].artist}
          onOpen={() => go({ name: 'album', key })}
          onPlay={() => player.playList([...list].sort(albumOrder).map(t => t.id))} />)}</div>
    </>
  )
}

export function Artists() {
  const { tracks, go, player } = useApp()
  const artists = groupBy(tracks, t => t.artist)
  return (
    <>
      <Header title="Artists" />
      {!artists.length && <Empty title="No artists yet"><ImportButtons /></Empty>}
      <div className="grid">{artists.map(([name, list]) =>
        <Card key={name} round title={name} subtitle={plural(list.length, 'song')} track={artOf(list)}
          onOpen={() => go({ name: 'artist', key: name })} onPlay={() => player.playList(list.map(t => t.id))} />)}</div>
    </>
  )
}

export function Group({ kind, groupKey }: { kind: 'album' | 'artist'; groupKey: string }) {
  const { tracks } = useApp()
  const list = tracks.filter(t => (kind === 'album' ? albumKey(t) : t.artist) === groupKey).sort(albumOrder)
  if (!list.length) return <Empty title={`This ${kind} has no songs`} />
  return (
    <>
      <Header kicker={kind === 'album' ? 'Album' : 'Artist'}
        title={kind === 'album' ? list[0].album : list[0].artist} tracks={list} />
      <TrackList tracks={list} />
    </>
  )
}

function PlaylistCard({ playlist }: { playlist: Playlist }) {
  const { byId, go, player } = useApp()
  const list = playlist.trackIds.map(id => byId.get(id)).filter((t): t is Track => !!t)
  return <Card title={playlist.name} subtitle={plural(list.length, 'song')} track={artOf(list)}
    onOpen={() => go({ name: 'playlist', id: playlist.id })}
    onPlay={list.length ? () => player.playList(playlist.trackIds) : undefined} />
}

export function Playlists({ create }: { create(): void }) {
  const { playlists } = useApp()
  return (
    <>
      <Header title="Playlists">
        <button className="btn primary" onClick={create}><Icon name="plus" />New playlist</button>
      </Header>
      {!playlists.length && <Empty title="No playlists yet"><p>Create one, then add songs from their ⋯ menu.</p></Empty>}
      <div className="grid">{playlists.map(p => <PlaylistCard key={p.id} playlist={p} />)}</div>
    </>
  )
}

export function PlaylistPage({ id }: { id: number }) {
  const { playlists, byId, act, askName, confirm, go } = useApp()
  const playlist = playlists.find(p => p.id === id)
  if (!playlist) return <Empty title="Playlist not found" />
  const list = playlist.trackIds.map(t => byId.get(t)).filter((t): t is Track => !!t)
  return (
    <>
      <Header kicker="Playlist" title={playlist.name} tracks={list}>
        <button className="btn" onClick={() => askName('Rename playlist', playlist.name,
          name => act(() => window.gs.renamePlaylist(id, name)))}>Rename</button>
        <button className="btn" onClick={() => confirm('Delete playlist?',
          `“${playlist.name}” will be deleted. Its songs stay in your library.`, 'Delete',
          () => { go({ name: 'playlists' }); act(() => window.gs.deletePlaylist(id), 'Playlist deleted') })}>Delete</button>
      </Header>
      {list.length ? <TrackList tracks={list} playlistId={id} />
        : <Empty title="This playlist is empty"><p>Open any song’s ⋯ menu and choose “Add to {playlist.name}”.</p></Empty>}
    </>
  )
}

export function SearchResults({ query }: { query: string }) {
  const { tracks, playlists, go } = useApp()
  const q = query.toLocaleLowerCase()
  const has = (s: string) => s.toLocaleLowerCase().includes(q)
  const songs = tracks.filter(t => [t.title, t.artist, t.album, t.genre].some(has))
  const artists = groupBy(tracks.filter(t => has(t.artist)), t => t.artist)
  const albums = groupBy(tracks.filter(t => has(t.album)), albumKey)
  const lists = playlists.filter(p => has(p.name))
  const genres = [...new Set(tracks.map(t => t.genre).filter(g => g && has(g)))]
  if (!songs.length && !lists.length) return <Empty title={`No results for “${query}”`} />
  return (
    <>
      <Header title={`Results for “${query}”`} />
      {!!artists.length && <><h2>Artists</h2><div className="grid">{artists.map(([name, l]) =>
        <Card key={name} round title={name} subtitle="Artist" track={artOf(l)}
          onOpen={() => go({ name: 'artist', key: name })} />)}</div></>}
      {!!albums.length && <><h2>Albums</h2><div className="grid">{albums.map(([key, l]) =>
        <Card key={key} title={l[0].album} subtitle={l[0].artist} track={artOf(l)}
          onOpen={() => go({ name: 'album', key })} />)}</div></>}
      {!!lists.length && <><h2>Playlists</h2><div className="grid">{lists.map(p => <PlaylistCard key={p.id} playlist={p} />)}</div></>}
      {!!genres.length && <p className="muted">Matching genres: {genres.join(', ')}</p>}
      {!!songs.length && <><h2>Songs</h2><TrackList tracks={songs} /></>}
    </>
  )
}

export function Settings() {
  const { tracks, playlists } = useApp()
  const bytes = tracks.reduce((n, t) => n + t.size, 0)
  return (
    <>
      <Header title="Settings" />
      <section className="panel">
        <h2>Storage</h2>
        <p>{plural(tracks.length, 'song')} and {plural(playlists.length, 'playlist')}, using {(bytes / 1048576).toFixed(1)} MB.</p>
        <p className="muted">Imported songs are copied into the app’s data folder. Your original files are never changed or deleted.</p>
        <button className="btn" onClick={() => window.gs.openDataFolder()}><Icon name="folder" />Open data folder</button>
      </section>
      <DiscordSettings />
      <section className="panel">
        <h2>Keyboard</h2>
        <dl>
          <dt>Space</dt><dd>Play or pause</dd>
          <dt>Ctrl + → / ←</dt><dd>Next or previous song</dd>
          <dt>Ctrl + F</dt><dd>Search</dd>
          <dt>Media keys</dt><dd>Play, pause, next, previous</dd>
        </dl>
      </section>
    </>
  )
}
