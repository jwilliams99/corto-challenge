import type { Knex } from 'knex'

// MU5: durable UTC listening events with stable event_key identity so time
// windows can answer private history questions without collapsing repeat plays.
// Numbered 0011: 0010 is reserved for chat_messages on the concurrent branch.
export async function up(knex: Knex): Promise<void> {
  const hasListeningEvents = await knex.schema.hasTable('listening_events')
  if (!hasListeningEvents) {
    await knex.schema.createTable('listening_events', (table) => {
      table.uuid('id').primary().defaultTo(knex.fn.uuid())
      table
        .string('account_id', 64)
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
      table.string('provider', 32).notNullable()
      table.string('track_id', 64).notNullable()
      table.string('title', 256).notNullable()
      table.string('artist', 256).notNullable()
      table.timestamp('played_at', { useTz: true }).notNullable().index()
      table.string('event_key', 128).notNullable()
      table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
      table.unique(['account_id', 'provider', 'event_key'])
      table.index(['account_id', 'played_at'])
    })
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('listening_events')
}
