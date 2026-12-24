/**
 * Removes the converted files that nobody needs any more, of videos from before OpenVOD did so by itself:
 *   docker compose exec api bun run remove-converted            only lists them
 *   docker compose exec api bun run remove-converted --remove   removes them
 */
import { StorageAdapter } from './adapters/StorageAdapter';
import { db } from './db';
import { VideoRepository } from './repositories/VideoRepository';
import { LibraryService } from './services/LibraryService';

const remove = process.argv.includes('--remove');
const library = new LibraryService(new VideoRepository(db), new StorageAdapter(process.env.STORAGE_ROOT_PATH || '/app/storage'));
const mb = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;

const found = await library.unneededConverted();
for (const video of found) {
  if (remove) await library.removeUnneededConverted(video.id);
  console.log(`${video.id}: ${remove ? 'removed' : 'would remove'} ${video.remove.map(size => `${size}p`).join(', ')} (${mb(video.bytes)}), kept ${video.keep}p`);
}
const total = mb(found.reduce((sum, video) => sum + video.bytes, 0));
console.log(remove ? `Freed ${total}.` : `${total} in ${found.length} videos. Nothing was removed: add --remove for that.`);
await db.destroy();
