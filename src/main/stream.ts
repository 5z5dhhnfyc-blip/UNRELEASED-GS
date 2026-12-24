// Serves a local file with HTTP range support, which is what makes seeking work.
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { Readable } from 'node:stream'

const TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.flac': 'audio/flac', '.m4a': 'audio/mp4',
  '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.webm': 'audio/webm',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp'
}

export async function serveFile(path: string, range: string | null): Promise<Response> {
  let size: number
  try { size = (await stat(path)).size } catch { return new Response('Not found', { status: 404 }) }

  const headers: Record<string, string> = {
    'Content-Type': TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*' // gs:// is only reachable from inside the app
  }
  let start = 0, end = size - 1, status = 200
  const match = range?.match(/^bytes=(\d*)-(\d*)$/)
  if (match && (match[1] || match[2])) {
    if (match[1]) {
      start = Number(match[1])
      if (match[2]) end = Math.min(Number(match[2]), end)
    } else {
      start = Math.max(size - Number(match[2]), 0)
    }
    if (start >= size || start > end)
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    status = 206
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  }
  headers['Content-Length'] = String(size ? end - start + 1 : 0)
  const body = size ? Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream : null
  return new Response(body, { status, headers })
}
