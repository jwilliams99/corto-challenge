import type { Knex } from 'knex'

// DJ cover suggestions, kept so they survive restarts and are shared by every
// room. cover_artists records which artists were asked about (and when, so
// they are re-asked only after a while), covers the Spotify-confirmed covers
// those artists recorded, and room_covers which covers a room was shown.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('cover_artists', (table) => {
    table.string('artist_key', 255).primary()
    table.string('artist_name', 255).notNullable()
    table.timestamp('checked_at', { useTz: true }).notNullable()
  })
  await knex.schema.createTable('covers', (table) => {
    table.string('id', 64).primary()
    table
      .string('artist_key', 255)
      .notNullable()
      .references('artist_key')
      .inTable('cover_artists')
      .onDelete('CASCADE')
      .index()
    table.string('track_id', 64).notNullable()
    table.string('uri', 128).notNullable()
    table.string('title', 255).notNullable()
    table.string('artist', 255).notNullable()
    table.string('album_art_url', 512)
    table.string('preview_url', 512)
    table.integer('duration_ms')
    table.string('original_title', 255)
    table.string('original_artist', 255)
    table.integer('original_year')
    table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
    // Insertion order: covers saved together share one created_at.
    table.bigIncrements('seq', { primaryKey: false })
    table.unique(['artist_key', 'track_id'])
  })
  await knex.schema.createTable('room_covers', (table) => {
    table.string('room_id', 64).notNullable().references('id').inTable('rooms').onDelete('CASCADE')
    table
      .string('cover_id', 64)
      .notNullable()
      .references('id')
      .inTable('covers')
      .onDelete('CASCADE')
      .index()
    table.timestamp('suggested_at', { useTz: true }).notNullable()
    table.primary(['room_id', 'cover_id'])
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('room_covers')
  await knex.schema.dropTableIfExists('covers')
  await knex.schema.dropTableIfExists('cover_artists')
}
