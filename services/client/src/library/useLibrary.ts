import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteOriginals, fetchVideos, moveToTrash, restoreVideos, retryVideo, type VideoData } from '../api';
import { count } from '../format';
import { useMessages } from '../ui/Messages';
import { isReady } from './status';

/** The videos, and what can be done with several of them. Stays while the visitor moves between pages. */
export function useLibrary() {
  const { notify, confirm } = useMessages();
  /** Null until the first answer */
  const [videos, setVideos] = useState<VideoData[] | null>(null);
  const [error, setError] = useState('');
  const asked = useRef(0);

  const refresh = useCallback(async () => {
    const turn = ++asked.current;
    try {
      const answer = await fetchVideos();
      if (turn !== asked.current) return; // A later question has a newer answer
      setVideos(answer);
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
    try {
      await work();
      return true;
    } catch (err: any) {
      notify({ text: err.message });
      return false;
    } finally {
      await refresh();
    }
  }, [notify, refresh]);

  const actions = useMemo(() => ({
    async trash(ids: string[]) {
      asked.current++; // An answer that is on its way still has them
      setVideos(now => now?.filter(v => !ids.includes(v.id)) ?? null);
      if (!(await change(() => moveToTrash(ids)))) return false;
      notify({
        text: ids.length === 1 ? 'Moved to the trash for 30 days' : `${ids.length} videos moved to the trash for 30 days`,
        action: { label: 'Undo', run: () => void change(() => restoreVideos(ids)) },
      });
      return true;
    },
    retry: (id: string) => change(() => retryVideo(id)),
    async deleteOriginals(chosen: VideoData[]) {
      const ids = chosen.filter(v => v.has_original && isReady(v)).map(v => v.id);
      if (!ids.length) return notify({ text: 'None of these has an original that can be deleted' });
      const agreed = await confirm({
        title: ids.length === 1 ? 'Delete the original file?' : `Delete ${ids.length} original files?`,
        text: 'You can keep watching and downloading the copies, but the original in full quality is gone. This can not be undone.',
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

  return { videos, error, refresh, ...actions };
}
