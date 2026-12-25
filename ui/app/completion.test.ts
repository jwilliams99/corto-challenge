import { test } from 'node:test'
import assert from 'node:assert/strict'
import { completion, handover, PLAYBACK_POLL_MS, trackObserver } from './completion.ts'

test('only a progressing track at its natural end completes once', () => {
  const state = (position: number, paused = false, uri = 'one') => ({
    position,
    paused,
    track_window: { current_track: { uri } },
    duration: 10000,
  })
  const check = completion('one')
  assert.equal(check(state(0), 0), false)
  assert.equal(check(state(9000), 9000), false)
  assert.equal(check(state(0, true), 10000), false)
  assert.equal(check(state(0, true), 10001), false)
  const verified = completion('one')
  verified(state(0), 0)
  verified(state(9000), 9000)
  assert.equal(verified(state(10000, true), 10000), true)
  assert.equal(verified(state(10000, true), 10001), false)
  for (const bad of [null, state(9999, true), state(9000, false, 'other'), state(0, true)]) {
    const guard = completion('one')
    guard(state(0), 0)
    guard(state(8500), 8500)
    assert.equal(guard(bad, 8600), false)
    assert.equal(guard(state(0, true), 10000), false)
  }
})

test('host starts are serial and a superseded pending start is never sent', async () => {
  const { serialStarts } = await import('./completion.ts')
  const run = serialStarts()
  const order: string[] = []
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const first = run(
    () => true,
    async () => {
      order.push('a')
      await gate
    },
  )
  const second = run(
    () => false,
    async () => {
      order.push('b')
    },
  )
  const third = run(
    () => true,
    async () => {
      order.push('c')
    },
  )
  await Promise.resolve()
  assert.deepEqual(order, ['a'])
  release()
  await Promise.all([first, second, third])
  assert.deepEqual(order, ['a', 'c'])
})

test('a cancelled successor never strands a late SDK start', async () => {
  const { serialStarts } = await import('./completion.ts')
  const run = serialStarts()
  const events: string[] = []
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let epoch = 0
  const first = run(
    () => epoch === 0,
    async () => {
      await gate
      events.push('started')
      return 'A'
    },
    async () => {
      events.push('stopped')
    },
  )
  await Promise.resolve()
  epoch++
  const pending = run(
    () => epoch === 1,
    async () => events.push('B'),
  )
  epoch++
  release()
  await Promise.all([first, pending])
  assert.deepEqual(events, ['started', 'stopped'])
})

test('late polls and duplicate SDK events preserve terminal evidence, never a reset alone', () => {
  const state = (position: number, paused = false) => ({
    position,
    paused,
    duration: 10000,
    track_window: { current_track: { uri: 'one' } },
  })
  for (const [position, at, duplicate, expected] of [
    [10000, 10650, false, true],
    [10000, 10000, true, true],
    [0, 10000, false, false],
  ] as const) {
    const detect = completion('one')
    detect(state(9150), 9150)
    detect(state(9900), 9900)
    if (duplicate) detect(state(9900), 9901)
    assert.equal(detect(state(position, true), at), expected)
    assert.equal(detect(state(position, true), at + 750), false)
  }
  const reset = completion('one')
  reset(state(9000), 9000)
  reset(state(9750), 9750)
  reset(state(10000), 10000)
  assert.equal(reset(state(0, true), 10050), true)
})

test('a newly observed history entry corroborates a timely reset, stale or early history does not', () => {
  const sample = (position: number, previous: string, paused = false) => ({
    paused,
    position,
    duration: 10000,
    track_window: { current_track: { uri: 'one' }, previous_tracks: [{ uri: previous }] },
  })
  for (const [prior, history, at, expected] of [
    ['two', 'one', 10010, true],
    ['two', 'one', 9661, false],
    ['one', 'one', 10010, false],
    ['two', 'two', 10010, false],
  ] as const) {
    const detect = completion('one')
    detect(sample(8910, prior), 8910)
    detect(sample(9660, prior), 9660)
    assert.equal(detect(sample(0, history, true), at), expected)
  }
})

