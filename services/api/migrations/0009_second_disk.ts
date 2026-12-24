import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await sql`ALTER TABLE videos ADD COLUMN IF NOT EXISTS copied_at timestamptz, ADD COLUMN IF NOT EXISTS copy_name text`.execute(db)
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`ALTER TABLE videos DROP COLUMN IF EXISTS copied_at, DROP COLUMN IF EXISTS copy_name`.execute(db)
}
