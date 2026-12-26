import { sql, type Kysely, type Selectable } from 'kysely'
import type { Database, VideoStatus, VideosTable } from '../db/types'
import { titleFrom } from '../services/titleFrom'

export type Video = Selectable<VideosTable>

export interface CreateVideoDTO {
  filename: string;
  gcs_path: string;
  size_bytes: string;
  metadata: Record<string, any>;
  resolution?: string;
}

export class VideoRepository {
  constructor(private readonly db: Kysely<Database>) {}

  async createVideo(dto: CreateVideoDTO) {
    return this.db
      .insertInto('videos')
      .values({
        filename: dto.filename,
        title: titleFrom(dto.filename),
        gcs_path: dto.gcs_path,
        size_bytes: dto.size_bytes,
        resolution: dto.resolution,
        metadata: JSON.stringify(dto.metadata),
        status: 'UPLOADED',
      })
      .returning(['id', 'filename', 'status'])
      .executeTakeFirstOrThrow()
  }

  async updateStatus(id: string, status: VideoStatus, details?: string) {
    // We update the video and insert a history record in one transaction
    return this.db.transaction().execute(async (trx) => {
      const { numUpdatedRows } = await trx
        .updateTable('videos')
        .set({ status, updated_at: new Date() })
        .where('id', '=', id)
        .executeTakeFirst()
      // Deleted for ever while a worker was still busy with it
      if (!numUpdatedRows) return false

      await trx
        .insertInto('pipeline_history')
        .values({
          video_id: id,
          status,
          details
        })
        .execute()
      return true
    })
  }

  async setRenditionTargets(id: string, targets: number[]) {
    // We update metadata with empty completed array and targets
    const video = await this.getVideo(id)
    const md = video?.metadata || {}
    md.target_resolutions = targets
    md.completed_resolutions = []
    
    return this.db.updateTable('videos')
      .set({ metadata: md as any })
      .where('id', '=', id)
      .execute()
  }

  async markRenditionComplete(id: string, resolution: number): Promise<boolean> {
    return this.db.transaction().execute(async (trx) => {
      const video = await trx
        .selectFrom('videos')
        .selectAll()
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst()

      if (!video) return false
      
      const md = video.metadata as any
      if (!md.completed_resolutions) md.completed_resolutions = []
      
      if (!md.completed_resolutions.includes(resolution)) {
          md.completed_resolutions.push(resolution)
      }

      await trx.updateTable('videos')
        .set({ metadata: md })
        .where('id', '=', id)
        .execute()
        
      // Check if targets matches completed
      const targets = md.target_resolutions || []
      return targets.length > 0 && targets.every((t: number) => md.completed_resolutions.includes(t))
    });
  }

  async getVideo(id: string) {
    return this.db
      .selectFrom('videos')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst()
  }

  /** A long step is still running: keeps the recovery from starting it a second time */
  async touch(id: string) {
    await this.db.updateTable('videos').set({ updated_at: new Date() }).where('id', '=', id).execute()
  }

  /** The two videos that last moved on or were reported on by a worker. The recovery sets videos back to UPLOADED, which is neither. */
  async getLastActive(): Promise<{ id: string; updated_at: Date }[]> {
    return this.db.selectFrom('videos').select(['id', 'updated_at']).where('status', '!=', 'UPLOADED')
      .orderBy('updated_at', 'desc').limit(2).execute()
  }

  async getHistory(id: string) {
    return this.db
      .selectFrom('pipeline_history')
      .select(['status', 'timestamp', 'details'])
      .where('video_id', '=', id)
      .orderBy('timestamp')
      .execute()
  }

  /** The history of several videos at once, oldest first */
  async getHistories(ids: string[]) {
    if (!ids.length) return []
    return this.db
      .selectFrom('pipeline_history')
      .select(['video_id', 'status', 'timestamp', 'details'])
      .where('video_id', 'in', ids)
      .orderBy('timestamp')
      .execute()
  }

  /** Newest first, without those in the trash */
  async getAllVideos() {
    return this.db
      .selectFrom('videos')
      .selectAll()
      .where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc')
      .execute()
  }

  /** Last deleted first */
  async getTrash() {
    return this.db
      .selectFrom('videos')
      .selectAll()
      .where('deleted_at', 'is not', null)
      .orderBy('deleted_at', 'desc')
      .execute()
  }

  /** Does not touch `updated_at`, which tells how a worker is doing */
  async edit(id: string, change: Partial<Pick<Video, 'title' | 'description' | 'filmed_at' | 'cover'>>) {
    if (!Object.keys(change).length) return
    await this.db.updateTable('videos').set(change).where('id', '=', id).execute()
  }

  /** What the file says about its date. A date that is already there may be the visitor's, and stays. */
  async setFilmedAtIfEmpty(id: string, filmedAt: string) {
    await this.db.updateTable('videos').set({ filmed_at: filmedAt }).where('id', '=', id).where('filmed_at', 'is', null).execute()
  }

  async markOriginalDeleted(id: string) {
    await this.db.updateTable('videos').set({ original_deleted_at: new Date() }).where('id', '=', id).execute()
  }

  /** The name of the copy on the second disk, or null when it is gone */
  async setCopied(id: string, name: string | null) {
    await this.db.updateTable('videos').set({ copied_at: name ? new Date() : null, copy_name: name }).where('id', '=', id).execute()
  }

  async moveToTrash(ids: string[], at: Date) {
    const rows = await this.db.updateTable('videos').set({ deleted_at: at })
      .where('id', 'in', ids).where('deleted_at', 'is', null).returning('id').execute()
    return rows.map(r => r.id)
  }

  async restore(ids: string[]) {
    const rows = await this.db.updateTable('videos').set({ deleted_at: null })
      .where('id', 'in', ids).where('deleted_at', 'is not', null).returning('id').execute()
    return rows.map(r => r.id)
  }

  /**
   * Forgets videos that are in the trash, and only those: one that was just restored stays. Remembers their
   * ids, so that files which a worker still writes can be removed later.
   */
  async purge(which: { ids: string[] } | { deletedBefore: Date }) {
    return this.db.transaction().execute(async (trx) => {
      let query = trx.deleteFrom('videos').where('deleted_at', 'is not', null)
      query = 'ids' in which ? query.where('id', 'in', which.ids) : query.where('deleted_at', '<', which.deletedBefore)
      const ids = (await query.returning('id').execute()).map(r => r.id)
      if (ids.length) {
        await trx.insertInto('purged_videos').values(ids.map(id => ({ id })))
          .onConflict(c => c.column('id').doUpdateSet({ purged_at: sql`now()` })).execute()
      }
      return ids
    })
  }

  async getPurged() {
    return this.db.selectFrom('purged_videos').selectAll().execute()
  }

  async forgetPurged(ids: string[]) {
    if (ids.length) await this.db.deleteFrom('purged_videos').where('id', 'in', ids).execute()
  }

  async updateMetadata(id: string, metadata: Record<string, any>) {
    return this.db.updateTable('videos')
      .set({ metadata: metadata as any, updated_at: new Date() })
      .where('id', '=', id)
      .execute()
  }

  async updateGcsPath(id: string, gcsPath: string) {
    return this.db.updateTable('videos')
      .set({ gcs_path: gcsPath, updated_at: new Date() })
      .where('id', '=', id)
      .execute()
  }
}
