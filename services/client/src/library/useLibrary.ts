import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { addToPlaylist, createPlaylist, deleteOriginals, deletePlaylist, fetchPlaylists, fetchVideos, moveToTrash, orderPlaylist, removeFromPlaylist, renamePlaylist, restoreVideos, retryVideo, setWatched, type Playlist, type VideoData, type Watch } from '../api';
import { count } from '../format';
import { useMessages } from '../ui/Messages';
import { isReady } from './status';

/** The videos, and what can be done with several of them. Stays while the visitor moves between pages. */
export function useLibrary() {
  const { notify, confirm } = useMessages();
  /** Null until the first answer */
  const [videos, setVideos] = useState<VideoData[] | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [error, setError] = useState('');
  const asked = useRef(0);
  /** Counts what was shown before the server knew, and what the server is still being told */
  const ahead = useRef(0);
  const telling = useRef(0);

  const refresh = useCallback(async (): Promise<void> => {
    const turn = ++asked.current;
    const before = ahead.current;
    try {
      const [answer, lists] = await Promise.all([fetchVideos(), fetchPlaylists()]);
      if (turn !== asked.current) return; // A later question has a newer answer
      // The answer may be from before a change. A change that is still being told asks again itself.
      if (ahead.current !== before) return telling.current ? undefined : void refresh();
      setVideos(answer);
      setPlaylists(lists);
      setError('');
    } catch (err: any) {
      if (turn === asked.current) setError(err.message);
    }
  }, []);

  // Often while something is being processed or can not be reached, and else when the visitor comes back to the page
  const waiting = !!error || !!videos?.some(v => !isReady(v) && v.status !== 'ERROR');
  useEffect(() => {
    void refresh();
    const again = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [refresh]);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 3000);
    return () => clearInterval(timer);
  }, [waiting, refresh]);

  /** Runs a change and tells when it fails. The list is then asked for again, so that it shows what is true. */
  const change = useCallback(async (work: () => Promise<unknown>) => {
    telling.current++;
    try {
      await work();
      return true;
    } catch (err: any) {
      notify({ text: err.message });
      return false;
    } finally {
      telling.current--;
      await refresh();
    }
  }, [notify, refresh]);

  /** Shows a new position without asking for the whole list */
  const setWatch = useCallback((id: string, watch: Watch) => {
    ahead.current++;
    setVideos(now => now?.map(v => (v.id === id ? { ...v, watch } : v)) ?? null);
  }, []);

  const actions = useMemo(() => ({
    async trash(ids: string[]) {
      ahead.current++;
      setVideos(now => now?.filter(v => !ids.includes(v.id)) ?? null);
      if (!(await change(() => moveToTrash(ids)))) return false;
      notify({
        text: ids.length === 1 ? 'Moved to the trash for 30 days' : `${ids.length} videos moved to the trash for 30 days`,
        action: { label: 'Undo', run: () => void change(() => restoreVideos(ids)) },
      });
      return true;
    },
    retry: (id: string) => change(() => retryVideo(id)),
    markWatched: (id: string, watched: boolean) => change(() => setWatched(id, watched)),
    async createPlaylist(name: string, ids: string[] = []) {
      let id: string | null = null;
      await change(async () => { id = (await createPlaylist(name, ids)).id; });
      return id;
    },
    renamePlaylist: (id: string, name: string) => change(() => renamePlaylist(id, name)),
    deletePlaylist: (id: string) => change(() => deletePlaylist(id)),
    /** Puts videos in a playlist or takes them out, and shows that at once */
    setInPlaylist(id: string, ids: string[], inside: boolean) {
      ahead.current++;
      setPlaylists(now => now.map(p => (p.id !== id ? p : { ...p, video_ids: inside ? [...p.video_ids, ...ids.filter(v => !p.video_ids.includes(v))] : p.video_ids.filter(v => !ids.includes(v)) })));
      return change(() => (inside ? addToPlaylist(id, ids) : removeFromPlaylist(id, ids)));
    },
    orderPlaylist(id: string, ids: string[]) {
      ahead.current++;
      setPlaylists(now => now.map(p => (p.id === id ? { ...p, video_ids: ids } : p)));
      return change(() => orderPlaylist(id, ids));
    },
    async deleteOriginals(chosen: VideoData[]) {
      const ids = chosen.filter(v => v.has_original && isReady(v)).map(v => v.id);
      if (!ids.length) return void notify({ text: 'None of these has an original that can be deleted' });
      const agreed = await confirm({
        title: ids.length === 1 ? 'Delete the original file?' : `Delete ${ids.length} original files?`,
        text: chosen.every(v => v.copied_at || !v.has_original)
          ? 'You can keep watching and downloading the copies. The original in full quality is then only on the second disk. This can not be undone.'
          : 'You can keep watching and downloading the copies, but the original in full quality is gone. This can not be undone.',
        action: ids.length === 1 ? 'Delete original' : 'Delete originals',
      });
      if (!agreed) return;
      await change(async () => {
        const { deleted, refused } = await deleteOriginals(ids);
        const kept = refused.length ? ` ${count(refused.length, 'original')} stayed, as there is no complete copy.` : '';
        notify({ text: `${count(deleted.length, 'original')} deleted.${kept}` });
      });
    },
  }), [change, confirm, notify]);

  /** The names of the playlists that a video is in */
  const playlistsOf = useCallback((id: string) => playlists.filter(p => p.video_ids.includes(id)).map(p => p.name), [playlists]);

  return { videos, playlists, playlistsOf, error, refresh, setWatch, ...actions };
}
