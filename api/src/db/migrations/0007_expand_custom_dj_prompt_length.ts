import type { Knex } from 'knex'

export async function up(knex: Knex): Promise<void> {
  const hasTable = await knex.schema.hasTable('custom_djs')
  if (hasTable) {
    await knex.schema.alterTable('custom_djs', (table) => {
      table.text('prompt').nullable().alter()
    })
  }
}

export async function down(knex: Knex): Promise<void> {
  const hasTable = await knex.schema.hasTable('custom_djs')
  if (hasTable) {
    await knex.raw('UPDATE custom_djs SET prompt = LEFT(prompt, 1000) WHERE LENGTH(prompt) > 1000')
    await knex.schema.alterTable('custom_djs', (table) => {
      table.string('prompt', 1000).nullable().alter()
    })
  }
}
