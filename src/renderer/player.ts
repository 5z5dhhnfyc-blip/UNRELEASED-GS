// Playback engine. Lives outside React so music keeps playing across page changes.
import type { MixPlan } from './automix'

export type Repeat = 'off' | 'all' | 'one'

export interface AudioLike {
  src: string; currentTime: number; duration: number; volume: number
  play(): Promise<void>; pause(): void; load(): void
  removeAttribute(name: string): void
  addEventListener(type: string, listener: () => void): void
  crossfade?(url: string, plan: MixPlan): void
}

export interface PlayerState {
  queue: number[]; index: number; playing: boolean; time: number; duration: number
  volume: number; shuffle: boolean; repeat: Repeat
}

export class Player {
  private listeners = new Set<() => void>()
  private unshuffled: number[] = []
  private failures = 0
  state: PlayerState

  constructor(
    private audio: AudioLike,
    private urlFor: (id: number) => string,
    private hooks: { onStart(id: number): void; onError(id: number): void },
    volume = 0.8,
    private random = Math.random
  ) {
    this.state = { queue: [], index: -1, playing: false, time: 0, duration: 0, volume, shuffle: false, repeat: 'off' }
    audio.volume = volume
    audio.addEventListener('timeupdate', () => this.set({ time: audio.currentTime }))
    audio.addEventListener('durationchange', () => this.set({ duration: Number.isFinite(audio.duration) ? audio.duration : 0 }))
    audio.addEventListener('play', () => this.set({ playing: true }))
    audio.addEventListener('pause', () => this.set({ playing: false }))
    audio.addEventListener('playing', () => { this.failures = 0 })
    audio.addEventListener('ended', () => this.ended())
    audio.addEventListener('error', () => this.failed())
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  snapshot = () => this.state
  get currentId(): number | null { return this.state.queue[this.state.index] ?? null }

  private set(patch: Partial<PlayerState>) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach(l => l())
  }

  private shuffled(ids: number[]) {
    const out = [...ids]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }

  private load(index: number, autoplay = true) {
    const id = this.state.queue[index]
    if (id === undefined) return this.stop()
    this.set({ index, time: 0, duration: 0 })
    this.audio.src = this.urlFor(id)
    if (autoplay) { this.start(); this.hooks.onStart(id) }
  }

  private start() {
    // Rejections from interrupted loads are normal; real failures raise 'error'.
    this.audio.play().catch(() => this.set({ playing: false }))
  }

  private stop() {
    this.audio.pause()
    this.audio.removeAttribute('src')
    this.audio.load()
    this.unshuffled = []
    this.set({ queue: [], index: -1, playing: false, time: 0, duration: 0 })
  }

  playList(ids: number[], startAt = 0) {
    if (!ids.length) return
    this.failures = 0
    this.unshuffled = [...ids]
    let queue = [...ids], index = startAt
    if (this.state.shuffle) {
      queue = [ids[startAt], ...this.shuffled(ids.filter((_, i) => i !== startAt))]
      index = 0
    }
    this.set({ queue })
    this.load(index)
  }

  shuffleAll(ids: number[]) {
    if (!ids.length) return
    this.set({ shuffle: true })
    this.playList(ids, Math.floor(this.random() * ids.length))
  }

  toggle() {
    if (this.currentId === null) return
    if (this.state.playing) this.audio.pause()
    else this.start()
  }

  pause() { this.audio.pause() }
  resume() { if (this.currentId !== null) this.start() }

  next() {
    const { index, queue, repeat } = this.state
    if (index + 1 < queue.length) this.load(index + 1)
    else if (repeat === 'all' && queue.length) this.load(0)
  }

  previous() {
    const { index, queue, repeat } = this.state
    if (this.audio.currentTime > 3) this.seek(0)
    else if (index > 0) this.load(index - 1)
    else if (repeat === 'all' && queue.length) this.load(queue.length - 1)
    else this.seek(0)
  }

