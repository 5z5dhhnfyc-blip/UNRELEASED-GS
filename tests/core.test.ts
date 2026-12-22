import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type Socket } from 'node:net'
import { DiscordPresence, toActivity } from '../src/main/discord'
import { Library } from '../src/main/library'
import { serveFile } from '../src/main/stream'
import { Player, type AudioLike } from '../src/renderer/player'

const temp = () => mkdtempSync(join(tmpdir(), 'gs-'))

test('import, duplicates, persistence, playlists and removal', async () => {
  const source = temp(), data = temp()
  mkdirSync(join(source, 'sub'))
  writeFileSync(join(source, 'a.mp3'), 'aaa')
  writeFileSync(join(source, 'sub', 'b.FLAC'), 'bbb')
  writeFileSync(join(source, 'sub', 'copy.mp3'), 'aaa')
  writeFileSync(join(source, 'cover.jpg'), 'img')
  writeFileSync(join(source, 'old.wma'), 'x')

  let lib = new Library(data, async () => ({ duration: 3 }))
  const progress: number[] = []
  const [first, second] = await Promise.all([
    lib.importPaths([source], p => progress.push(p.done)), lib.importPaths([source])
  ])
  assert.equal(first.added, 2)
  assert.equal(first.duplicates, 1)
  assert.deepEqual(first.failed.map(f => f.name), ['old.wma'])
  assert.equal(second.added, 0)
  assert.equal(progress.at(-1), 3)

  const [x, y] = lib.getState().tracks
  const list = lib.createPlaylist('  Demos ')
  assert.equal(lib.addToPlaylist(list, [x.id, y.id, x.id]), 2)
  lib.setFavorite(x.id, true)
  lib.markPlayed(x.id)
  assert.throws(() => lib.createPlaylist('   '))
  lib.close()

  lib = new Library(data, async () => ({}))
  let state = lib.getState()
  assert.equal(state.playlists[0].name, 'Demos')
  assert.deepEqual(state.playlists[0].trackIds, [x.id, y.id])
  assert.equal(state.tracks.find(t => t.id === x.id)!.favorite, true)
  assert.equal(state.tracks.find(t => t.id === x.id)!.playCount, 1)

  lib.removeTracks([x.id])
  state = lib.getState()
  assert.deepEqual(state.playlists[0].trackIds, [y.id])
  assert.equal(readdirSync(lib.musicDir).length, 1)
  assert.ok(existsSync(join(source, 'a.mp3')), 'original file is untouched')
  lib.close()
})

test('a failing file is reported and leaves nothing behind', async () => {
  const source = temp()
  writeFileSync(join(source, 'bad.mp3'), 'zzz')
  const lib = new Library(temp(), async () => { throw new Error('corrupt') })
  const result = await lib.importPaths([source])
  assert.deepEqual(result.failed, [{ name: 'bad.mp3', reason: 'corrupt' }])
  assert.equal(readdirSync(lib.musicDir).length, 0)
  lib.close()
})

test('range requests for seeking', async () => {
  const path = join(temp(), 't.wav')
  writeFileSync(path, '0123456789')
  const get = async (range: string | null) => {
    const r = await serveFile(path, range)
    return [r.status, await r.text()]
  }
  assert.deepEqual(await get(null), [200, '0123456789'])
  assert.deepEqual(await get('bytes=4-'), [206, '456789'])
  assert.deepEqual(await get('bytes=2-3'), [206, '23'])
  assert.deepEqual(await get('bytes=-3'), [206, '789'])
  assert.equal((await get('bytes=20-'))[0], 416)
})

test('queue, shuffle, repeat and error handling', () => {
  const handlers: Record<string, () => void> = {}
  const audio: AudioLike = {
    src: '', currentTime: 0, duration: 0, volume: 1,
    play: async () => {}, pause() {}, load() {}, removeAttribute() {},
    addEventListener: (type, fn) => { handlers[type] = fn }
  }
  let errors = 0
  const player = new Player(audio, id => `t/${id}`, { onStart() {}, onError: () => { errors++ } }, 1, () => 0)
  player.playList([1, 2, 3])
  player.next(); player.next(); player.next()
  assert.equal(player.currentId, 3)
  player.cycleRepeat(); player.next()
  assert.equal(player.currentId, 1)
  player.toggleShuffle()
  assert.equal(player.currentId, 1)
  assert.deepEqual([...player.state.queue].sort(), [1, 2, 3])
  player.toggleShuffle()
  assert.deepEqual(player.state.queue, [1, 2, 3])
  player.enqueue(3, true)
  assert.deepEqual(player.state.queue, [1, 3, 2])
  player.remove([1])
  assert.equal(player.currentId, 3)
  errors = 0
  handlers.error(); handlers.error(); handlers.error()
  assert.ok(errors <= 3)
  player.remove([2, 3])
  assert.equal(player.currentId, null)
})

test('discord presence handshake, activity and privacy', async () => {
  const path = process.platform === 'win32' ? `\\\\?\\pipe\\gs-test-${process.pid}` : join(temp(), 'ipc')
  const received: { op: number; body: any }[] = []
  let peer: Socket | undefined
  const reply = (body: object) => {
    const data = Buffer.from(JSON.stringify(body))
    const head = Buffer.alloc(8)
    head.writeInt32LE(1, 0)
    head.writeInt32LE(data.length, 4)
    peer!.write(Buffer.concat([head, data]))
  }
  const server = createServer(socket => {
    peer = socket
    socket.on('data', d => {
      received.push({ op: d.readInt32LE(0), body: JSON.parse(d.subarray(8).toString()) })
      if (received.length === 1) reply({ evt: 'READY' })
    })
  })
  await new Promise<void>(done => server.listen(path, done))

  const now = { title: 'Secret Song', artist: 'Me', startedAt: 1000, duration: 10 }
  assert.ok(!JSON.stringify(toActivity(now, false)).includes('Secret'))
  const presence = new DiscordPresence([path], 1000, 0)
  presence.configure('123456789012345678')
  presence.set(toActivity(now, true))
  for (let i = 0; i < 100 && received.length < 2; i++) await new Promise(r => setTimeout(r, 20))
  assert.equal(received[0].body.client_id, '123456789012345678')
  assert.equal(received[1].body.args.activity.details, 'Secret Song')
  assert.equal(received[1].body.args.activity.type, 2)
  presence.close()
  peer?.destroy()
  server.close()
})