test('live continuity waits for delayed history after reset, once and only at the boundary', () => {
  const state = (position: number, paused = false, previous = 'prior', uri = 'one') => ({
    paused,
    position,
    duration: 10000,
    track_window: { current_track: { uri }, previous_tracks: [{ uri: previous }] },
  })
  for (const [invalid, at, expected] of [
    [undefined, 10760, true],
    [undefined, 13000, false],
    [null, 10760, false],
    [state(9730, true), 10760, false],
    [state(0, true, 'prior', 'other'), 10760, false],
    [state(100, false), 10760, false],
  ] as const) {
    const detect = completion('one')
    detect(state(8910), 8910)
    detect(state(9660), 9660)
    assert.equal(detect(state(0, true), 10010), false)
    if (invalid !== undefined) assert.equal(detect(invalid, 10100), false)
    assert.equal(detect(state(0, true, 'one'), at), expected)
    assert.equal(detect(state(0, true, 'one'), at + 10), false)
  }
})

test('live continuity allows a slightly early reset only with later fresh history', () => {
  const playing = (position: number, paused = false, history = 'other') => ({
    position,
    paused,
    duration: 10000,
    track_window: { current_track: { uri: 'one' }, previous_tracks: [{ uri: history }] },
  })
  for (const [resetAt, expected] of [
    [9930, true],
    [9410, false],
  ] as const) {
    const detect = completion('one')
    detect(playing(8500), 8500)
    detect(playing(9250), 9250)
    assert.equal(detect(playing(0, true), resetAt), false)
    assert.equal(detect(playing(0, true, 'one'), 10500), expected)
  }
})

test('live continuity only marks the confirmed room track as playing or paused', async () => {
  const { transportLabel } = await import('./completion.ts')
  assert.equal(transportLabel('one', 'one', true, true), 'Paused')
  assert.equal(transportLabel('one', 'one', true, false), 'Playing now')
  assert.equal(transportLabel('two', 'one', true, true), 'On deck')
  assert.equal(transportLabel('two', 'one', true, false), 'On deck')
  assert.equal(transportLabel('one', 'one', false, false), 'On deck')
})

test('confirmed handoff needs sustained progress and a fresh independent poll after a zero reset', () => {
  const state = (position: number, paused = false, uri = 'one', duration = 53000) => ({
    paused,
    position,
    duration,
    track_window: { current_track: { uri }, previous_tracks: [] },
  })
  for (const via of ['event', 'poll'] as const) {
    const detect = completion('one')
    for (const pos of [50100, 50850, 51600, 52350]) assert.equal(detect(state(pos), pos), false)
    assert.equal(detect(state(0, true), 53010), false)
    assert.equal(detect(state(0, true), 53011), false)
    assert.equal(detect(state(0, true), 53760, via), via === 'poll')
    assert.equal(detect(state(0, true), 54510), false)
  }
})

test('confirmed handoff rejects premature reset, seek, pause, stale device, duration change and lost progress', () => {
  const state = (position: number, paused = false, uri = 'one', duration = 53000) => ({
    paused,
    position,
    duration,
    track_window: { current_track: { uri } },
  })
  for (const [positions, resetAt, interruption, confirmAt] of [
    [[50100, 50850, 51600], 51650, undefined, 53100],
    [[51000, 51750, 52500], 52510, undefined, 53100],
    [[51600, 52350], 53010, undefined, 53760],
    [[50100, 50850, 51600, 52350], 53010, state(4000), 53760],
    [[50100, 50850, 51600, 52350], 53010, state(52900, true), 53760],
    [[50100, 50850, 51600, 52350], 53010, null, 53760],
    [[50100, 50850, 51600, 52350], 53010, state(0, true, 'two'), 53760],
    [[50100, 50850, 51600, 52350], 53010, state(0, true, 'one', 55000), 53760],
    [[50100, 50850, 51600, 52350], 53010, undefined, 58010],
    [[50100, 50850, 51600, 52350], 53010, undefined, 53011],
  ] as const) {
    const detect = completion('one')
    for (const pos of positions) detect(state(pos), pos)
    assert.equal(detect(state(0, true), resetAt), false)
    if (interruption !== undefined) assert.equal(detect(interruption, resetAt + 10), false)
    assert.equal(detect(state(0, true), confirmAt, 'poll'), false)
  }
  const seek = completion('one')
  seek(state(8000), 50100)
  seek(state(50850), 50850)
  seek(state(51600), 51600)
  seek(state(0, true), 53010)
  assert.equal(seek(state(0, true), 53760, 'poll'), false)
})

