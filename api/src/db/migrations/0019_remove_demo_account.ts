import type { Knex } from 'knex'

// Evaluator demo mode was removed (its sign-in route and sample data are
// gone), so the account it created can never sign in again. Remove it from
// every environment; its DJs, rooms, sessions and other rows go with it
// through the existing ON DELETE CASCADE / SET NULL foreign keys.
const DEMO_SPOTIFY_ID = 'demo-evaluator'

export async function up(knex: Knex): Promise<void> {
  await knex('accounts').where({ spotify_id: DEMO_SPOTIFY_ID }).delete()
}

// Nothing to restore: the demo feature no longer exists.
export async function down(): Promise<void> {}
