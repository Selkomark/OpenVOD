import { Kysely, sql } from 'kysely'

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS watch_progress (
      video_id uuid PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
      position double precision NOT NULL DEFAULT 0,
      device text NOT NULL DEFAULT '',
      watched_at timestamptz,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `.execute(db)
  await sql`
    CREATE TABLE IF NOT EXISTS playlists (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `.execute(db)
  await sql`
    CREATE TABLE IF NOT EXISTS playlist_videos (
      playlist_id uuid NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      video_id uuid NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
      position integer NOT NULL,
      PRIMARY KEY (playlist_id, video_id)
    )
  `.execute(db)
  await sql`CREATE INDEX IF NOT EXISTS playlist_videos_video ON playlist_videos (video_id)`.execute(db)
  await sql`
    CREATE TABLE IF NOT EXISTS moments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      video_id uuid NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
      at double precision NOT NULL,
      name text NOT NULL
    )
  `.execute(db)
  await sql`CREATE INDEX IF NOT EXISTS moments_video ON moments (video_id, at)`.execute(db)
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`DROP TABLE IF EXISTS moments, playlist_videos, playlists, watch_progress`.execute(db)
}
