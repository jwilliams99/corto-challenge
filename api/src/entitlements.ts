import { config, type Tier } from './config/index.ts'

// The only way code reads per-account limits and feature access.
//
// Today every account resolves to config().defaultTier. The signature is async
// so a later database-backed version (a `tiers` table and `accounts.tier`,
// operator-assigned, with a short time-based cache and the YAML tiers as the
// fallback) changes only this module. That version must also decide what
// happens to an account already above a lowered limit: existing items are
// kept, new ones are refused until it is back under the limit.
//
// Room-scoped limits use the room owner's entitlements; per-user limits use
// the acting account's.

export type Entitlements = {
  readonly tier: string
  readonly maxActiveRooms: number
  // Allowance at or below the database ceiling MAX_CUSTOM_DJS_PER_ACCOUNT.
  readonly maxCustomDjs: number
  readonly chatRatePerMinute: number
  readonly djInferencePerUserPerMinute: number
  readonly djInferencePerRoomPerMinute: number
  readonly playerTokenRatePerMinute: number
  readonly features: {
    // True only when the global kill-switch and the tier both allow it.
    readonly playlistEvidence: boolean
  }
}

function fromTier(name: string, tier: Readonly<Tier>, killSwitchOn: boolean): Entitlements {
  return {
    tier: name,
    maxActiveRooms: tier.maxActiveRooms,
    maxCustomDjs: tier.maxCustomDjs,
    chatRatePerMinute: tier.chatRatePerMinute,
    djInferencePerUserPerMinute: tier.djInferencePerUserPerMinute,
    djInferencePerRoomPerMinute: tier.djInferencePerRoomPerMinute,
    playerTokenRatePerMinute: tier.playerTokenRatePerMinute,
    features: { playlistEvidence: killSwitchOn && tier.features.playlistEvidence },
  }
}

export async function entitlementsFor(_accountId: string): Promise<Entitlements> {
  const settings = config()
  const name = settings.defaultTier
  return fromTier(name, settings.tiers[name], settings.dj.playlistEvidenceEnabled)
}
