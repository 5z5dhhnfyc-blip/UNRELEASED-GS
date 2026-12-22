// Discord Rich Presence over the desktop client's local pipe. No Electron imports.
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { connect, type Socket } from 'node:net'
import type { DiscordSettings, DiscordStatus, NowPlaying } from '../shared/types'

export const PIPES = Array.from({ length: 10 }, (_, i) => `\\\\?\\pipe\\discord-ipc-${i}`)

export function loadSettings(file: string): DiscordSettings {
  const defaults = { enabled: false, clientId: '', showTrack: false }
  try { return { ...defaults, ...JSON.parse(readFileSync(file, 'utf8')) } } catch { return defaults }
}

export function saveSettings(file: string, next: DiscordSettings): DiscordSettings {
  const clean = { enabled: !!next.enabled, clientId: String(next.clientId).trim(), showTrack: !!next.showTrack }
  if (clean.enabled && !/^\d{15,22}$/.test(clean.clientId))
    throw new Error('Enter the Application ID from the Discord Developer Portal (numbers only)')
  writeFileSync(file, JSON.stringify(clean))
  return clean
}

const fit = (text: string) => text.padEnd(2, ' ').slice(0, 128)

export function toActivity(now: NowPlaying | null, showTrack: boolean): object | null {
  if (!now) return null
  const start = Math.round(now.startedAt)
  if (!showTrack) return { type: 2, details: 'Listening to unreleased music' }
  return {
    type: 2, // "Listening to <your application's name>"
    details: fit(now.title),
    state: fit(`by ${now.artist}`),
    timestamps: now.duration > 0 ? { start, end: start + Math.round(now.duration * 1000) } : { start }
  }
}

function frame(op: number, body: object): Buffer {
  const data = Buffer.from(JSON.stringify(body))
  const head = Buffer.alloc(8)
  head.writeInt32LE(op, 0)
  head.writeInt32LE(data.length, 4)
  return Buffer.concat([head, data])
}

export class DiscordPresence {
  status: DiscordStatus = 'off'
  private clientId = ''
  private activity: object | null = null
  private socket: Socket | null = null
  private sent = 'null'
  private lastSend = 0
  private timer: NodeJS.Timeout | null = null

  // Discord limits how often presence may change, hence the gap between sends.
  constructor(private paths = PIPES, private retryMs = 15000, private gapMs = 4000) {}

  configure(clientId: string) {
    if (clientId === this.clientId) return
    this.close()
    this.clientId = clientId
    if (clientId) this.open(0)
  }

  set(activity: object | null) {
    this.activity = activity
    this.flush()
  }

  close() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const socket = this.socket
    this.socket = null
    socket?.destroy() // Discord clears presence when the pipe closes
    this.clientId = ''
    this.status = 'off'
    this.sent = 'null'
  }

  private later(ms: number, run: () => void) {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => { this.timer = null; run() }, ms)
    this.timer.unref()
  }

  private open(index: number) {
    if (!this.clientId) return
    if (index >= this.paths.length) {
      this.status = 'not-running'
      return this.later(this.retryMs, () => this.open(0))
    }
    this.status = 'connecting'
    const socket = connect(this.paths[index])
    let connected = false
    let buffer = Buffer.alloc(0)
    this.socket = socket
    socket.on('connect', () => {
      connected = true
      socket.write(frame(0, { v: 1, client_id: this.clientId }))
    })
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk])
      while (buffer.length >= 8 && buffer.length >= 8 + buffer.readInt32LE(4)) {
        const op = buffer.readInt32LE(0)
        const end = 8 + buffer.readInt32LE(4)
        let body: any = {}
        try { body = JSON.parse(buffer.subarray(8, end).toString()) } catch { /* ignore bad frame */ }
        buffer = buffer.subarray(end)
        if (op === 3) socket.write(frame(4, body))
        else if (op === 2) { this.status = 'rejected'; socket.destroy() }
        else if (body.evt === 'READY') { this.status = 'connected'; this.sent = 'null'; this.flush() }
      }
    })
    socket.on('error', () => {}) // 'close' follows and handles it
    socket.on('close', () => {
      if (this.socket !== socket) return
      this.socket = null
      if (!connected) return this.open(index + 1)
      if (this.status !== 'rejected') { this.status = 'not-running'; this.later(this.retryMs, () => this.open(0)) }
    })
  }

  private flush() {
    if (this.status !== 'connected' || !this.socket) return
    const next = JSON.stringify(this.activity)
    if (next === this.sent) return
    const wait = this.lastSend + this.gapMs - Date.now()
    if (wait > 0) return this.later(wait, () => this.flush())
    this.socket.write(frame(1, {
      cmd: 'SET_ACTIVITY', nonce: randomUUID(),
      args: { pid: process.pid, activity: this.activity ?? undefined }
    }))
    this.sent = next
    this.lastSend = Date.now()
  }
}
