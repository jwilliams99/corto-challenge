import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { RoomTrack } from '@encore/contracts'
import { createDjPicker, type PickIdea, type PickRequest } from './picks.ts'
import { normaliseTitle } from './covers.ts'
import { createConversationalDjEngine } from './conversational.ts'
import { resetConfigForTesting } from '../config/index.ts'

const track = (id: string, title: string, artist: string): RoomTrack => ({
  id,
  provider: 'spotify',
  uri: `spotify:track:${id}`,
  title,
  artist,
})
const spotify = new Map<string, RoomTrack>(
  [
    track('b182', 'All the Small Things', 'blink-182'),
    track('nfg', 'My Friends Over You', 'New Found Glory'),
    track('sum', 'Fat Lip', 'Sum 41'),
    track('toto', 'Africa', 'TOTO'),
    track('sa', 'Lost Cause', 'Stand Atlantic'),
  ].map((entry) => [`${normaliseTitle(entry.title)}|${entry.artist.toLowerCase()}`, entry]),
)
const find = async (title: string, artist: string) =>
  spotify.get(`${normaliseTitle(title)}|${artist.toLowerCase()}`) ?? null

const request = (overrides: Partial<PickRequest> = {}): PickRequest => ({
  roomId: 'r1',
  dj: 'DJ Pop punk',
  excluded: new Set(),
  recent: [],
  taste: async () => ({ genres: [], listens: [] }),
  ...overrides,
})

const popPunk: PickIdea[] = [
  { title: 'All the Small Things', artist: 'blink-182', genre: 'pop punk', reason: 'A classic!' },
  { title: 'Africa', artist: 'TOTO', genre: 'soft rock' },
  { title: 'My Friends Over You', artist: 'New Found Glory', genre: 'pop punk' },
  { title: 'Not A Real Song', artist: 'Sum 41', genre: 'pop punk' },
  { title: 'Fat Lip', artist: 'Sum 41', genre: 'pop punk' },
]

test('the DJ picks only fit-checked songs confirmed on Spotify, one batch for several slots', async () => {
  let asked = 0
  const picker = createDjPicker({
    ideas: async () => {
      asked++
      return popPunk
    },
    // The fit check rejects TOTO's "Africa" for a pop punk room.
    fits: async ({ ideas }) =>
      ideas.flatMap((idea, index) => (idea.genre === 'pop punk' ? [index] : [])),
    find,
  })
  const picks = []
  for (let i = 0; i < 3; i++) picks.push(await picker.next(request()))
  assert.deepEqual(
    picks.map((pick) => pick?.track.id),
    ['b182', 'nfg', 'sum'],
    'Africa is off-style and the made-up song is not on Spotify',
  )
  assert.equal(picks[0]?.reason, 'A classic!')
  assert.equal(asked, 1, 'one AI batch fills several queue slots')
})

test('songs already played, queued or muted are never picked again', async () => {
  const picker = createDjPicker({
    ideas: async () => popPunk,
    fits: async ({ ideas }) => ideas.map((_, index) => index),
    find,
  })
  const pick = await picker.next(
    request({
      excluded: new Set(['b182']),
      recent: ['My Friends Over You — New Found Glory'],
    }),
  )
  assert.equal(pick?.track.id, 'toto', 'blink-182 is excluded and NFG was already played')
})

test('without a fit check nothing is trusted, and an empty batch backs off', async () => {
  let now = 0
  let asked = 0
  const picker = createDjPicker({
    clock: () => now,
    ideas: async () => {
      asked++
      return popPunk
    },
    fits: async () => null,
    find,
  })
  assert.equal(await picker.next(request()), null, 'falls back to the genre search')
  assert.equal(await picker.next(request()), null)
  assert.equal(asked, 1, 'no second AI call within the back-off')
  now += 61_000
  await picker.next(request())
  assert.equal(asked, 2)
})

test('a new DJ gets its own batch; failing AI or Spotify falls back quietly', async () => {
  const djs: string[] = []
  const picker = createDjPicker({
    ideas: async ({ dj }) => {
      djs.push(dj)
      return popPunk
    },
    fits: async ({ ideas }) => ideas.map((_, index) => index),
    find,
  })
  await picker.next(request())
  await picker.next(request({ dj: 'DJ Blast Beats' }))
  assert.deepEqual(djs, ['DJ Pop punk', 'DJ Blast Beats'])

  const broken = createDjPicker({
    ideas: async () => {
      throw new Error('model down')
    },
    fits: async () => [0],
    find,
  })
  assert.equal(await broken.next(request()), null)
  const offline = createDjPicker({
    ideas: async () => popPunk,
    fits: async ({ ideas }) => ideas.map((_, index) => index),
    find: async () => {
      throw new Error('spotify down')
    },
  })
  assert.equal(await offline.next(request()), null)
})

test('the AI is told the room classification is binding, and the fit check is strict', async (t) => {
  t.after(resetConfigForTesting)
  const bodies: Array<{ messages: Array<{ content: string }> }> = []
  const replies = [
    {
      picks: popPunk.map(({ title, artist, genre, reason }) => ({ title, artist, genre, reason })),
    },
    { fits: [0, 2, 99, -1] },
  ]
  const engine = createConversationalDjEngine({
    openRouter: { apiKey: 'test', model: 'mock' },
    fetcher: (async (_url: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      const content = JSON.stringify(replies[bodies.length - 1])
      return Response.json({ choices: [{ message: { content } }] })
    }) as typeof fetch,
  })
  const ideas = await engine.pickIdeas({
    roomId: 'r1',
    roomOwnerId: 'owner',
    djName: 'DJ Pop punk',
    djStyle: 'Pop punk',
    djPrompt: 'You are DJ Detention, a pop-punk specialist.',
    recent: ['Still Waiting — Sum 41'],
    taste: { genres: ['emo'], listens: [{ title: 'Ocean Avenue', artist: 'Yellowcard' }] },
  })
  assert.equal(ideas?.length, 5)
  const fits = await engine.pickFits({ djStyle: 'Pop punk', ideas: ideas ?? [] })
  assert.deepEqual(fits, [0, 2], 'out-of-range indexes are ignored')

  const [pickSystem, pickUser] = bodies[0].messages.map((message) => message.content)
  assert.match(pickSystem, /"picks"/)
  assert.match(pickUser, /The room's music classification is \\"Pop punk\\"/)
  assert.match(pickUser, /Never choose a song outside that classification/)
  assert.match(pickUser, /DJ Detention/)
  assert.match(pickUser, /Still Waiting — Sum 41/)
  assert.match(pickUser, /Yellowcard/)
  const fitUser = bodies[1].messages[1].content
  assert.match(fitUser, /When unsure, exclude it/)
  assert.match(fitUser, /Africa/)

  const offline = createConversationalDjEngine({ openRouter: { apiKey: '', model: '' } })
  assert.equal(
    await offline.pickIdeas({
      roomId: 'r1',
      roomOwnerId: 'owner',
      djName: 'x',
      recent: [],
      taste: { genres: [], listens: [] },
    }),
    null,
  )
  assert.equal(await offline.pickFits({ ideas: [] }), null)
})

test("the DJ skips ideas on the host's mute list and moves to the next", async () => {
  const picker = createDjPicker({
    ideas: async () => popPunk,
    fits: async ({ ideas }) => ideas.map((_, index) => index),
    find,
  })
  const pick = await picker.next(
    request({ allowed: (t) => t.artist !== 'blink-182' && t.id !== 'toto' }),
  )
  assert.equal(pick?.track.id, 'nfg')
})
