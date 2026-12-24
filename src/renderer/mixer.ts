// Two audio decks that look like one to the player, so songs can overlap.
import type { MixPlan } from './automix'
import type { AudioLike } from './player'

export interface Deck extends AudioLike { playbackRate: number; readonly paused: boolean }

export class Mixer implements AudioLike {
  private active = 0
  private master = 1
  private listeners: [string, () => void][] = []
  private fade: { plan: MixPlan; done: number; last: number } | null = null
  private timer: ReturnType<typeof setInterval> | null = null

  constructor(private decks: [Deck, Deck], private now = () => Date.now()) {
    const types = ['timeupdate', 'durationchange', 'play', 'pause', 'playing', 'ended', 'error']
    decks.forEach((deck, i) => types.forEach(type => deck.addEventListener(type, () => {
      // Only the active deck speaks for the player.
      if (i === this.active) this.listeners.forEach(([t, fn]) => { if (t === type) fn() })
    })))
  }

  private get main() { return this.decks[this.active] }
  private get other() { return this.decks[1 - this.active] }
  get mixing() { return !!this.fade }

  addEventListener(type: string, listener: () => void) { this.listeners.push([type, listener]) }

  get src() { return this.main.src }
  set src(url: string) { this.finish(); this.main.playbackRate = 1; this.main.src = url }
  get currentTime() { return this.main.currentTime }
  set currentTime(t: number) { this.finish(); this.main.currentTime = t }
  get duration() { return this.main.duration }
  get volume() { return this.master }
  set volume(v: number) { this.master = v; this.apply() }

  play() {
    const started = this.main.play()
    if (this.fade) { this.fade.last = this.now(); this.other.play().catch(() => {}) }
    return started
  }
  pause() { this.main.pause(); this.other.pause() }
  load() { this.finish(); this.main.load() }
  removeAttribute(name: string) { this.finish(); this.main.removeAttribute(name) }

  /** Starts `url` on the second deck and blends over to it. */
  crossfade(url: string, plan: MixPlan) {
    this.finish()
    const incoming = this.other
    incoming.src = url
    incoming.volume = 0
    incoming.playbackRate = plan.rate
    incoming.currentTime = plan.inAt
    this.active = 1 - this.active
    this.fade = { plan, done: 0, last: this.now() }
    incoming.play().catch(() => {})
    this.timer = setInterval(() => this.tick(), 40)
  }

  tick() {
    const fade = this.fade
    if (!fade) return
    const now = this.now()
    if (!this.main.paused) fade.done += (now - fade.last) / 1000
    fade.last = now
    if (fade.done >= fade.plan.fade) this.finish()
    else this.apply()
  }

  private apply() {
    if (!this.fade) { this.main.volume = this.master; return }
    const t = Math.min(1, this.fade.done / this.fade.plan.fade)
    // Equal power curves keep the loudness steady through the blend.
    this.main.volume = this.master * Math.sin(t * Math.PI / 2)
    this.other.volume = this.master * Math.cos(t * Math.PI / 2)
  }

  /** Ends any blend at once, leaving only the active deck. */
  private finish() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    if (!this.fade) return
    this.fade = null
    this.other.pause()
    this.other.removeAttribute('src')
    this.other.load()
    this.main.volume = this.master
    this.settle()
  }

  /** Eases a tempo-matched song back to its own speed. */
  private settle() {
    const deck = this.main
    if (deck.playbackRate === 1) return
    const timer = setInterval(() => {
      const gap = 1 - deck.playbackRate
      if (deck !== this.main || this.fade || Math.abs(gap) <= 0.004) {
        if (deck === this.main && !this.fade) deck.playbackRate = 1
        clearInterval(timer)
      } else deck.playbackRate += Math.sign(gap) * 0.004
    }, 250)
  }
}