test('confirmed handoff keeps the original deadline through duplicate zero events', () => {
  const state = (position: number) => ({
    paused: position === 0,
    position,
    duration: 53000,
    track_window: { current_track: { uri: 'one' } },
  })
  for (const [at, expected] of [
    [54450, true],
    [54510, true],
    [54511, false],
  ] as const) {
    const detect = completion('one')
    for (const pos of [50100, 50850, 51600, 52350]) detect(state(pos), pos)
    assert.equal(detect(state(0), 53010), false)
    assert.equal(detect(state(0), 54300), false)
    assert.equal(detect(state(0), at, 'poll'), expected)
  }
})

test('a poll a few milliseconds late cannot erase progress before delayed history', () => {
  const state = (position: number, paused = false, previous_tracks: { uri: string }[] = []) => ({
    position,
    paused,
    duration: 12000,
    track_window: { current_track: { uri: 'one' }, previous_tracks },
  })
  for (const at of [749, 750, 751, 753]) {
    const detect = completion('one')
    detect(state(10910), 0)
    detect(state(10910), at, 'poll')
    detect(state(11660), 756)
    detect(state(0, true), 1126)
    assert.equal(detect(state(0, true, [{ uri: 'one' }]), 1426), true, 'duplicate poll at ' + at)
  }
  const stalled = completion('one')
  stalled(state(10160), 0)
  stalled(state(10910), 750)
  stalled(state(10910), 2300, 'poll')
  stalled(state(0, true), 2380)
  assert.equal(stalled(state(0, true, [{ uri: 'one' }]), 2490), false)
})

test('early history reset requires sustained playback and a stable independent poll', () => {
  for (const duration of [8000, 53000, 240000]) {
    for (const [offset, confirmedAt, stable, expected] of [
      [-120, 375, true, true],
      [-120, 375, false, false],
      [-500, 750, true, false],
      [-120, 1520, true, false],
      [-120, 100, true, false],
    ] as const) {
      const detect = completion('one')
      const sample = (position: number, history = false) => ({
        paused: position === 0,
        position,
        duration,
        track_window: {
          current_track: { uri: 'one' },
          previous_tracks: history ? [{ uri: 'one' }] : [],
        },
      })
      for (let t = duration - 3500; t < duration; t += 750) detect(sample(t), t, 'poll')
      const at = duration + offset
      assert.equal(detect(sample(0, true), at), false)
      assert.equal(detect(sample(0, true), at + 10), false)
      assert.equal(detect(sample(0, stable), at + confirmedAt, 'poll'), expected)
      assert.equal(detect(sample(0, true), at + confirmedAt + 10, 'poll'), false)
    }
  }
})

test('a duplicate reset can acquire early history without extending the original window', () => {
  const sample = (position: number, history = false) => ({
    paused: position === 0,
    position,
    duration: 53000,
    track_window: {
      current_track: { uri: 'one' },
      previous_tracks: history ? [{ uri: 'one' }] : [],
    },
  })
  for (const [initial, confirm, expected] of [
    [52820, 53200, true],
    [52820, 54325, false],
    [52500, 53200, false],
  ] as const) {
    const detect = completion('one')
    for (const t of [49800, 50550, 51300, 52050]) detect(sample(t), t)
    assert.equal(detect(sample(0), initial), false)
    assert.equal(detect(sample(0, true), 52880), false)
    assert.equal(detect(sample(0, true), confirm, 'poll'), expected)
  }
})

function durationSample(
  position: number,
  duration = 53000,
  paused = false,
  history = false,
  uri = 'song',
) {
  return {
    position,
    duration,
    paused,
    track_window: { current_track: { uri }, previous_tracks: history ? [{ uri }] : [] },
  }
}

