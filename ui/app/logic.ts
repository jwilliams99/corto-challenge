import type { ConnectionStatus, PlaylistTrack, RoomTrack, CustomDj } from '@encore/contracts'
import { MAX_CUSTOM_DJS_PER_ACCOUNT, presetDjs } from '@encore/contracts'

const authMessages: Record<string, string> = {
  denied: 'Spotify sign-in was cancelled.',
  invalid: 'The sign-in request expired. Please try again.',
  failed: 'Spotify sign-in failed. Please try again.',
  'not-allowed': 'Your Spotify account is not on this app’s approved-user list.',
}

const listenbrainzMessages: Record<string, string> = {
  denied: 'ListenBrainz sign-in was cancelled.',
  invalid: 'The ListenBrainz sign-in request expired. Please try again.',
  failed: 'ListenBrainz sign-in failed. Please try again.',
  'not-configured': 'ListenBrainz sign-in is not configured.',
}

export function authMessage(error: string | null): string {
  return (error && authMessages[error]) || ''
}

export function listenbrainzMessage(outcome: string | null): string {
  return (outcome && listenbrainzMessages[outcome]) || ''
}

export function connectedMessage(status: ConnectionStatus): string {
  if (!status.connected) return ''
  return status.shareForAi
    ? 'ListenBrainz connected with AI sharing on.'
    : 'ListenBrainz connected in display-only mode.'
}

export function isListeningView(search: string): boolean {
  return new URLSearchParams(search).get('view') === 'listening'
}

export function isProfileView(search: string): boolean {
  return new URLSearchParams(search).get('view') === 'profile'
}

export function canCreateDj(count: number, maxAllowed = MAX_CUSTOM_DJS_PER_ACCOUNT): boolean {
  return count < maxAllowed
}

export function djSlotLabel(count: number, maxAllowed = MAX_CUSTOM_DJS_PER_ACCOUNT): string {
  if (count >= maxAllowed) {
    return `${count} / ${maxAllowed} DJ slots used (maximum reached)`
  }
  return `${count} / ${maxAllowed} DJ slots used`
}

export function formatDiscoveryPosture(posture: string): string {
  if (!posture) return 'Balanced'
  return posture.charAt(0).toUpperCase() + posture.slice(1).toLowerCase()
}

export function resolveActiveDjReason(
  customDjs: readonly CustomDj[],
  activeDjName: string | undefined,
): string {
  if (activeDjName) {
    const custom = customDjs.find((d) => d.name === activeDjName)
    if (custom) {
      return custom.prompt
        ? `${custom.prompt} (Style: ${custom.style})`
        : `${custom.style} curation.`
    }
    const preset = presetDjs.find((p) => p.dj === activeDjName)
    if (preset) return preset.reason
  }
  return 'Curation with genre continuity.'
}

export function resolveNextRoomDj(
  currentRoomDj: string | undefined,
  selectedPresetDj?: string,
): string {
  if (selectedPresetDj) return selectedPresetDj
  return currentRoomDj ?? 'Roxy'
}

export function inviteToken(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('invite')
  return token && /^[\w-]{32}$/.test(token) ? token : null
}

export function recommendationSourceLabel(source: 'model' | 'fallback'): string {
  return source === 'model'
    ? 'Model insight · grounded evidence'
    : 'Fair rotation · deterministic fallback'
}

export function recommendationEvidenceLabel(
  source: 'model' | 'fallback',
  evidenceIds: readonly string[],
): string {
  return source === 'model' ? `Evidence: ${evidenceIds.join(', ')}` : 'No model inference used.'
}

// "Next" plays the first queued request — there is no fictional auto-rotation.
export function nextTrack(requestTracks: readonly RoomTrack[]): RoomTrack | undefined {
  return requestTracks[0]
}

// MU0c: canonical Spotify attribution link for a room track URI.
export function spotifyTrackUrl(uri: string): string {
  return `https://open.spotify.com/track/${uri.replace(/^spotify:track:/, '')}`
}

// MU0d: a browsed playlist track seeds a room through the same MU0a real-track
// contract as a resolved track; provider stays Spotify and optional metadata
// is omitted rather than fabricated.
export function playlistTrackToRoomTrack(track: PlaylistTrack): RoomTrack {
  return {
    id: track.id,
    provider: 'spotify',
    uri: track.uri,
    title: track.title,
    artist: track.artist,
    previewUrl: track.previewUrl ?? null,
    ...(track.durationMs === undefined ? {} : { durationMs: track.durationMs }),
  }
}

export function playlistSyncMessage(count: number): string {
  if (count === 0) return 'No playlists found on your Spotify account.'
  return `Synced ${count} playlist${count === 1 ? '' : 's'} from Spotify.`
}

export function listeningItemToPlaylistTrack(item: {
  id: string
  title: string
  artist: string
}): PlaylistTrack {
  const uri = item.id.startsWith('spotify:track:')
    ? item.id
    : `spotify:track:${item.id.replace(/[^A-Za-z0-9_-]/g, '') || 'track'}`
  return {
    id: item.id,
    uri,
    title: item.title,
    artist: item.artist,
  }
}

export function playlistTrackButtonLabel(options: {
  hasActiveRoom: boolean
  isAdding?: boolean
  isSeeding?: boolean
}): string {
  if (options.hasActiveRoom) {
    return options.isAdding ? 'Adding…' : 'Add to Encore playlist'
  }
  return options.isSeeding ? 'Seeding opener…' : 'Seed opener'
}

export function playlistTrackButtonAriaLabel(trackTitle: string, hasActiveRoom: boolean): string {
  return hasActiveRoom ? `Add ${trackTitle} to Encore playlist` : `Seed opener with ${trackTitle}`
}

export function playlistTrackAddedFeedback(trackTitle: string): string {
  return `Added ${trackTitle} to Encore queue.`
}

export function playlistTrackSeededFeedback(trackTitle: string): string {
  return `Party started from your playlist with ${trackTitle}.`
}

export async function queuePlaylistTrack<T = unknown, K = unknown>(
  callApi: (path: string, keys?: K, body?: object, method?: string) => Promise<T>,
  keys: K,
  track: PlaylistTrack,
): Promise<{ party: T; feedback: string }> {
  const roomTrack = playlistTrackToRoomTrack(track)
  const party = await callApi('party/requests', keys, {
    track: roomTrack,
  })
  return {
    party,
    feedback: playlistTrackAddedFeedback(track.title),
  }
}
