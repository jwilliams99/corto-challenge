import type { Knex } from 'knex'

export async function up(knex: Knex): Promise<void> {
  const hasQueueItems = await knex.schema.hasTable('queue_items')
  if (hasQueueItems) {
    const hasDj = await knex.schema.hasColumn('queue_items', 'dj')
    if (!hasDj) {
      await knex.schema.alterTable('queue_items', (table) => {
        table.string('dj', 64).nullable().index()
      })
    }
  }

  const hasChatMessages = await knex.schema.hasTable('chat_messages')
  if (hasChatMessages) {
    const hasDj = await knex.schema.hasColumn('chat_messages', 'dj')
    if (!hasDj) {
      await knex.schema.alterTable('chat_messages', (table) => {
        table.string('dj', 64).nullable().index()
      })
    }
  }
}

export async function down(knex: Knex): Promise<void> {
  const hasQueueItems = await knex.schema.hasTable('queue_items')
  if (hasQueueItems) {
    const hasDj = await knex.schema.hasColumn('queue_items', 'dj')
    if (hasDj) {
      await knex.schema.alterTable('queue_items', (table) => {
        table.dropColumn('dj')
      })
    }
  }

  const hasChatMessages = await knex.schema.hasTable('chat_messages')
  if (hasChatMessages) {
    const hasDj = await knex.schema.hasColumn('chat_messages', 'dj')
    if (hasDj) {
      await knex.schema.alterTable('chat_messages', (table) => {
        table.dropColumn('dj')
      })
    }
  }
}
