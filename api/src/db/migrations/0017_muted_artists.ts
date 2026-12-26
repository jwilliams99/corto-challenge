import type { Knex } from 'knex'

// The host's private list of artists the DJ must never pick. Songs keep the
// existing muted_tracks table (0005). artist_key is the normalised name used
// for matching; artist_name is shown on My music.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('muted_artists', (table) => {
    table.string('id', 64).primary()
    table
      .string('account_id', 64)
      .notNullable()
      .references('id')
      .inTable('accounts')
      .onDelete('CASCADE')
      .index()
    table.string('artist_key', 255).notNullable()
    table.string('artist_name', 255).notNullable()
    table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
    table.unique(['account_id', 'artist_key'])
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('muted_artists')
}
