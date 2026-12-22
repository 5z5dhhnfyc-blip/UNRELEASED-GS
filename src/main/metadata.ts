import type { MetadataReader } from './library'

export const readMetadata: MetadataReader = async path => {
  const { parseFile } = await import('music-metadata')
  const { common, format } = await parseFile(path, { duration: true })
  const picture = common.picture?.[0]
  return {
    title: common.title,
    artist: common.artist,
    album: common.album,
    genre: common.genre?.[0],
    year: common.year ?? null,
    trackNo: common.track.no,
    discNo: common.disk.no,
    duration: format.duration,
    codec: format.codec,
    sampleRate: format.sampleRate ?? null,
    bitrate: format.bitrate ? Math.round(format.bitrate) : null,
    bitDepth: format.bitsPerSample ?? null,
    channels: format.numberOfChannels ?? null,
    picture: picture ? { data: picture.data, mime: picture.format } : null
  }
}
