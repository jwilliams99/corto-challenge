import type { Knex } from 'knex'

// My music shows each muted song (and artist) with a cover. The cover is
// kept when muting; songs muted before this get the cover Encore already
// holds for them in room_tracks, so no Spotify lookup is needed.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('muted_tracks', (table) => {
    table.text('album_art_url').nullable()
  })
  await knex.schema.alterTable('muted_artists', (table) => {
    table.text('album_art_url').nullable()
  })
  await knex('muted_tracks')
    .whereNull('album_art_url')
    .update({
      album_art_url: knex('room_tracks')
        .select('album_art_url')
        .whereRaw('?? = ??', ['room_tracks.track_id', 'muted_tracks.track_id'])
        .whereNotNull('album_art_url')
        .limit(1),
    })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('muted_artists', (table) => table.dropColumn('album_art_url'))
  await knex.schema.alterTable('muted_tracks', (table) => table.dropColumn('album_art_url'))
}
