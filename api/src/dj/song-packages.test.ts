import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { RoomTrack } from '@encore/contracts'
import { resetConfigForTesting, setConfigForTesting } from '../config/index.ts'
import {
  createSongPackager,
  PREPARE_LEAD_MS,
  type AnnouncementDelivery,
  type SongPackagerDeps,
} from './song-packages.ts'
import { chatText, spokenText, voiceFor } from './voice-profile.ts'

const track = (id: string): RoomTrack => ({
  id,
  provider: 'spotify',
  uri: `spotify:track:${id}`,
  title: `Song ${id}`,
  artist: 'Band',
  previewUrl: null,
  durationMs: 200000,
})
const settle = () => new Promise((resolve) => setImmediate(resolve))
const MINUTE = 60 * 1000

function harness(
  options: {
    write?: (trackId: string) => Promise<string>
    render?: (text: string) => Promise<{ bytes: Uint8Array; contentType: string } | null>
    coverCard?: SongPackagerDeps['coverCard']
  } = {},
) {
  let now = 1_000_000
  const posted: AnnouncementDelivery[] = []
  const rendered: string[] = []
  const packager = createSongPackager({
    clock: () => now,
    writeComment: async ({ track: song, next }) =>
      options.write
        ? options.write(song.id)
        : `[excited] ${song.title}${next ? `, then ${next.title}` : ''}`,
    render: async (text) => {
      rendered.push(text)
      return options.render
        ? options.render(text)
        : { bytes: new Uint8Array([1, 2]), contentType: 'audio/mpeg' }
    },
    announce: (delivery) => {
      posted.push(delivery)
    },
    coverCard: options.coverCard,
  })
  return {
    packager,
    posted,
    rendered,
    advance: (ms: number) => (now += ms),
  }
}

test('a due comment is written and voiced ahead, then posted with its clip as the song starts', async (t) => {
  setConfigForTesting({ dj: { commentaryIntervalMs: 10 * MINUTE } })
  t.after(resetConfigForTesting)
  const { packager, posted, advance } = harness()
  const [first] = packager.prepare({
    roomId: 'r',
    dj: 'DJ',
    upNext: [track('a'), track('b'), track('c')],
    startsInMs: 45000,
  })
  assert.equal(first.announcement?.status, 'writing')
  await settle()
  const views = packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a'), track('b')] })
  assert.equal(views.length, 2, 'only the next two songs are packaged')
  assert.equal(views[0].announcement?.status, 'ready')
  assert.equal(views[1].announcement, undefined, 'only the first song gets a comment')
  advance(45000)
  await packager.take({ roomId: 'r', dj: 'DJ', trackId: 'a' })
  assert.equal(posted.length, 1)
  assert.equal(posted[0].text, '[excited] Song a, then Song b')
  assert.equal(posted[0].audio, true)
  assert.deepEqual([...(packager.audio('r', posted[0].announcementId)?.bytes ?? [])], [1, 2])
  assert.equal(packager.audio('other-room', posted[0].announcementId), null, 'room-bound clips')
  // The next comment waits for the interval.
  const [next] = packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('b')], startsInMs: 0 })
  assert.equal(next.announcement, undefined)
  advance(10 * MINUTE)
  const [later] = packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('b')] })
  assert.equal(later.announcement?.kind, 'commentary')
})

test('nothing is generated far ahead, when commentary is off, or for another DJ', async (t) => {
  setConfigForTesting({ dj: { commentaryIntervalMs: 10 * MINUTE } })
  t.after(resetConfigForTesting)
  const { packager, rendered } = harness()
  const early = packager.prepare({
    roomId: 'r',
    dj: 'DJ',
    upNext: [track('a')],
    startsInMs: PREPARE_LEAD_MS + 1,
  })
  assert.equal(early[0].announcement, undefined, 'outside the preparation lead')
  setConfigForTesting({ dj: { commentaryIntervalMs: 0 } })
  assert.equal(
    packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a')] })[0].announcement,
    undefined,
    'commentary off',
  )
  await settle()
  assert.deepEqual(rendered, [])
})

