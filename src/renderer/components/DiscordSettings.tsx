import { useEffect, useState } from 'react'
import type { DiscordSettings as Settings, DiscordStatus } from '../../shared/types'
import { useApp } from '../app-context'

const STATUS: Record<DiscordStatus, string> = {
  off: 'Off', connecting: 'Connecting…', connected: 'Connected to Discord',
  'not-running': 'Discord is not running. Retrying automatically.',
  rejected: 'Discord rejected that Application ID.'
}

export function DiscordSettings() {
  const { act } = useApp()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [status, setStatus] = useState<DiscordStatus>('off')

  useEffect(() => {
    const refresh = () => window.gs.getDiscord().then(d => {
      setStatus(d.status)
      setSettings(current => current ?? d.settings)
    }).catch(() => {})
    refresh()
    const timer = setInterval(refresh, 2000)
    return () => clearInterval(timer)
  }, [])

  if (!settings) return null
  const change = (patch: Partial<Settings>) => setSettings({ ...settings, ...patch })

  return (
    <section className="panel">
      <h2>Discord status</h2>
      <p className="muted">Shows “Listening to UNRELEASED GS” on your profile while a song plays.
        Requires the Discord desktop app.</p>
      <form className="fields" onSubmit={e => {
        e.preventDefault()
        act(() => window.gs.setDiscord(settings), 'Discord settings saved')
      }}>
        <label><input type="checkbox" checked={settings.enabled}
          onChange={e => change({ enabled: e.target.checked })} />Show on my Discord profile</label>
        <label><input type="checkbox" checked={settings.showTrack}
          onChange={e => change({ showTrack: e.target.checked })} />Include song title and artist (visible to others)</label>
        <input type="text" aria-label="Discord Application ID" placeholder="Discord Application ID"
          inputMode="numeric" value={settings.clientId} onChange={e => change({ clientId: e.target.value })} />
        <div className="row">
          <button className="btn primary" type="submit">Save</button>
          <span className="muted">{STATUS[status]}</span>
        </div>
      </form>
    </section>
  )
}
