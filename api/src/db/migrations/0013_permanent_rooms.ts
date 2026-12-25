import type { Knex } from 'knex'

// Freeze the pre-workaround limit here so later policy changes cannot extend old grants.
const fourHours = 4 * 60 * 60 * 1000

export async function up(knex: Knex): Promise<void> {
  const invitations = await knex('invitations as i')
    .join('rooms as r', 'r.id', 'i.room_id')
    .where('i.revoked', false)
    .select('i.id', 'i.created_at', 'i.expires_at', 'r.expires_at as room_expiry')
  for (const invite of invitations) {
    const limit = Math.min(Number(invite.room_expiry), invite.created_at.getTime() + fourHours)
    if (Number(invite.expires_at) > limit) {
      await knex('invitations').where({ id: invite.id }).update({ expires_at: limit })
    }
  }

  await knex.schema.alterTable('rooms', (table) => {
    table.setNullable('current_track')
    table.dropColumn('expires_at')
  })
  // Old guest rows cannot prove which invite they joined with. Require a valid link to rejoin.
  await knex.schema.alterTable('memberships', (table) => {
    table
      .string('invitation_id', 64)
      .nullable()
      .references('id')
      .inTable('invitations')
      .onDelete('SET NULL')
  })
  await knex.schema.alterTable('room_tracks', (table) => {
    table.text('album_art_url').nullable()
  })
}

export async function down(knex: Knex): Promise<void> {
  if (await knex('rooms').whereNull('current_track').first('id')) {
    throw new Error('Choose a track for idle rooms before rolling back permanent rooms')
  }
  await knex.schema.alterTable('rooms', (table) => {
    table.dropNullable('current_track')
    table.bigInteger('expires_at').nullable().index()
  })
  await knex('rooms').update({ expires_at: Date.now() + fourHours })
  await knex.schema.alterTable('rooms', (table) => table.dropNullable('expires_at'))
  await knex.schema.alterTable('memberships', (table) => table.dropColumn('invitation_id'))
  await knex.schema.alterTable('room_tracks', (table) => table.dropColumn('album_art_url'))
}
