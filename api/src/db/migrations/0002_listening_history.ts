import type { Knex } from 'knex'

export async function up(knex: Knex): Promise<void> {
  const hasListeningItems = await knex.schema.hasTable('listening_items')
  if (!hasListeningItems) {
    await knex.schema.createTable('listening_items', (table) => {
      table.string('id', 64).primary()
      table
        .string('account_id', 64)
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
        .index()
      table.string('provider', 32).notNullable().index()
      table.string('item_key', 128).notNullable()
      table.string('title', 200).notNullable()
      table.string('artist', 200).notNullable()
      table.timestamp('played_at', { useTz: true }).nullable()
      table.timestamp('imported_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
      table.unique(['account_id', 'provider', 'item_key'])
      table.index(['account_id', 'provider', 'played_at'])
    })
  }

  const hasTrackPlays = await knex.schema.hasTable('track_plays')
  if (!hasTrackPlays) {
    await knex.schema.createTable('track_plays', (table) => {
      table.string('id', 64).primary()
      table
        .string('account_id', 64)
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
        .index()
      table.string('track_id', 64).notNullable().index()
      table.string('source', 32).notNullable()
      table.string('genre', 64).notNullable()
      table.timestamp('played_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable().index()
    })
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('track_plays')
  await knex.schema.dropTableIfExists('listening_items')
}
