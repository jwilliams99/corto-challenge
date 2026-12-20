import type { Knex } from 'knex'

// Party chat persistence (MU1b). Room-scoped chat-messages table following the
// Phase 3 rooms/memberships FK-cascade pattern used by 0006_room_tracks and
// 0008_playback_events.
export async function up(knex: Knex): Promise<void> {
  const hasChatMessages = await knex.schema.hasTable('chat_messages')
  if (!hasChatMessages) {
    await knex.schema.createTable('chat_messages', (table) => {
      table.string('id', 64).primary()
      table
        .string('room_id', 64)
        .notNullable()
        .references('id')
        .inTable('rooms')
        .onDelete('CASCADE')
        .index()
      table.string('sender', 16).notNullable() // 'human' | 'dj'
      table.string('sender_id', 64).notNullable().index()
      table.string('sender_name', 64).notNullable()
      table.text('text').notNullable()
      table.text('mentions').notNullable().defaultTo('[]')
      table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable().index()
      table.timestamp('deleted_at', { useTz: true }).nullable().index()
      table.index(['room_id', 'created_at'])
    })
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('chat_messages')
}
