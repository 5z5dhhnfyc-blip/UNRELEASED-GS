// Decodes songs in the background and remembers what AutoMix learned about them.
import { analyze, type Analysis } from './automix'

const RATE = 11025
const cache = new Map<number, Analysis>()
const pending = new Set<number>()
let chain: Promise<unknown> = Promise.resolve()

export function getAnalysis(id: number): Analysis | undefined {
  return cache.get(id)
}

/** Queues analysis, one song at a time. Failures just mean no blend for that song. */
export function prepare(id: number) {
  if (cache.has(id) || pending.has(id)) return
  pending.add(id)
  chain = chain.then(async () => {
    try {
      const response = await fetch(window.gs.trackUrl(id))
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const context = new OfflineAudioContext(1, 1, RATE)
      const audio = await context.decodeAudioData(await response.arrayBuffer())
      // Very long files are not worth the memory or time.
      if (audio.duration <= 20 * 60) cache.set(id, analyze(audio.getChannelData(0), audio.sampleRate))
    } catch (error) {
      console.warn('AutoMix could not analyse a song:', error)
    } finally {
      pending.delete(id)
    }
  })
}