  /** The song that would follow the current one on its own. */
  get upcomingId(): number | null {
    const { queue, index, repeat } = this.state
    if (index < 0 || repeat === 'one') return null
    return queue[index + 1] ?? (repeat === 'all' && queue.length > 1 ? queue[0] : null)
  }

  /** Call often while AutoMix is on. Begins the blend once the planned point is reached. */
  checkMix(planFor: (from: number, to: number) => MixPlan | null) {
    const from = this.currentId, to = this.upcomingId
    if (!this.state.playing || from === null || to === null || !this.audio.crossfade) return
    const plan = planFor(from, to)
    // Seeking past the blend point plays the ending normally.
    if (!plan || this.audio.currentTime < plan.startAt || this.audio.currentTime > plan.startAt + 1) return
    // The timer fires a little late, so start the next song that much further in.
    const inAt = plan.inAt + (this.audio.currentTime - plan.startAt) * plan.rate
    this.set({ index: (this.state.index + 1) % this.state.queue.length, time: inAt, duration: 0 })
    this.audio.crossfade(this.urlFor(to), { ...plan, inAt })
    this.hooks.onStart(to)
  }

  private ended() {
    const { index, queue, repeat } = this.state
    if (repeat === 'one') { this.seek(0); this.start() }
    else if (index + 1 < queue.length || repeat === 'all') this.next()
    else { this.load(0, false); this.set({ playing: false }) }
  }

  private failed() {
    const id = this.currentId
    if (id === null) return
    this.hooks.onError(id)
    this.set({ playing: false })
    if (++this.failures < this.state.queue.length) this.next()
  }

  seek(seconds: number) {
    this.audio.currentTime = seconds
    this.set({ time: seconds })
  }

  setVolume(volume: number) {
    this.audio.volume = volume
    this.set({ volume })
  }

  toggleShuffle() {
    const shuffle = !this.state.shuffle
    const { queue, index } = this.state
    const current = this.currentId
    if (current === null) return this.set({ shuffle })
    if (shuffle) {
      this.unshuffled = [...queue]
      this.set({ shuffle, queue: [...queue.slice(0, index + 1), ...this.shuffled(queue.slice(index + 1))] })
    } else {
      this.set({ shuffle, queue: [...this.unshuffled], index: this.unshuffled.indexOf(current) })
    }
  }

  cycleRepeat() {
    const next: Record<Repeat, Repeat> = { off: 'all', all: 'one', one: 'off' }
    this.set({ repeat: next[this.state.repeat] })
  }

  // Queue entries are unique, so a track appears once.
  enqueue(id: number, playNext = false) {
    if (this.currentId === null) return this.playList([id])
    if (id === this.currentId) return
    const queue = this.state.queue.filter(q => q !== id)
    const index = queue.indexOf(this.currentId)
    queue.splice(playNext ? index + 1 : queue.length, 0, id)
    this.unshuffled = [...this.unshuffled.filter(q => q !== id), id]
    this.set({ queue, index })
  }

  jump(index: number) { this.load(index) }

  move(from: number, to: number) {
    const { index } = this.state
    if (from <= index || to <= index || to >= this.state.queue.length) return
    const queue = [...this.state.queue]
    queue.splice(to, 0, ...queue.splice(from, 1))
    this.set({ queue })
  }

  /** Drops tracks from the queue, for example after they leave the library. */
  remove(ids: number[]) {
    const gone = new Set(ids)
    const current = this.currentId
    const queue = this.state.queue.filter(id => !gone.has(id))
    this.unshuffled = this.unshuffled.filter(id => !gone.has(id))
    if (current === null) return
    if (!gone.has(current)) return this.set({ queue, index: queue.indexOf(current) })
    const following = this.state.queue.slice(this.state.index + 1).find(id => !gone.has(id))
    const wasPlaying = this.state.playing
    if (following === undefined) return this.stop()
    this.set({ queue })
    this.load(queue.indexOf(following), wasPlaying)
  }

  clearUpcoming() {
    const queue = this.state.queue.slice(0, this.state.index + 1)
    this.unshuffled = this.unshuffled.filter(id => queue.includes(id))
    this.set({ queue })
  }
}
