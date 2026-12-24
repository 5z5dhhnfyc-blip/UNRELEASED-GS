import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { Track } from '../../shared/types'
import { useApp } from '../app-context'

const paths = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  library: 'M5 4v16M10 4v16M14.5 4.5l5 15',
  album: 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 7a2 2 0 100 4 2 2 0 000-4z',
  artist: 'M12 4a4 4 0 100 8 4 4 0 000-8zM5 20c.8-4 3.5-5.5 7-5.5s6.2 1.500 7 5.5',
  playlist: 'M4 6h12M4 11h12M4 16h7M18 12v7a2 2 0 11-2-2h2',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 4v5l3 2',
  heart: 'M12 20S4 15 4 9.500A4.200 4.200 0 0112 7a4.200 4.200 0 018 2.500C20 15 12 20 12 20z',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  search: 'M10.500 4a6.500 6.500 0 100 13 6.500 6.500 0 000-13zM15.500 15.500L20 20',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8 5v14M16 5v14',
  next: 'M6 6l9 6-9 6zM18 6v12',
  prev: 'M18 6l-9 6 9 6zM6 6v12',
  shuffle: 'M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3-1.500 4-3M13 10c1-1.500 2-3 4-3h3M17 4l3 3-3 3M17 14l3 3-3 3',
  repeat: 'M17 3l3 3-3 3M20 6H8a4 4 0 00-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 004-4v-1',
  volume: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M18.500 6.500a8 8 0 010 11',
  mute: 'M4 9v6h4l5 4V5L8 9zM16.500 9.500l5 5M21.500 9.500l-5 5',
  queue: 'M4 6h16M4 12h16M4 18h9',
  mix: 'M3 7c8 0 10 10 18 10M3 17c8 0 10-10 18-10',
  plus: 'M12 5v14M5 12h14',
  folder: 'M3 6h6l2 2h10v11H3z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  close: 'M6 6l12 12M18 6L6 18',
  up: 'M6 14l6-6 6 6',
  down: 'M6 10l6 6 6-6'
}
export type IconName = keyof typeof paths

export const Icon = ({ name, filled }: { name: IconName; filled?: boolean }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor" strokeWidth={name === 'more' ? 3 : 1.7} strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
)

export const IconButton = ({ icon, label, active, filled, className = '', ...rest }:
  { icon: IconName; label: string; active?: boolean; filled?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button {...rest} className={`icon-btn ${active ? 'active' : ''} ${className}`} aria-label={label} title={label}>
    <Icon name={icon} filled={filled} />
  </button>
)

/** Embedded artwork, or a numbered "white label" sleeve for untagged files. */
export function Art({ track, round }: { track?: Track; round?: boolean }) {
  return (
    <div className={`art ${round ? 'round' : ''}`}>
      {track?.art
        ? <img src={window.gs.artUrl(track.art)} alt="" draggable={false} />
        : <svg viewBox="0 0 100 100" style={{ ['--hue' as string]: 245 + ((track?.id ?? 0) * 17) % 55 }}>
            <rect width="100" height="100" className="sleeve" />
            {[34, 29, 24].map(r => <circle key={r} cx="50" cy="50" r={r} className="groove" />)}
            <circle cx="50" cy="50" r="15" className="label" />
            <circle cx="50" cy="50" r="2.500" className="hole" />
            {track && <text x="8" y="93">GS-{String(track.id).padStart(3, '0')}</text>}
          </svg>}
    </div>
  )
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="empty">
    <Art />
    <h2>{title}</h2>
    <div>{children}</div>
  </div>
)

export function ImportButtons() {
  const { importFrom } = useApp()
  return (
    <div className="row">
      <button className="btn primary" onClick={() => importFrom('files')}><Icon name="plus" />Add files</button>
      <button className="btn" onClick={() => importFrom('folder')}><Icon name="folder" />Add folder</button>
    </div>
  )
}
