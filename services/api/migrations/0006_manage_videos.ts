import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  // The defaults let the previous version of the API go on working with this table
  await sql`
    ALTER TABLE videos
      ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS filmed_at date,
      ADD COLUMN IF NOT EXISTS cover text,
      ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
      ADD COLUMN IF NOT EXISTS original_deleted_at timestamptz
  `.execute(db)

  await sql`UPDATE videos SET title = coalesce(nullif(regexp_replace(filename, '\\.[A-Za-z0-9]{1,5}$', ''), ''), filename) WHERE title = ''`.execute(db)

  // Videos that were deleted for ever, until no worker can write files for them any more
  await sql`
    CREATE TABLE IF NOT EXISTS purged_videos (
      id uuid PRIMARY KEY,
      purged_at timestamptz NOT NULL DEFAULT now()
    )
  `.execute(db)
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`DROP TABLE IF EXISTS purged_videos`.execute(db)
  await sql`
    ALTER TABLE videos
      DROP COLUMN IF EXISTS title,
      DROP COLUMN IF EXISTS description,
      DROP COLUMN IF EXISTS filmed_at,
      DROP COLUMN IF EXISTS cover,
      DROP COLUMN IF EXISTS deleted_at,
      DROP COLUMN IF EXISTS original_deleted_at
  `.execute(db)
}
