import type { Knex } from 'knex'

// Telemetry is kept forever (owner direction, 26 December 2026).
// - mute_events records every mute and unmute of a song or artist.
// - playback_events outlive their room: closing a party clears the room link
//   instead of deleting the events.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('mute_events', (table) => {
    table.string('id', 64).primary()
    table
      .string('account_id', 64)
      .notNullable()
      .references('id')
      .inTable('accounts')
      .onDelete('CASCADE')
      .index()
    table.string('action', 16).notNullable() // 'mute' | 'unmute'
    table.string('target', 16).notNullable() // 'song' | 'artist'
    table.string('track_id', 128) // songs
    table.string('artist_key', 255) // artists
    table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
    table.check("?? in ('mute', 'unmute')", ['action'], 'mute_events_action_check')
    table.check("?? in ('song', 'artist')", ['target'], 'mute_events_target_check')
  })
  await knex.schema.alterTable('playback_events', (table) => {
    table.dropForeign(['room_id'])
    table.foreign('room_id').references('id').inTable('rooms').onDelete('SET NULL')
  })
}

export async function down(knex: Knex): Promise<void> {
  // Events whose room has gone cannot point at it again: drop their room link
  // constraint back to the original cascade only once they are removed.
  await knex('playback_events').whereNull('room_id').delete()
  await knex.schema.alterTable('playback_events', (table) => {
    table.dropForeign(['room_id'])
    table.foreign('room_id').references('id').inTable('rooms').onDelete('CASCADE')
  })
  await knex.schema.dropTableIfExists('mute_events')
}
