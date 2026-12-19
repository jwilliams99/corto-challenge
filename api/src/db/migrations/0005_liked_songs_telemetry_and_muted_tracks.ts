import type { Knex } from 'knex'

export async function up(knex: Knex): Promise<void> {
  const hasLikedSongs = await knex.schema.hasTable('liked_songs')
  if (!hasLikedSongs) {
    await knex.schema.createTable('liked_songs', (table) => {
      table.string('id', 64).primary()
      table
        .string('account_id', 64)
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
        .index()
      table.string('provider', 32).notNullable().defaultTo('spotify')
      table.string('provider_track_id', 128).notNullable()
      table.string('title', 255).notNullable()
      table.string('artist', 255).notNullable()
      table.timestamp('added_at', { useTz: true }).nullable()
      table.timestamp('synced_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
      table.unique(['account_id', 'provider', 'provider_track_id'])
    })
  }

  const hasDjTrackEvents = await knex.schema.hasTable('dj_track_events')
  if (!hasDjTrackEvents) {
    await knex.schema.createTable('dj_track_events', (table) => {
      table.string('id', 64).primary()
      table.string('room_id', 64).nullable().index()
      table
        .string('account_id', 64)
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
        .index()
      table.string('dj_id', 64).nullable()
      table.string('track_id', 128).notNullable().index()
      table.string('event', 32).notNullable() // 'recommended' | 'accepted' | 'skipped'
      table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
    })
  }

  const hasMutedTracks = await knex.schema.hasTable('muted_tracks')
  if (!hasMutedTracks) {
    await knex.schema.createTable('muted_tracks', (table) => {
      table.string('id', 64).primary()
      table
        .string('account_id', 64)
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
        .index()
      table.string('track_id', 128).notNullable().index()
      table.string('title', 255).notNullable()
      table.string('artist', 255).notNullable()
      table.string('reason', 255).nullable()
      table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
      table.timestamp('expires_at', { useTz: true }).nullable()
      table.unique(['account_id', 'track_id'])
    })
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('muted_tracks')
  await knex.schema.dropTableIfExists('dj_track_events')
  await knex.schema.dropTableIfExists('liked_songs')
}
