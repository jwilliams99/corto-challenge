import type { Knex } from 'knex'

// Frozen literals: a migration records the ceiling at the time it ran and never
// reads shared constants or live config. The trigger created in 0004 already
// calls this function, so replacing the function body is enough.
const PREVIOUS_LIMIT = 3
const RAISED_LIMIT = 20

function limitFunction(limit: number): string {
  return `
    CREATE OR REPLACE FUNCTION check_max_djs_per_account() RETURNS TRIGGER AS $$
    BEGIN
      PERFORM 1 FROM accounts WHERE id = NEW.account_id FOR UPDATE;
      IF (SELECT count(*) FROM custom_djs WHERE account_id = NEW.account_id) >= ${limit} THEN
        RAISE EXCEPTION 'Maximum of ${limit} custom DJs per account exceeded' USING ERRCODE = 'check_violation';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
  `
}

export async function up(knex: Knex): Promise<void> {
  await knex.raw(limitFunction(RAISED_LIMIT))
}

export async function down(knex: Knex): Promise<void> {
  const crowded = await knex('custom_djs')
    .groupBy('account_id')
    .having(knex.raw('count(*) > ?', [PREVIOUS_LIMIT]))
    .select('account_id')
    .first()
  if (crowded) {
    throw new Error(
      `Remove custom DJs from accounts with more than ${PREVIOUS_LIMIT} custom DJs before rolling back the raised limit`,
    )
  }
  await knex.raw(limitFunction(PREVIOUS_LIMIT))
}
