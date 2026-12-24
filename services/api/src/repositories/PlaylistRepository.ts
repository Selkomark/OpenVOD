import { sql, type Kysely } from 'kysely'
import type { Database } from '../db/types'

export class PlaylistRepository {
  constructor(private readonly db: Kysely<Database>) {}

  /** With their videos in order. Those in the trash keep their place, but are left out. */
  async getAll() {
    const playlists = await this.db.selectFrom('playlists').select(['id', 'name']).orderBy('created_at').orderBy('id').execute()
    const videos = await this.db.selectFrom('playlist_videos')
      .innerJoin('videos', 'videos.id', 'playlist_videos.video_id')
      .where('videos.deleted_at', 'is', null)
      .select(['playlist_id', 'video_id'])
      .orderBy('position').orderBy('video_id')
      .execute()
    return playlists.map(playlist => ({ ...playlist, video_ids: videos.filter(v => v.playlist_id === playlist.id).map(v => v.video_id) }))
  }

  async create(name: string) {
    return this.db.insertInto('playlists').values({ name }).returning(['id', 'name']).executeTakeFirstOrThrow()
  }

  async rename(id: string, name: string) {
    const { numUpdatedRows } = await this.db.updateTable('playlists').set({ name }).where('id', '=', id).executeTakeFirst()
    return numUpdatedRows > 0n
  }

  async remove(id: string) {
    const { numDeletedRows } = await this.db.deleteFrom('playlists').where('id', '=', id).executeTakeFirst()
    return numDeletedRows > 0n
  }

  /** At the end, in the given order. Those that are in it already stay where they are, and unknown ones are skipped. */
  async addVideos(id: string, videoIds: string[]) {
    return this.change(id, async (trx) => {
      await sql`
        INSERT INTO playlist_videos (playlist_id, video_id, position)
        SELECT ${id}::uuid, videos.id, last.position + new.place::int
        FROM unnest(${videoIds}::uuid[]) WITH ORDINALITY AS new(id, place)
        JOIN videos ON videos.id = new.id
        CROSS JOIN (SELECT coalesce(max(position), 0) AS position FROM playlist_videos WHERE playlist_id = ${id}::uuid) AS last
        ON CONFLICT DO NOTHING
      `.execute(trx)
    })
  }

  async removeVideos(id: string, videoIds: string[]) {
    return this.change(id, async (trx) => {
      await trx.deleteFrom('playlist_videos').where('playlist_id', '=', id).where('video_id', 'in', videoIds).execute()
    })
  }

  /** Puts these first in the given order. Others, such as one that was just added on another device, stay in it. */
  async order(id: string, videoIds: string[]) {
    return this.change(id, async (trx) => {
      const rows = await trx.selectFrom('playlist_videos').select('video_id').where('playlist_id', '=', id).orderBy('position').orderBy('video_id').execute()
      const known = rows.map(r => r.video_id)
      const order = [...videoIds.filter(v => known.includes(v)), ...known.filter(v => !videoIds.includes(v))]
      if (!order.length) return
      await sql`
        UPDATE playlist_videos SET position = new.place
        FROM unnest(${order}::uuid[]) WITH ORDINALITY AS new(id, place)
        WHERE playlist_id = ${id}::uuid AND video_id = new.id
      `.execute(trx)
    })
  }

  /** One change of a playlist at a time. False when it does not exist. */
  private async change(id: string, work: (trx: Kysely<Database>) => Promise<void>) {
    return this.db.transaction().execute(async (trx) => {
      if (!await trx.selectFrom('playlists').select('id').where('id', '=', id).forUpdate().executeTakeFirst()) return false
      await work(trx)
      return true
    })
  }
}