test('duration reset uses the playing boundary and a fresh poll, including late plateaus', () => {
  for (const delay of [-120, 0, 700, 1000, 1300, 1700, 2000, 3000]) {
    for (const changed of [51306, 52999, 53001, 55000]) {
      for (const history of [false, true]) {
        for (let phase = 5; phase < 750; phase += 25) {
          const detect = completion('song')
          const at = 53000 + delay
          for (let t = 47000 + phase; t < at; t += 750)
            detect(durationSample(Math.min(t, 53000)), t, 'poll')
          const ended = durationSample(0, changed, true, history)
          assert.equal(detect(ended, at), false)
          assert.equal(detect(ended, at + 10), false)
          const confirm = durationSample(0, phase % 50 === 5 ? changed : 53000, true, history)
          assert.equal(
            detect(confirm, at + 375, 'poll'),
            true,
            JSON.stringify({ delay, changed, history, phase }),
          )
          assert.equal(detect(ended, at + 750, 'poll'), false)
        }
      }
    }
  }
})

test('duration reset refuses ambiguous interruptions and never extends its first deadline', () => {
  const end = durationSample(0, 51306, true)
  const play = (p: number) => durationSample(p)
  for (const [at, interruption, poll] of [
    [52600, end, 53400],
    [53000, end, 54501],
    [53000, play(0), 53400],
    [53000, durationSample(0, 52000, true), 53400],
    [53000, durationSample(0, 51306, true, false, 'other'), 53400],
    [53000, durationSample(52800, 53000, true), 53400],
    [53000, null, 53400],
    [353000, end, 353375],
  ] as const) {
    const detect = completion('song')
    for (const p of [50250, 51000, 51750, 52500]) detect(play(p), p)
    assert.equal(detect(end, at), false)
    assert.equal(detect(interruption, at + 10), false)
    assert.equal(detect(end, poll, 'poll'), false)
  }
  for (const positions of [
    [52000, 52500],
    [10000, 52500],
    [50000, 50750, 51500, 4000],
  ]) {
    const detect = completion('song')
    positions.forEach((p, i) => detect(play(p), 52500 - (positions.length - i - 1) * 750))
    assert.equal(detect(end, 53000), false)
    assert.equal(detect(end, 53375, 'poll'), false)
  }
})

test('a resumed terminal sample cannot revive duration confirmation', () => {
  const detect = completion('song')
  for (const p of [50250, 51000, 51750, 52500]) detect(durationSample(p), p)
  const reset = durationSample(0, 51306, true)
  assert.equal(detect(reset, 53000), false)
  assert.equal(detect(durationSample(53000), 53005), false)
  assert.equal(detect(reset, 53010), false)
  assert.equal(detect(reset, 53385, 'poll'), false)
})

test('long track reset requires valid duration and fresh samples even after a terminal plateau', () => {
  const end = durationSample(0, 239999, true)
  for (const interruption of [
    undefined,
    durationSample(0, 0, true),
    durationSample(0, NaN, true),
    durationSample(0, 241000, true),
    durationSample(0, 239999, true, false, 'old'),
  ]) {
    const detect = completion('song')
    for (const pos of [237000, 237750, 238500, 239250, 240000])
      detect(durationSample(pos, 240000), pos)
    assert.equal(detect(end, 242000), false)
    if (interruption) assert.equal(detect(interruption, 242040), false)
    assert.equal(detect(end, 242375, 'poll'), !interruption)
    assert.equal(detect(end, 242500, 'poll'), false)
  }
})

// Spotify plays one track per command. At its natural end the SDK either
// autoplays an unrelated track or moves to a track it already queued, and the
// completion engine stops tracking once the current URI changes. The handover
// check must catch both, or the room never advances to its next request.
const sdk = (current: string | undefined, previous: string[] = [], paused = false) => ({
  paused,
  position: 1000,
  duration: 200000,
  track_window: {
    current_track: current ? { uri: current } : undefined,
    previous_tracks: previous.map((uri) => ({ uri })),
  },
})

test('handover advances when Spotify autoplays past the finished track', () => {
  const finished = 'spotify:track:finished'
  assert.deepEqual(handover(finished, sdk('spotify:track:radio', [finished]), []), {
    advance: true,
  })
  // Autoplay may already have paused on the new track; it still left ours.
  assert.deepEqual(handover(finished, sdk('spotify:track:radio', [finished], true), []), {
    advance: true,
  })
})

test('handover adopts a queued request that Spotify is already playing', () => {
  const finished = 'spotify:track:finished'
  const queued = 'spotify:track:queued'
  assert.deepEqual(handover(finished, sdk(queued, [finished]), [queued]), {
    advance: true,
    alreadyPlayingUri: queued,
  })
})

