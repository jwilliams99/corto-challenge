import { createHash } from 'node:crypto'

/**
 * Computes a one-way SHA-256 hex digest for sensitive credentials stored at rest
 * (session keys, room host/guest tokens, invitation tokens).
 */
export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex')
}
