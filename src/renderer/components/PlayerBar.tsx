import { useRef } from 'react'
import { clock, useApp, usePlayer } from '../app-context'
import { Art, IconButton } from './ui'

const fill = (value: number, max: number) =>
  ({ ['--fill' as string]: `${max ? (value / max) * 100 : 0}%` })

export function PlayerBar({ queueOpen, toggleQueue, autoMix, toggleAutoMix }:
  { queueOpen: boolean; toggleQueue(): void; autoMix: boolean; toggleAutoMix(): void }) {
  const { player, byId, act } = useApp()
  const state = usePlayer()
  const track = byId.get(state.queue[state.index])
  const duration = state.duration || track?.duration || 0
  const lastVolume = useRef(0.8)

  const mute = () => {
    if (state.volume) { lastVolume.current = state.volume; player.setVolume(0) }
    else player.setVolume(lastVolume.current)
  }

  return (
    <footer className="player">
      <div className="now">
        {track ? <>
          <Art track={track} />
          <div><strong>{track.title}</strong><span>{track.artist}</span></div>
          <IconButton icon="heart" filled={track.favorite} active={track.favorite}
            label={track.favorite ? 'Remove from favorites' : 'Add to favorites'}
            onClick={() => act(() => window.gs.setFavorite(track.id, !track.favorite))} />
        </> : <span className="muted">Nothing playing</span>}
      </div>
      <div className="transport">
        <div className="row">
          <IconButton icon="shuffle" label="Shuffle" active={state.shuffle} aria-pressed={state.shuffle}
            onClick={() => player.toggleShuffle()} />
          <IconButton icon="prev" label="Previous" filled disabled={!track} onClick={() => player.previous()} />
          <IconButton icon={state.playing ? 'pause' : 'play'} label={state.playing ? 'Pause' : 'Play'} filled
            className="play" disabled={!track} onClick={() => player.toggle()} />
          <IconButton icon="next" label="Next" filled disabled={!track} onClick={() => player.next()} />
          <IconButton icon="repeat" label={`Repeat: ${state.repeat}`} active={state.repeat !== 'off'}
            className={state.repeat === 'one' ? 'one' : ''} onClick={() => player.cycleRepeat()} />
        </div>
        <div className="seek">
          <span>{clock(state.time)}</span>
          <input type="range" aria-label="Seek" min={0} max={duration || 1} step={0.1} disabled={!track}
            value={Math.min(state.time, duration)} style={fill(state.time, duration)}
            onChange={e => player.seek(Number(e.target.value))} />
          <span>{clock(duration)}</span>
        </div>
      </div>
      <div className="extras">
        <IconButton icon="mix" label={autoMix ? 'AutoMix on' : 'AutoMix off'} active={autoMix}
          aria-pressed={autoMix} onClick={toggleAutoMix} />
        <IconButton icon="queue" label="Queue" active={queueOpen} onClick={toggleQueue} />
        <IconButton icon={state.volume ? 'volume' : 'mute'} label={state.volume ? 'Mute' : 'Unmute'} onClick={mute} />
        <input type="range" aria-label="Volume" min={0} max={1} step={0.01} value={state.volume}
          style={fill(state.volume, 1)} onChange={e => player.setVolume(Number(e.target.value))} />
      </div>
    </footer>
  )
}

export function QueuePanel({ close }: { close(): void }) {
  const { player, byId } = useApp()
  const { queue, index } = usePlayer()
  const row = (id: number, i: number) => {
    const t = byId.get(id)
    if (!t) return null
    return (
      <div key={id} className={`q-row ${i === index ? 'current' : ''}`}>
        <button className="q-main" onClick={() => i === index ? player.toggle() : player.jump(i)}>
          <Art track={t} /><div><strong>{t.title}</strong><span>{t.artist}</span></div>
        </button>
        {i > index && <>
          <IconButton icon="up" label="Move up" disabled={i === index + 1} onClick={() => player.move(i, i - 1)} />
          <IconButton icon="down" label="Move down" disabled={i === queue.length - 1} onClick={() => player.move(i, i + 1)} />
          <IconButton icon="close" label="Remove from queue" onClick={() => player.remove([id])} />
        </>}
      </div>
    )
  }
  return (
    <aside className="queue">
      <div className="queue-head"><h2>Queue</h2><IconButton icon="close" label="Close queue" onClick={close} /></div>
      {index < 0 ? <p className="muted">Play a song to start a queue.</p> : <>
        <h3>Now playing</h3>
        {row(queue[index], index)}
        <div className="queue-head">
          <h3>Up next</h3>
          {queue.length > index + 1 && <button className="link" onClick={() => player.clearUpcoming()}>Clear</button>}
        </div>
        {queue.slice(index + 1).map((id, i) => row(id, index + 1 + i))}
        {queue.length === index + 1 && <p className="muted">Nothing queued after this.</p>}
      </>}
    </aside>
  )
}
