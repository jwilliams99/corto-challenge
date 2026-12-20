import type { Knex } from 'knex'

// Canonical actor-attributed playback telemetry (MU0e). Numbered 0008 rather
// than the plan's pre-assigned 0007: 0007 was consumed on the shared migration
// catalogue by an in-flight feature migration (owner-directed adjustment,
// 20 December 2026, superseding the parallel-execution deviation entry).
export async function up(knex: Knex): Promise<void> {
  const hasPlaybackEvents = await knex.schema.hasTable('playback_events')
  if (!hasPlaybackEvents) {
    await knex.schema.createTable('playback_events', (table) => {
      table.string('id', 64).primary()
      table
        .string('room_id', 64)
        .nullable()
        .references('id')
        .inTable('rooms')
        .onDelete('CASCADE')
        .index()
      table
        .string('account_id', 64)
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
        .index()
      table.string('actor_class', 16).notNullable() // 'host' | 'guest' | 'dj'
      table.string('track_id', 128).notNullable().index()
      table.string('kind', 32).notNullable() // canonical playback event kinds
      table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable().index()
    })
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('playback_events')
}
