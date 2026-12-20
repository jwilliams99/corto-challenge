import type { Knex } from 'knex'

// Room track metadata for the real-track room contract (MU0a). No backfill:
// catalogue-era rooms hold fictional IDs only and expire via the TTL sweep.
export async function up(knex: Knex): Promise<void> {
  const hasRoomTracks = await knex.schema.hasTable('room_tracks')
  if (!hasRoomTracks) {
    await knex.schema.createTable('room_tracks', (table) => {
      table.string('id', 64).primary()
      table
        .string('room_id', 64)
        .notNullable()
        .references('id')
        .inTable('rooms')
        .onDelete('CASCADE')
        .index()
      table.string('track_id', 64).notNullable()
      table.string('provider', 32).notNullable()
      table.string('uri', 128).notNullable()
      table.string('title', 255).notNullable()
      table.string('artist', 255).notNullable()
      table.text('preview_url').nullable()
      table.integer('duration_ms').nullable()
      table.string('genre', 64).nullable()
      table.string('source', 32).notNullable() // 'seed' | 'host' | 'request'
      table
        .string('added_by', 64)
        .nullable()
        .references('id')
        .inTable('accounts')
        .onDelete('SET NULL')
      table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
      table.unique(['room_id', 'track_id'])
    })
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('room_tracks')
}
