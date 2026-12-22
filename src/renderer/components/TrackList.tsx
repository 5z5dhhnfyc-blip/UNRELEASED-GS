import { useState } from 'react'
import type { Track } from '../../shared/types'
import { clock, useApp, usePlayer } from '../app-context'
import { Art, Icon, IconButton } from './ui'

type Sort = 'none' | 'title' | 'artist' | 'album' | 'addedAt'

export function TrackList({ tracks, playlistId, sortable = true }:
  { tracks: Track[]; playlistId?: number; sortable?: boolean }) {
  const { player, act, trackMenu } = useApp()
  const { queue, index, playing } = usePlayer()
  const [sort, setSort] = useState<{ by: Sort; dir: 1 | -1 }>({ by: 'none', dir: 1 })

  const rows = sort.by === 'none' ? tracks : [...tracks].sort((a, b) => sort.dir *
    (sort.by === 'addedAt' ? a.addedAt - b.addedAt || a.id - b.id : a[sort.by].localeCompare(b[sort.by])))

  const header = (by: Sort, label: string) => sortable
    ? <button onClick={() => setSort(s => ({ by, dir: s.by === by && s.dir === 1 ? -1 : 1 }))}>
        {label}{sort.by === by && <Icon name={sort.dir === 1 ? 'up' : 'down'} />}
      </button>
    : <span>{label}</span>

  return (
    <div className="tracks">
      <div className="track head">
        <span>#</span>{header('title', 'Title')}{header('artist', 'Artist')}
        {header('album', 'Album')}{header('addedAt', 'Added')}<span /><span>Time</span><span />
      </div>
      {rows.map((track, i) => {
        const current = queue[index] === track.id
        const play = () => current ? player.toggle() : player.playList(rows.map(t => t.id), i)
        return (
          <div key={track.id} className={`track ${current ? 'current' : ''}`} onDoubleClick={play}
            onContextMenu={e => { e.preventDefault(); trackMenu(e.clientX, e.clientY, track, playlistId) }}>
            <button className="num" aria-label={`${current && playing ? 'Pause' : 'Play'} ${track.title}`} onClick={play}>
              <span>{i + 1}</span><Icon name={current && playing ? 'pause' : 'play'} filled={!(current && playing)} />
            </button>
            <div className="title-cell"><Art track={track} /><span>{track.title}</span></div>
            <span>{track.artist}</span>
            <span>{track.album}</span>
            <span>{new Date(track.addedAt).toLocaleDateString()}</span>
            <IconButton icon="heart" filled={track.favorite} active={track.favorite}
              label={track.favorite ? 'Remove from favorites' : 'Add to favorites'}
              onClick={() => act(() => window.gs.setFavorite(track.id, !track.favorite))} />
            <span className="time">{clock(track.duration)}</span>
            <IconButton icon="more" label={`More options for ${track.title}`}
              onClick={e => trackMenu(e.clientX, e.clientY, track, playlistId)} />
          </div>
        )
      })}
    </div>
  )
}
