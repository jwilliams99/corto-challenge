import type { ConnectionStatus, Track } from '@encore/contracts'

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

export function canCreateDj(count: number, maxAllowed = 3): boolean {
  return count < maxAllowed
}

export function djSlotLabel(count: number, maxAllowed = 3): string {
  if (count >= maxAllowed) {
    return `${count} / ${maxAllowed} DJ slots used (maximum reached)`
  }
  return `${count} / ${maxAllowed} DJ slots used`
}

export function formatDiscoveryPosture(posture: string): string {
  if (!posture) return 'Balanced'
  return posture.charAt(0).toUpperCase() + posture.slice(1).toLowerCase()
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

export function nextTrack(
  tracks: readonly Track[],
  current: Track | undefined,
  requests: readonly string[],
): Track | undefined {
  const first = tracks
    .filter((track) => track.id !== current?.id)
    .find((track) => requests.includes(track.id))
  if (first) return first
  const index = current ? tracks.indexOf(current) : -1
  return tracks[(index + 1) % tracks.length]
}
