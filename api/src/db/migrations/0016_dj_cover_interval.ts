import type { Knex } from 'knex'

// Per-DJ cover suggestion interval in minutes: 0 turns cover suggestions off,
// NULL uses the configured default. The allowed values are frozen here and
// must match COVER_INTERVAL_MINUTES_CHOICES when this migration was written.
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('custom_djs', (table) => {
    table.smallint('cover_interval_minutes').nullable()
  })
  await knex.raw(
    'ALTER TABLE custom_djs ADD CONSTRAINT custom_djs_cover_interval_minutes_check CHECK (cover_interval_minutes IN (0, 15, 30, 60))',
  )
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('custom_djs', (table) => {
    table.dropColumn('cover_interval_minutes')
  })
}