test('handover waits while the room track is still current or the state is unknown', () => {
  const track = 'spotify:track:now'
  assert.deepEqual(handover(track, sdk(track, ['spotify:track:before']), []), { advance: false })
  assert.deepEqual(handover(track, null, []), { advance: false })
  assert.deepEqual(handover(track, sdk(undefined, [track]), []), { advance: false })
  // A different track without ours in history is not our completion, for
  // example another app took over the device before ours ever played.
  assert.deepEqual(handover(track, sdk('spotify:track:other', ['spotify:track:x']), []), {
    advance: false,
  })
})

// Regression guard. The page wires this observer to every SDK event and poll;
// fc4e530 rewrote the page and silently dropped both the autoplay handover and
// the null-state guard. Keeping the whole decision here keeps it under test.
const observe = (queued: string[] = []) => {
  const finishes: Array<string | undefined> = []
  const check = trackObserver('one', {
    queued: () => queued,
    finish: (uri) => finishes.push(uri),
  })
  return { check, finishes }
}
const playing = (position: number, paused = false, uri = 'one', previous: string[] = []) => ({
  paused,
  position,
  duration: 53000,
  track_window: {
    current_track: { uri },
    previous_tracks: previous.map((entry) => ({ uri: entry })),
  },
})

test('the track observer finishes once at a natural end, even with null states in between', () => {
  const { check, finishes } = observe()
  for (const at of [50100, 50850, 51600, 52350]) {
    check(playing(at), 'poll', at)
    check(null, 'poll', at + 10)
  }
  check(playing(0, true), 'event', 53010)
  check(null, 'poll', 53020)
  check(playing(0, true), 'event', 53011)
  check(playing(0, true), 'poll', 53760)
  assert.deepEqual(finishes, [undefined])
  check(playing(0, true), 'poll', 54510)
  assert.deepEqual(finishes, [undefined], 'never finishes twice')
})

test('the track observer hands over when the song ends into Spotify autoplay', () => {
  const { check, finishes } = observe(['queued'])
  check(playing(50100), 'poll', 50100)
  check(playing(1500, false, 'autoplay', ['one']), 'event', 53100)
  assert.deepEqual(finishes, [undefined])
  check(playing(2250, false, 'autoplay', ['one']), 'poll', 53850)
  assert.deepEqual(finishes, [undefined], 'never finishes twice')
})

test('the track observer adopts a queued request Spotify already started', () => {
  const { check, finishes } = observe(['queued'])
  check(playing(100, false, 'queued', ['one']), 'event', 1000)
  assert.deepEqual(finishes, ['queued'])
})

test('the track observer ignores unrelated tracks and lone resets', () => {
  const { check, finishes } = observe()
  check(playing(50100), 'poll', 50100)
  check(playing(100, false, 'other', ['elsewhere']), 'event', 50200)
  check(playing(0, true), 'event', 50300)
  check(playing(0, true), 'poll', 51050)
  assert.deepEqual(finishes, [])
})

// Real short songs for auto-advance checks: Napalm Death, "You Suffer"
// (spotify:track:5oD2Z1OOx1Tmcu2mc9sLY2, 4933 ms) and "You Suffer Pt. 2"
// (spotify:track:1TrG6RABvqwSCtBOltsQ7p, 14200 ms). The page polls every
// PLAYBACK_POLL_MS, so a 4.9-second song leaves only a handful of samples.
for (const [title, uri, duration] of [
  ['You Suffer', 'spotify:track:5oD2Z1OOx1Tmcu2mc9sLY2', 4933],
  ['You Suffer Pt. 2', 'spotify:track:1TrG6RABvqwSCtBOltsQ7p', 14200],
] as const) {
  test(`the track observer confirms the natural end of "${title}" from live polls`, () => {
    const finishes: Array<string | undefined> = []
    const check = trackObserver(uri, { queued: () => [], finish: (next) => finishes.push(next) })
    const window = { current_track: { uri }, previous_tracks: [] }
    // Playback starts at t=0; the SDK announces it, then the page polls.
    check({ paused: false, position: 0, duration, track_window: window }, 'event', 0)
    let at = PLAYBACK_POLL_MS
    for (; at < duration; at += PLAYBACK_POLL_MS) {
      check({ paused: false, position: at, duration, track_window: window }, 'poll', at)
    }
    assert.deepEqual(finishes, [], 'no finish while the song is playing')
    // At the end Spotify pauses at zero. The page keeps polling; a poll at
    // least 250 ms after that reset confirms, and only once.
    const ended = { paused: true, position: 0, duration, track_window: window }
    check(ended, 'event', duration + 20)
    for (const poll of [at, at + PLAYBACK_POLL_MS, at + 2 * PLAYBACK_POLL_MS]) {
      check(ended, 'poll', poll)
    }
    assert.deepEqual(finishes, [undefined])
  })
}

