import type { Knex } from 'knex'

export async function up(knex: Knex): Promise<void> {
  const hasUserProfiles = await knex.schema.hasTable('user_profiles')
  if (!hasUserProfiles) {
    await knex.schema.createTable('user_profiles', (table) => {
      table
        .string('account_id', 64)
        .primary()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
      table.text('top_genres').notNullable().defaultTo('[]')
      table.string('tempo_preference', 32).nullable()
      table.string('energy_preference', 32).nullable()
      table.string('discovery_posture', 32).notNullable().defaultTo('balanced')
      table.timestamp('updated_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
    })
  }

  const hasCustomDjs = await knex.schema.hasTable('custom_djs')
  if (!hasCustomDjs) {
    await knex.schema.createTable('custom_djs', (table) => {
      table.string('id', 64).primary()
      table
        .string('account_id', 64)
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('CASCADE')
        .index()
      table.string('name', 64).notNullable()
      table.string('prompt', 1000).nullable()
      table.string('style', 64).notNullable().defaultTo('General')
      table.timestamp('created_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
      table.timestamp('updated_at', { useTz: true }).defaultTo(knex.fn.now()).notNullable()
      table.unique(['account_id', 'name'])
    })
  }

  // Database-level enforcement check guaranteeing max 3 custom DJs per account
  await knex.raw(`
    CREATE OR REPLACE FUNCTION check_max_djs_per_account()
    RETURNS TRIGGER AS $$
    BEGIN
      -- Serialise concurrent inserts for the same account using parent-row lock
      PERFORM 1 FROM accounts WHERE id = NEW.account_id FOR UPDATE;

      IF (SELECT count(*) FROM custom_djs WHERE account_id = NEW.account_id) >= 3 THEN
        RAISE EXCEPTION 'Maximum of 3 custom DJs per account exceeded' USING ERRCODE = 'check_violation';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    DROP TRIGGER IF EXISTS trigger_check_max_djs_per_account ON custom_djs;
    CREATE TRIGGER trigger_check_max_djs_per_account
    BEFORE INSERT ON custom_djs
    FOR EACH ROW
    EXECUTE FUNCTION check_max_djs_per_account();
  `)
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    DROP TRIGGER IF EXISTS trigger_check_max_djs_per_account ON custom_djs;
    DROP FUNCTION IF EXISTS check_max_djs_per_account();
  `)
  await knex.schema.dropTableIfExists('custom_djs')
  await knex.schema.dropTableIfExists('user_profiles')
}