test('a queue change or DJ switch drops the old package; its song then starts silently', async (t) => {
  setConfigForTesting({ dj: { commentaryIntervalMs: 10 * MINUTE } })
  t.after(resetConfigForTesting)
  const { packager, posted } = harness()
  packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a')] })
  await settle()
  const changed = packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('x'), track('a')] })
  assert.equal(changed[0].trackId, 'x')
  assert.equal(changed[0].announcement?.kind, 'commentary', 'the new next song is due instead')
  assert.equal(changed[1].announcement?.status, 'ready', 'the old package is kept while queued')
  packager.prepare({ roomId: 'r', dj: 'Other DJ', upNext: [track('a')] })
  assert.equal(await packager.take({ roomId: 'r', dj: 'DJ', trackId: 'a' }), null)
  assert.deepEqual(posted, [])
})

test('a clip still rendering when the song starts is dropped: text only, never late audio', async (t) => {
  setConfigForTesting({ dj: { commentaryIntervalMs: 10 * MINUTE } })
  t.after(resetConfigForTesting)
  let finish: (value: { bytes: Uint8Array; contentType: string }) => void = () => {}
  const { packager, posted } = harness({
    render: () => new Promise((resolve) => (finish = resolve)),
  })
  packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a')] })
  await settle()
  await packager.take({ roomId: 'r', dj: 'DJ', trackId: 'a' })
  assert.equal(posted[0].audio, false)
  finish({ bytes: new Uint8Array([9]), contentType: 'audio/mpeg' })
  await settle()
  assert.equal(packager.audio('r', posted[0].announcementId), null)
})

test('voice failures, voice off and the render budget fall back to text; a failed comment posts nothing', async (t) => {
  setConfigForTesting({ dj: { commentaryIntervalMs: 1 }, voice: { ratePerMinute: 1 } })
  t.after(resetConfigForTesting)
  const failing = harness({ render: async () => Promise.reject(new Error('provider down')) })
  failing.packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a')] })
  await settle()
  await failing.packager.take({ roomId: 'r', dj: 'DJ', trackId: 'a' })
  assert.deepEqual(
    failing.posted.map((p) => p.audio),
    [false],
  )

  const budget = harness()
  budget.packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a')] })
  await settle()
  budget.advance(10)
  budget.packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a'), track('b')] })
  await budget.packager.take({ roomId: 'r', dj: 'DJ', trackId: 'a' })
  budget.advance(10)
  budget.packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('b')] })
  await settle()
  await budget.packager.take({ roomId: 'r', dj: 'DJ', trackId: 'b' })
  assert.deepEqual(
    budget.posted.map((p) => p.audio),
    [true, false],
    'one clip per minute; the second is text only',
  )

  setConfigForTesting({ dj: { commentaryIntervalMs: 1 }, voice: { enabled: false } })
  const off = harness()
  off.packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a')] })
  await settle()
  await off.packager.take({ roomId: 'r', dj: 'DJ', trackId: 'a' })
  assert.deepEqual(off.rendered, [])
  assert.equal(off.posted[0].audio, false)

  const broken = harness({ write: async () => Promise.reject(new Error('no comment')) })
  broken.packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a')] })
  await settle()
  await broken.packager.take({ roomId: 'r', dj: 'DJ', trackId: 'a' })
  assert.deepEqual(broken.posted, [])
})

test('a recommendation announcement is voiced while the host decides, then posted on play', async (t) => {
  setConfigForTesting({ dj: { commentaryIntervalMs: 0 } })
  t.after(resetConfigForTesting)
  const { packager, posted } = harness()
  const prepared = packager.prepareRecommendation({
    roomId: 'r',
    dj: 'DJ',
    track: track('rec'),
    text: 'Here is Song rec.',
  })
  assert.equal(prepared.announcement?.kind, 'recommendation')
  packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a')] })
  await settle()
  await packager.take({ roomId: 'r', dj: 'DJ', trackId: 'rec' })
  assert.deepEqual(
    posted.map((p) => [p.text, p.audio]),
    [['Here is Song rec.', true]],
  )
})