test('the track observer treats a relinked copy of the track as the track itself', () => {
  const linked = (position: number, paused = false, previous: object[] = []) => ({
    paused,
    position,
    duration: 53000,
    track_window: {
      current_track: { uri: 'copy', linked_from: { uri: 'one' } },
      previous_tracks: previous,
    },
  })
  const natural = observe()
  for (const at of [50100, 50850, 51600, 52350]) natural.check(linked(at), 'poll', at)
  natural.check(linked(0, true), 'event', 53010)
  natural.check(linked(0, true), 'poll', 53760)
  assert.deepEqual(natural.finishes, [undefined], 'natural end of a relinked copy')
  const autoplay = observe()
  autoplay.check(linked(50100), 'poll', 50100)
  autoplay.check(
    {
      ...playing(1500, false, 'autoplay'),
      track_window: {
        current_track: { uri: 'autoplay' },
        previous_tracks: [{ uri: 'copy', linked_from: { uri: 'one' } }],
      },
    },
    'event',
    53100,
  )
  assert.deepEqual(autoplay.finishes, [undefined], 'autoplay after a relinked copy')
})

test('the track observer reports each observation and its outcome when traced', () => {
  const entries: Array<{ outcome: string; via: string; current?: string }> = []
  const check = trackObserver('one', {
    queued: () => [],
    finish: () => {},
    trace: (entry) => entries.push(entry),
  })
  check(null, 'poll', 1)
  check(playing(100), 'poll', 2)
  check(playing(1500, false, 'autoplay', ['one']), 'event', 3)
  check(playing(2250, false, 'autoplay', ['one']), 'poll', 4)
  assert.deepEqual(
    entries.map(({ outcome, via, current }) => [outcome, via, current]),
    [
      ['null', 'poll', undefined],
      ['waiting', 'poll', 'one'],
      ['handover', 'event', 'autoplay'],
      ['after-finish', 'poll', 'autoplay'],
    ],
  )
})

// PR #280 (961ddaa) advanced the queue with trackCompletion(); b346d4f swapped
// it for completion() alone, which needs dense, regular polls and never
// confirmed a natural end with the real SDK. These cases fail without it.
test('the track observer finishes from sparse real-SDK evidence, as PR #280 did', () => {
  // Only the SDK's own events: playing from the start, then paused at zero.
  const events = observe()
  events.check(playing(0), 'event', 1000)
  events.check(playing(0, true), 'event', 54100)
  assert.deepEqual(events.finishes, [undefined], 'start and end events alone')
  // Throttled background-tab polls, one every few seconds.
  const throttled = observe()
  for (const at of [40000, 44000, 48000, 52000]) throttled.check(playing(at), 'poll', at)
  throttled.check(playing(0, true), 'poll', 53400)
  assert.deepEqual(throttled.finishes, [undefined], 'throttled polls')
  // Position held at the duration while paused also counts.
  const held = observe()
  held.check(playing(52000), 'poll', 52000)
  held.check(playing(53000, true), 'event', 53050)
  assert.deepEqual(held.finishes, [undefined], 'paused at the duration')
})

test('the track observer does not mistake a mid-song pause or an early stop for the end', () => {
  const paused = observe()
  paused.check(playing(10000), 'poll', 10000)
  paused.check(playing(10500, true), 'event', 10500)
  paused.check(playing(10500, true), 'poll', 60000)
  assert.deepEqual(paused.finishes, [], 'mid-song pause')
  const early = observe()
  early.check(playing(10000), 'poll', 10000)
  early.check(playing(0, true), 'event', 11000)
  assert.deepEqual(early.finishes, [], 'reset to zero long before the predicted end')
})
