import type { Knex } from 'knex'

const previous = ['room_id', 'track_id']
const scoped = ['room_id', 'dj', 'track_id']

export async function up(knex: Knex): Promise<void> {
  await knex('queue_items')
    .whereNull('dj')
    .update({
      dj: knex('rooms').select('dj').where('rooms.id', knex.ref('queue_items.room_id')),
    })
  await knex.schema.alterTable('queue_items', (table) => {
    table.dropNullable('dj')
    table.dropUnique(previous)
    table.unique(scoped)
  })
}

export async function down(knex: Knex): Promise<void> {
  const counts = knex('queue_items').groupBy(previous).count('* as copies')
  if (await knex.from(counts.as('requests')).where('copies', '>', 1).first()) {
    throw new Error('Resolve tracks queued by multiple DJs before rolling back DJ queues')
  }
  await knex.schema.alterTable('queue_items', (table) => {
    table.dropUnique(scoped)
    table.unique(previous)
    table.setNullable('dj')
  })
}
