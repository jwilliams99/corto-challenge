import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initiateTrackPlayback } from './spotify-player.ts'

test('initiateTrackPlayback plays via Spotify SDK for Premium users when URI resolves', async () => {
  let requested = ''
  let payload = ''
  const mockFetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
    requested = String(url)
    payload = String(init?.body)
    return Response.json({ played: true }, { status: 200 })
  }) as typeof fetch

  const result = await initiateTrackPlayback({
    uri: 'spotify:track:123',
    previewUrl: 'https://p.scdn.co/preview',
    fetcher: mockFetcher,
  })

  assert.equal(result.mode, 'spotify-sdk')
  assert.equal(result.playing, true)
  assert.match(result.label, /Spotify Web Playback/)
  assert.equal(requested, '/api/spotify/play')
  assert.deepEqual(JSON.parse(payload), { uri: 'spotify:track:123' })
})

test('initiateTrackPlayback falls back to audio preview clip when Spotify Web Playback fails or non-Premium', async () => {
  const failingFetcher = (async () => {
    return Response.json({ played: false, error: 'Premium required' }, { status: 403 })
  }) as typeof fetch

  const result = await initiateTrackPlayback({
    uri: 'spotify:track:456',
    previewUrl: 'https://p.scdn.co/preview/456',
    fetcher: failingFetcher,
  })

  assert.equal(result.mode, 'audio-preview')
  assert.equal(result.playing, true)
  assert.match(result.label, /Audio Preview Clip/)
})

test('initiateTrackPlayback falls back to synth loop when no preview or URI is available', async () => {
  const result = await initiateTrackPlayback({})

  assert.equal(result.mode, 'synth-loop')
  assert.equal(result.playing, true)
  assert.match(result.label, /Synth Loop Fallback/)
})
