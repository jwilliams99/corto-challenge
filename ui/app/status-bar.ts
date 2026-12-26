// The status bar under the header is the one place room messages appear.
// Each message shows for at most STATUS_MESSAGE_MS, then clears. The bar
// keeps its height when empty, so messages never shift the page.
export { STATUS_MESSAGE_MS } from '@encore/contracts'

export type StatusBar = {
  text: string
  // Changes with every message, even a repeat, restarting its timer.
  seq: number
  // The text shown by playback, so clearing it never wipes another message.
  playback?: string
}

export const EMPTY_STATUS: StatusBar = { text: '', seq: 0 }

export function tellStatus(
  status: StatusBar,
  next: string | ((text: string) => string),
): StatusBar {
  const text = typeof next === 'function' ? next(status.text) : next
  // An updater that changes nothing keeps the current timer running.
  if (typeof next === 'function' && text === status.text) return status
  return { text, seq: status.seq + 1 }
}

export function showPlaybackStatus(status: StatusBar, text: string): StatusBar {
  return { ...tellStatus(status, text), playback: text }
}

export function clearPlaybackStatus(status: StatusBar): StatusBar {
  if (!status.playback || status.text !== status.playback) return { ...status, playback: undefined }
  return { text: '', seq: status.seq + 1 }
}
