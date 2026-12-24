import { useCallback, useLayoutEffect, useRef } from 'react';
import { fetchVideo, savePosition, type VideoData, type Watch } from '../api';
import { deviceName } from './device';

const SAVE_EVERY = 10_000;
/** The player starts with the position from the list when the newest one takes longer */
const WAIT_FOR_NEWEST = 1500;

/**
 * Goes on where the visitor stopped, on whichever device, and remembers where they are now. Returns what the
 * player has to call.
 */
export function usePosition(video: VideoData | undefined, onSaved: (id: string, watch: Watch) => void) {
  const id = video?.id;
  /** Of the video that is playing. Nothing is saved before it went to its position, or the start would replace it. */
  const now = useRef({ id: '', position: 0, saved: 0, at: 0, started: false });
  const newest = useRef<Promise<number | null>>(Promise.resolve(null));
  const listed = useRef(0);
  listed.current = video?.watch.position ?? 0;
  const saved = useRef(onSaved);
  saved.current = onSaved;

  const save = useCallback(() => {
    const state = now.current;
    if (!state.started || Math.abs(state.position - state.saved) < 1) return;
    state.saved = state.position;
    state.at = Date.now();
    const of = state.id;
    // Not worth a message: the next one follows soon
    savePosition(of, state.position, deviceName()).then(watch => saved.current(of, watch), () => { if (now.current === state) state.saved = -1; });
  }, []);

  // Before the effects of the player, which asks where to start
  useLayoutEffect(() => {
    if (!id) return;
    now.current = { id, position: 0, saved: 0, at: Date.now(), started: false };
    newest.current = fetchVideo(id).then(v => v.watch.position, () => null);
    const onHide = () => { if (document.visibilityState === 'hidden') save(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    return () => {
      save();
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
    };
  }, [id, save]);

  /** Where to start. `go` is for when the player is there. */
  const start = useCallback(async () => {
    const state = now.current;
    const position = await Promise.race([newest.current, new Promise<null>(done => setTimeout(done, WAIT_FOR_NEWEST, null))]) ?? listed.current;
    return { position, go: () => { if (now.current === state) { state.position = state.saved = position; state.started = true; } } };
  }, []);

  const moved = useCallback((position: number) => {
    const state = now.current;
    if (!state.started) return;
    state.position = position;
    if (Date.now() - state.at > SAVE_EVERY) save();
  }, [save]);

  return { start, moved, save };
}
