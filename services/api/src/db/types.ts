import type { Generated, JSONColumnType } from 'kysely'

export interface Database {
  videos: VideosTable;
  pipeline_history: PipelineHistoryTable;
  purged_videos: PurgedVideosTable;
}

export type VideoStatus = 'UPLOADED' | 'ANALYZING' | 'TRANSCODING' | 'TRANSCODED' | 'PACKAGING' | 'PACKAGED' | 'THUMBNAILING' | 'READY_TO_PUBLISH' | 'PUBLISHED' | 'ERROR'

export interface VideosTable {
  id: Generated<string>;
  filename: string;
  gcs_path: string;
  size_bytes: string;
  resolution: string | null;
  metadata: JSONColumnType<Record<string, any>>;
  status: VideoStatus;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  title: Generated<string>;
  description: Generated<string>;
  /** YYYY-MM-DD. Empty until the analyzer has read the file. */
  filmed_at: string | null;
  /** Empty for the first preview picture, "07" for another one, "own:<version>" for an own picture */
  cover: string | null;
  /** Set while the video is in the trash */
  deleted_at: Date | null;
  /** Set once only the copies for streaming and saving are left */
  original_deleted_at: Date | null;
}

export interface PurgedVideosTable {
  id: string;
  purged_at: Generated<Date>;
}

export interface PipelineHistoryTable {
  id: Generated<string>;
  video_id: string;
  status: VideoStatus;
  timestamp: Generated<Date>;
  details: string | null;
}
