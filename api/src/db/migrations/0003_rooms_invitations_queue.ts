import type { Knex } from 'knex'

export async function up(knex: Knex): Promise<void> {
  const hasRooms = await knex.schema.hasTable('rooms')
  if (!hasRooms) {
    await knex.schema.createTable('rooms', (table) => {
      table.string('id', 64).primary()
      table
        .string('owner_id', 64)
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
        .index()
      table.string('host_key', 128).notNullable()
      table.string('guest_key', 128).notNullable().unique().index()
      table.string('dj', 64).notNullable()
      table.string('current_track', 64).notNullable()
      table.integer('revision').notNullable().defaultTo(1)
      table.bigInteger('expires_at').notNullable().index()
      table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
      table.timestamp('updated_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
    })
  }

  const hasMemberships = await knex.schema.hasTable('memberships')
  if (!hasMemberships) {
    await knex.schema.createTable('memberships', (table) => {
      table.string('id', 64).primary()
      table
        .string('room_id', 64)
        .notNullable()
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
      table.string('role', 32).notNullable().defaultTo('guest')
      table.timestamp('joined_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
      table.unique(['room_id', 'account_id'])
    })
  }

  const hasInvitations = await knex.schema.hasTable('invitations')
  if (!hasInvitations) {
    await knex.schema.createTable('invitations', (table) => {
      table.string('id', 64).primary()
      table
        .string('room_id', 64)
        .notNullable()
        .references('id')
        .inTable('rooms')
        .onDelete('CASCADE')
        .index()
      table.string('token', 128).notNullable().unique().index()
      table.boolean('revoked').notNullable().defaultTo(false)
      table.bigInteger('expires_at').notNullable().index()
      table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
    })
  }

  const hasQueueItems = await knex.schema.hasTable('queue_items')
  if (!hasQueueItems) {
    await knex.schema.createTable('queue_items', (table) => {
      table.string('id', 64).primary()
      table
        .string('room_id', 64)
        .notNullable()
        .references('id')
        .inTable('rooms')
        .onDelete('CASCADE')
        .index()
      table.string('track_id', 64).notNullable()
      table
        .string('added_by', 64)
        .nullable()
        .references('id')
        .inTable('accounts')
        .onDelete('SET NULL')
      table.integer('position').notNullable()
      table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
      table.unique(['room_id', 'track_id'])
      table.index(['room_id', 'position'])
    })
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('queue_items')
  await knex.schema.dropTableIfExists('invitations')
  await knex.schema.dropTableIfExists('memberships')
  await knex.schema.dropTableIfExists('rooms')
}
