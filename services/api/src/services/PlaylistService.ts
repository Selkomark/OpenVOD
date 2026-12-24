import type { PlaylistRepository } from '../repositories/PlaylistRepository';
import { RequestError } from './errors';

/** Playlists only point to videos: nothing here changes or deletes one */
export class PlaylistService {
  constructor(private readonly playlists: PlaylistRepository) {}

  list = () => this.playlists.getAll();

  async create(name: string, videoIds: string[] = []) {
    const playlist = await this.playlists.create(name);
    if (videoIds.length) await this.playlists.addVideos(playlist.id, videoIds);
    return playlist;
  }

  rename = async (id: string, name: string) => mustExist(await this.playlists.rename(id, name));
  remove = async (id: string) => mustExist(await this.playlists.remove(id));
  addVideos = async (id: string, videoIds: string[]) => mustExist(await this.playlists.addVideos(id, videoIds));
  removeVideos = async (id: string, videoIds: string[]) => mustExist(await this.playlists.removeVideos(id, videoIds));
  order = async (id: string, videoIds: string[]) => mustExist(await this.playlists.order(id, videoIds));
}

function mustExist(found: boolean) {
  if (!found) throw new RequestError(404, 'This playlist does not exist any more');
}
