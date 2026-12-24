import { Hono } from 'hono';

import { PubSub } from '@google-cloud/pubsub';

import { db } from './db';
import { VideoRepository } from './repositories/VideoRepository';
import { StorageAdapter } from './adapters/StorageAdapter';
import { PubSubAdapter } from './adapters/PubSubAdapter';
import { VideoService } from './services/VideoService';
import { VideoController } from './controllers/VideoController';
import { createVideoRouter } from './routers/VideoRouter';
import { UploadService } from './services/UploadService';
import { createUploadRouter } from './routers/UploadRouter';
import { createStorageRouter } from './routers/StorageRouter';
import { LibraryService } from './services/LibraryService';
import { TranscodeProgress } from './services/transcodeProgress';
import { LibraryController } from './controllers/LibraryController';
import { createLibraryRouter } from './routers/LibraryRouter';
import { WatchingRepository } from './repositories/WatchingRepository';
import { PlaylistRepository } from './repositories/PlaylistRepository';
import { WatchingService } from './services/WatchingService';
import { PlaylistService } from './services/PlaylistService';
import { WatchingController } from './controllers/WatchingController';
import { createWatchingRouter } from './routers/WatchingRouter';
import { SettingsRepository } from './repositories/SettingsRepository';
import { AwakeService } from './services/AwakeService';
import { AwakeController } from './controllers/AwakeController';
import { createAwakeRouter } from './routers/AwakeRouter';
import { SecondDiskAdapter } from './adapters/SecondDiskAdapter';
import { SecondDiskService } from './services/SecondDiskService';
import { SettingsService } from './services/SettingsService';
import { SettingsController } from './controllers/SettingsController';
import { createSettingsRouter } from './routers/SettingsRouter';
import { onlyFromOwnPages } from './routers/answers';

const app = new Hono();
// Removed logger due to bun resolution error

// Bootstrapping Dependencies
const pubsubClient = new PubSub({ 
  apiEndpoint: process.env.PUBSUB_EMULATOR_HOST || 'pubsub-emulator:8085',
  projectId: process.env.GOOGLE_CLOUD_PROJECT || 'local-vod-project',
});
const videoRepo = new VideoRepository(db);

// StorageAdapter now mounts directly to /app/storage internally.
const storageRoot = process.env.STORAGE_ROOT_PATH || '/app/storage';
const storageAdapter = new StorageAdapter(storageRoot);

const pubSubAdapter = new PubSubAdapter(pubsubClient);
await pubSubAdapter.initializeClusterTopics();

const videoService = new VideoService(videoRepo, storageAdapter, pubSubAdapter);
const videoController = new VideoController(videoService);
const transcoding = new TranscodeProgress();
const watchingRepo = new WatchingRepository(db);
const library = new LibraryService(videoRepo, storageAdapter, transcoding, watchingRepo);
const watching = new WatchingController(new WatchingService(videoRepo, watchingRepo), new PlaylistService(new PlaylistRepository(db)));
const settingsRepo = new SettingsRepository(db);
// Only set by docker-compose.second-disk.yml
const secondDiskPath = process.env.SECOND_DISK_PATH;
const secondDisk = new SecondDiskService(secondDiskPath ? new SecondDiskAdapter(secondDiskPath) : undefined, videoRepo, storageAdapter, settingsRepo);
const videoRouter = createVideoRouter(videoController, videoRepo, pubSubAdapter, library, transcoding, () => void secondDisk.copySoon());

const uploadService = new UploadService(videoRepo, pubSubAdapter, storageRoot);
const cleanUp = async () => {
  await uploadService.removeAbandoned().catch(err => console.error('Could not remove abandoned uploads:', err));
  await library.emptyExpired().catch(err => console.error('Could not empty the trash:', err));
  await library.sweepPurged().catch(err => console.error('Could not remove the files of deleted videos:', err));
  await secondDisk.copySoon().catch(err => console.error('Could not copy to the second disk:', err));
};
cleanUp();
setInterval(cleanUp, 60 * 60 * 1000);

// Mount router
app.use('/api/*', onlyFromOwnPages);
app.route('/storage', createStorageRouter(storageRoot));
app.route('/api/uploads', createUploadRouter(uploadService));
app.route('/api/videos', videoRouter);
app.route('/api', createLibraryRouter(new LibraryController(library)));
app.route('/api', createWatchingRouter(watching));
app.route('/api', createAwakeRouter(new AwakeController(new AwakeService(settingsRepo))));
app.route('/api', createSettingsRouter(new SettingsController(new SettingsService(settingsRepo), secondDisk)));

app.get('/health', (c) => c.json({ status: 'ok' }));

export default {
  port: 3000,
  idleTimeout: 255, // maximum allowed by Bun
  maxRequestBodySize: 1024 * 1024 * 1024 * 2, // 2GB max upload size
  fetch: app.fetch,
};
