import type { Knex } from 'knex'

// MU0d: per-account snapshots of synced Spotify playlists and their track
// metadata, bounded by MAX_SYNCED_PLAYLISTS / MAX_TRACKS_PER_PLAYLIST in
// shared. Display-and-seed only in this merge unit: playlist content never
// reaches the model until MU2b behind its kill-switch.
export async function up(knex: Knex): Promise<void> {
  const hasPlaylists = await knex.schema.hasTable('spotify_playlists')
  if (!hasPlaylists) {
    await knex.schema.createTable('spotify_playlists', (table) => {
      table.string('id', 64).primary()
      table
        .string('account_id', 64)
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
        .index()
      table.string('provider', 16).notNullable().defaultTo('spotify')
      table.string('provider_playlist_id', 128).notNullable()
      table.string('name', 255).notNullable()
      table.timestamp('synced_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable().index()
      table.unique(['account_id', 'provider_playlist_id'])
    })
  }
  const hasPlaylistTracks = await knex.schema.hasTable('spotify_playlist_tracks')
  if (!hasPlaylistTracks) {
    await knex.schema.createTable('spotify_playlist_tracks', (table) => {
      table.string('id', 64).primary()
      table
        .string('playlist_id', 64)
        .notNullable()
        .references('id')
        .inTable('spotify_playlists')
        .onDelete('CASCADE')
        .index()
      table.string('provider_track_id', 128).notNullable()
      table.string('uri', 128).notNullable()
      table.string('title', 255).notNullable()
      table.string('artist', 255).notNullable()
      table.string('preview_url', 512).nullable()
      table.integer('duration_ms').nullable()
      table.integer('position').notNullable().defaultTo(0)
    })
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('spotify_playlist_tracks')
  await knex.schema.dropTableIfExists('spotify_playlists')
}