test('voice profiles merge per-DJ settings; cues and pronunciations shape spoken and chat text', (t) => {
  setConfigForTesting({
    voice: {
      pronunciations: { Meshuggah: 'Meh-shoo-gah' },
      djs: { 'DJ Breakdown': { speed: 1.1, pronunciations: { Nails: 'Naylz' } } },
    },
  })
  t.after(resetConfigForTesting)
  const breakdown = voiceFor('DJ Breakdown')
  assert.equal(breakdown.speed, 1.1)
  assert.equal(breakdown.voice, 'dSX8MUEljgxrFygPwhF5')
  assert.equal(voiceFor('Someone else').speed, 1)
  const line = '[excited] Meshuggah, then Nails! [laughs] Not meshuggahcore.'
  assert.equal(
    spokenText(line, breakdown),
    '[excited] Meh-shoo-gah, then Naylz! [laughs] Not meshuggahcore.',
  )
  assert.equal(
    spokenText(line, { ...breakdown, cueTags: false }),
    'Meh-shoo-gah, then Naylz! Not meshuggahcore.',
  )
  assert.equal(chatText(line), 'Meshuggah, then Nails! Not meshuggahcore.')
})

test('with the host DJ voice off, a due comment is prepared for chat but never voiced', async (t) => {
  setConfigForTesting({ dj: { commentaryIntervalMs: 10 * MINUTE } })
  t.after(resetConfigForTesting)
  const { packager, posted, rendered } = harness()
  packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a')], voice: false })
  await settle()
  await packager.take({ roomId: 'r', dj: 'DJ', trackId: 'a' })
  assert.deepEqual(rendered, [], 'no voice clip is rendered or paid for')
  assert.deepEqual(
    posted.map((p) => [p.text, p.audio]),
    [['[excited] Song a', false]],
  )
})

test('a due cover card rides on a timed comment only, never on a recommendation', async (t) => {
  setConfigForTesting({ dj: { commentaryIntervalMs: 10 * MINUTE } })
  t.after(resetConfigForTesting)
  const asked: string[] = []
  const card = {
    type: 'cover_suggestion' as const,
    track: { ...track('cover'), title: 'Since U Been Gone', artist: 'A Day to Remember' },
    original: { title: 'Since U Been Gone', artist: 'Kelly Clarkson', year: 2004 },
  }
  const { packager, posted } = harness({
    coverCard: async ({ roomId, dj }) => {
      asked.push(`${roomId}/${dj}`)
      return card
    },
  })
  packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a')], startsInMs: 0 })
  await settle()
  await settle()
  await packager.take({ roomId: 'r', dj: 'DJ', trackId: 'a' })
  assert.deepEqual(posted.at(-1)?.actionCard, card)
  assert.deepEqual(asked, ['r/DJ'])

  packager.prepareRecommendation({ roomId: 'r', dj: 'DJ', track: track('rec'), text: 'Try this.' })
  await settle()
  await packager.take({ roomId: 'r', dj: 'DJ', trackId: 'rec' })
  assert.equal(posted.length, 2)
  assert.equal(posted.at(-1)?.actionCard, undefined)
  assert.deepEqual(asked, ['r/DJ'], 'recommendations never ask for a cover')
})

test('a failing cover lookup still posts the comment, without a card', async (t) => {
  setConfigForTesting({ dj: { commentaryIntervalMs: 10 * MINUTE } })
  t.after(resetConfigForTesting)
  const { packager, posted } = harness({
    coverCard: async () => {
      throw new Error('scout down')
    },
  })
  packager.prepare({ roomId: 'r', dj: 'DJ', upNext: [track('a')], startsInMs: 0 })
  await settle()
  await settle()
  await packager.take({ roomId: 'r', dj: 'DJ', trackId: 'a' })
  assert.equal(posted.length, 1)
  assert.equal(posted[0].actionCard, undefined)
})
