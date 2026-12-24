import { z } from 'zod';
import type { PlaylistService } from '../services/PlaylistService';
import type { WatchingService } from '../services/WatchingService';
import { Id, parse, parseId } from './LibraryController';

const Seconds = z.number().min(0).max(7 * 24 * 60 * 60);
const Name = z.string().trim().min(1).max(100);
const Videos = z.object({ ids: z.array(Id).min(1).max(1000) });
const Position = z.object({ position: Seconds, device: z.string().trim().max(30) });
const Watched = z.object({ watched: z.boolean() });
const NewMoment = z.object({ at: Seconds, name: Name });
const NewPlaylist = z.object({ name: Name, ids: z.array(Id).max(1000).optional() });

/** Checks what a visitor sends, and passes it on */
export class WatchingController {
  constructor(private readonly watching: WatchingService, private readonly playlists: PlaylistService) {}

  setPosition(id: string, body: unknown) {
    const { position, device } = parse(Position, body);
    return this.watching.setPosition(parseId(id), position, device);
  }

  setWatched = (id: string, body: unknown) => this.watching.setWatched(parseId(id), parse(Watched, body).watched);

  moments = (id: string) => this.watching.moments(parseId(id));
  addMoment(id: string, body: unknown) {
    const { at, name } = parse(NewMoment, body);
    return this.watching.addMoment(parseId(id), at, name);
  }
  removeMoment = (id: string) => this.watching.removeMoment(parseId(id));

  listPlaylists = () => this.playlists.list();
  createPlaylist(body: unknown) {
    const { name, ids } = parse(NewPlaylist, body);
    return this.playlists.create(name, ids);
  }
  renamePlaylist = (id: string, body: unknown) => this.playlists.rename(parseId(id), parse(z.object({ name: Name }), body).name);
  removePlaylist = (id: string) => this.playlists.remove(parseId(id));
  addToPlaylist = (id: string, body: unknown) => this.playlists.addVideos(parseId(id), parse(Videos, body).ids);
  removeFromPlaylist = (id: string, body: unknown) => this.playlists.removeVideos(parseId(id), parse(Videos, body).ids);
  orderPlaylist = (id: string, body: unknown) => this.playlists.order(parseId(id), parse(Videos, body).ids);
}
