import React from 'react'
import type { PlaylistTrack } from '@encore/contracts'
import { playlistTrackButtonAriaLabel, playlistTrackButtonLabel } from './logic.ts'

export type PlaylistTrackButtonProps = {
  track: PlaylistTrack
  hasActiveRoom: boolean
  activeDjName?: string
  isAdding?: boolean
  isSeeding?: boolean
  disabled?: boolean
  onQueue: (track: PlaylistTrack) => void
  onSeed: (track: PlaylistTrack) => void
}

export function PlaylistTrackButton({
  track,
  hasActiveRoom,
  activeDjName,
  isAdding = false,
  isSeeding = false,
  disabled = false,
  onQueue,
  onSeed,
}: PlaylistTrackButtonProps): React.ReactElement {
  const isBusy = isAdding || isSeeding || disabled
  const label = playlistTrackButtonLabel({ hasActiveRoom, isAdding, isSeeding })
  const ariaLabel = playlistTrackButtonAriaLabel(track.title, hasActiveRoom)
  const title = hasActiveRoom
    ? activeDjName
      ? `Queue ${track.title} to DJ ${activeDjName}'s Encore queue`
      : `Queue ${track.title} to Encore room`
    : `Start room with ${track.title} as opener`

  return React.createElement(
    'button',
    {
      type: 'button',
      className: 'next',
      disabled: isBusy,
      'aria-label': ariaLabel,
      title,
      onClick: () => {
        if (hasActiveRoom) {
          onQueue(track)
        } else {
          onSeed(track)
        }
      },
    },
    label,
  )
}
