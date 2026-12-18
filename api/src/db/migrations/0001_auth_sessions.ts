import type { Knex } from 'knex'

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('accounts', (table) => {
    table.string('id', 64).primary()
    table.string('spotify_id', 128).unique().nullable()
    table.string('name', 200).notNullable()
    table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
    table.timestamp('updated_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
  })

  await knex.schema.createTable('sessions', (table) => {
    table.string('key', 128).primary()
    table
      .string('account_id', 64)
      .notNullable()
      .references('id')
      .inTable('accounts')
      .onDelete('CASCADE')
      .index()
    table.text('access_token').notNullable()
    table.text('refresh_token').notNullable()
    table.bigInteger('token_expires_at').notNullable()
    table.bigInteger('expires_at').notNullable().index()
    table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
  })

  await knex.schema.createTable('listening_connections', (table) => {
    table
      .string('account_id', 64)
      .primary()
      .references('id')
      .inTable('accounts')
      .onDelete('CASCADE')
    table.string('provider', 32).defaultTo('listenbrainz').notNullable()
    table.string('username', 64).notNullable()
    table.boolean('share_for_ai').defaultTo(false).notNullable()
    table.timestamp('updated_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('listening_connections')
  await knex.schema.dropTableIfExists('sessions')
  await knex.schema.dropTableIfExists('accounts')
}
