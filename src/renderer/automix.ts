// AutoMix: song analysis and transition planning. Pure functions, no browser APIs.

export interface Analysis {
  duration: number
  /** Where sound begins and ends, in seconds. */
  start: number
  end: number
  /** 0 when no steady tempo was found. */
  bpm: number
  /** Tempo of the ending, which can differ from the opening. */
  endBpm: number
  /** Time of one beat near the start, and one near the end. */
  firstBeat: number
  lastBeat: number
}

export interface MixPlan {
  /** Position in the outgoing song where the blend begins. */
  startAt: number
  fade: number
  /** Position the incoming song starts from. */
  inAt: number
  /** Playback speed for the incoming song while blending (1 = unchanged). */
  rate: number
}

const HOP = 0.01

/** Least-squares fit of a beat grid to the actual hits near each rough beat. */
function refine(onsets: Float32Array, period: number, phase: number) {
  for (let pass = 0; pass < 3; pass++) {
    let w = 0, wk = 0, wt = 0, wkk = 0, wkt = 0
    for (let k = 0; phase + k * period < onsets.length; k++) {
      const guess = Math.round(phase + k * period)
      let at = -1
      for (let i = Math.max(0, guess - 6); i <= Math.min(onsets.length - 1, guess + 6); i++)
        if (onsets[i] > (at < 0 ? 0 : onsets[at])) at = i
      if (at < 0) continue
      const s = onsets[at]
      w += s; wk += s * k; wt += s * at; wkk += s * k * k; wkt += s * k * at
    }
    const spread = w * wkk - wk * wk
    if (spread <= 0) break
    period = (w * wkt - wk * wt) / spread
    phase = (wt - period * wk) / w
  }
  return { period, phase: ((phase % period) + period) % period }
}

/** Best beat period and position in a stretch of onset strengths (one value per 10 ms). */
function findBeat(onsets: Float32Array): { period: number; phase: number } | null {
  const min = Math.round(60 / 180 / HOP), max = Math.round(60 / 70 / HOP)
  if (onsets.length < max * 8) return null
  const mean = onsets.reduce((a, b) => a + b, 0) / onsets.length
  const x = Float32Array.from(onsets, v => v - mean)
  const corr = (lag: number) => {
    let sum = 0
    for (let i = lag; i < x.length; i++) sum += x[i] * x[i - lag]
    return sum / (x.length - lag)
  }
  const energy = corr(0)
  if (energy <= 1e-9) return null
  let best = 0, score = -Infinity
  for (let lag = min; lag <= max; lag++) {
    // Favour tempos near 120 so half and double time are not picked by accident.
    const weight = Math.exp(-0.5 * (Math.log2(lag * HOP / 0.5) / 0.9) ** 2)
    const value = corr(lag) * weight
    if (value > score) { score = value; best = lag }
  }
  const [a, b, c] = [corr(best - 1), corr(best), corr(best + 1)]
  if (b / energy < 0.12) return null
  const bend = a - 2 * b + c
  const period = best + (bend < 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * bend))) : 0)

  let phase = 0, strongest = -Infinity
  for (let p = 0; p < Math.floor(period); p++) {
    let sum = 0
    for (let i = p; Math.round(i) < onsets.length; i += period) sum += onsets[Math.round(i)]
    if (sum > strongest) { strongest = sum; phase = p }
  }
  return refine(onsets, period, phase)
}

export function analyze(samples: Float32Array, sampleRate: number): Analysis {
  const size = Math.max(1, Math.round(sampleRate * HOP))
  const frames = Math.floor(samples.length / size)
  const level = new Float32Array(frames)
  for (let f = 0; f < frames; f++) {
    let sum = 0
    for (let i = f * size; i < (f + 1) * size; i++) sum += samples[i] * samples[i]
    level[f] = Math.sqrt(sum / size)
  }
  const duration = samples.length / sampleRate
  // Real length of one frame, which is not exactly 10 ms at every sample rate.
  const step = size / sampleRate
  const peak = level.reduce((a, b) => Math.max(a, b), 0)
  const loud = (v: number) => v > Math.max(0.002, peak * 0.04)
  let first = level.findIndex(loud), last = frames - 1
  if (first < 0) return { duration, start: 0, end: duration, bpm: 0, endBpm: 0, firstBeat: 0, lastBeat: duration }
  while (last > first && !loud(level[last])) last--

  const onsets = new Float32Array(frames)
  for (let f = 1; f < frames; f++)
    onsets[f] = Math.max(0, Math.log1p(100 * level[f]) - Math.log1p(100 * level[f - 1]))

  const window = Math.round(30 / HOP)
  const headFrom = first, tailFrom = Math.max(first, last - window)
  const head = findBeat(onsets.subarray(headFrom, Math.min(last + 1, first + window)))
  const tail = findBeat(onsets.subarray(tailFrom, last + 1))
  const start = first * step, end = (last + 1) * step
  const tempo = (beat: { period: number } | null) => beat ? 60 / (beat.period * step) : 0
  return {
    duration, start, end,
    bpm: tempo(head),
    endBpm: tempo(tail),
    firstBeat: head ? (headFrom + head.phase) * step : start,
    lastBeat: tail ? (tailFrom + tail.phase) * step : end
  }
}

export function planMix(out: Analysis, next: Analysis): MixPlan | null {
  const playable = Math.min(out.end - out.start, next.end - next.start)
  if (playable < 12) return null // Too short to blend.

  // How far the incoming tempo must move to match, allowing half or double time.
  let rate = 1
  if (out.endBpm && next.bpm) {
    const ratio = [0.5, 1, 2].map(m => out.endBpm / (next.bpm * m))
      .sort((a, b) => Math.abs(Math.log(a)) - Math.abs(Math.log(b)))[0]
    if (Math.abs(ratio - 1) <= 0.06) rate = ratio
  }
  const matched = out.endBpm > 0 && next.bpm > 0 && (rate !== 1 || Math.abs(out.endBpm - next.bpm) < 0.5)
  const beat = out.endBpm ? 60 / out.endBpm : 0
  // Matched songs blend over 16 beats; others get a shorter, simpler crossfade.
  const fade = Math.min(matched ? beat * 16 : 6, playable / 4)
  let startAt = out.end - fade
  if (matched) startAt = out.lastBeat + Math.floor((startAt - out.lastBeat) / beat) * beat
  return { startAt, fade: out.end - startAt, inAt: matched ? next.firstBeat : next.start, rate }
}
