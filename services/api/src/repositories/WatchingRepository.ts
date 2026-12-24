import type { Kysely, Selectable } from 'kysely'
import type { Database, MomentsTable, WatchProgressTable } from '../db/types'

export type WatchProgress = Selectable<WatchProgressTable>
export type Moment = Selectable<MomentsTable>

/** Where the visitor is in each video, and the moments they marked */
export class WatchingRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async getAll() {
    return this.db.selectFrom('watch_progress').selectAll().execute()
  }

  async get(videoId: string) {
    return this.db.selectFrom('watch_progress').selectAll().where('video_id', '=', videoId).executeTakeFirst()
  }

  /** What is left out of the change stays as it is */
  async save(videoId: string, change: Partial<Pick<WatchProgress, 'position' | 'device' | 'watched_at'>>) {
    const row = { ...change, updated_at: new Date() }
    return this.db.insertInto('watch_progress')
      .values({ video_id: videoId, position: 0, device: '', ...row })
      .onConflict(c => c.column('video_id').doUpdateSet(row))
      .returningAll()
      .executeTakeFirstOrThrow()
  }

  async getMoments(videoId: string) {
    return this.db.selectFrom('moments').select(['id', 'at', 'name']).where('video_id', '=', videoId).orderBy('at').orderBy('name').execute()
  }

  async addMoment(videoId: string, at: number, name: string) {
    return this.db.insertInto('moments').values({ video_id: videoId, at, name }).returning(['id', 'at', 'name']).executeTakeFirstOrThrow()
  }

  async removeMoment(id: string) {
    const { numDeletedRows } = await this.db.deleteFrom('moments').where('id', '=', id).executeTakeFirst()
    return numDeletedRows > 0n
  }
}
