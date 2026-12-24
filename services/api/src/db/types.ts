import type { Generated, JSONColumnType } from 'kysely'

export interface Database {
  videos: VideosTable;
  pipeline_history: PipelineHistoryTable;
  purged_videos: PurgedVideosTable;
  watch_progress: WatchProgressTable;
  playlists: PlaylistsTable;
  playlist_videos: PlaylistVideosTable;
  moments: MomentsTable;
  settings: SettingsTable;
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
  /** Set while there is a copy of the original on the second disk */
  copied_at: Date | null;
  copy_name: string | null;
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

export interface WatchProgressTable {
  video_id: string;
  /** Seconds from the start, 0 when there is nothing to go on with */
  position: number;
  /** The kind of device, such as "iPhone" */
  device: string;
  watched_at: Date | null;
  updated_at: Date;
}

export interface PlaylistsTable {
  id: Generated<string>;
  name: string;
  created_at: Generated<Date>;
}

export interface PlaylistVideosTable {
  playlist_id: string;
  video_id: string;
  position: number;
}

export interface MomentsTable {
  id: Generated<string>;
  video_id: string;
  /** Seconds from the start */
  at: number;
  name: string;
}

export interface SettingsTable {
  name: string;
  value: JSONColumnType<any>;
  updated_at: Generated<Date>;
}
