import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import '@vidstack/react/player/styles/default/theme.css';
import '@vidstack/react/player/styles/default/layouts/video.css';
import { MediaPlayer, MediaProvider, isDASHProvider, type MediaPlayerInstance } from '@vidstack/react';
import { defaultLayoutIcons, DefaultVideoLayout } from '@vidstack/react/player/layouts/default';
import type { usePosition } from '../watching/usePosition';
import { useRotateToFullscreen } from './useRotateToFullscreen';

// Safari, and every browser on an iPhone, cannot play the encrypted DASH stream but plays HLS itself.
// canPlayType does not tell them apart: Chrome also answers "maybe" for HLS.
const needsNativeHLS = navigator.vendor.startsWith('Apple');
export const playlistName = needsNativeHLS ? 'master.m3u8' : 'manifest.mpd';

interface Props {
  player: RefObject<MediaPlayerInstance>;
  src: string;
  videoId: string;
  title: string;
  position: ReturnType<typeof usePosition>;
  onEnded: () => void;
}

// The layout with large buttons for fingers, also on a phone on its side. A mouse gets the other one in a small window too.
const isSmall = ({ width, height }: { width: number; height: number }) => width < 576 || (height < 380 && window.matchMedia('(pointer: coarse)').matches);

/**
 * For DASH the player says that it can play once it has read the manifest. It would then jump and start before
 * there is any video, which makes dash.js lose the jump or hang. The browser says it again when it is true.
 */
function ignoreEarlyCanPlay(event: Event) {
  if (!event.isTrusted && event.target instanceof HTMLVideoElement && event.target.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) event.stopImmediatePropagation();
}

const videoIn = (player: RefObject<MediaPlayerInstance>) => player.current?.el?.querySelector('video');

/** On the video itself: the player leaves out a position that its own, sometimes older, state says it is at or can not reach */
export function seek(player: RefObject<MediaPlayerInstance>, at: number) {
  const video = videoIn(player);
  if (!video) return;
  if (needsNativeHLS || !video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA || player.current?.state.started) video.currentTime = at;
  // dash.js breaks when it has to jump while it is still starting, and goes to the start position after that
  else video.addEventListener('playing', () => { video.currentTime = at; }, { once: true });
}

export const placeIn = (player: RefObject<MediaPlayerInstance>) => videoIn(player)?.currentTime ?? 0;

/**
 * Stays the same element when the next video of a playlist follows: a phone lets a video start by itself with
 * sound only in an element that the visitor has tapped before.
 */
export function VideoPlayer({ player, src, videoId, title, position, onEnded }: Props) {
  // The player may only get a DASH stream once it has the key for it
  const [unlocked, setUnlocked] = useState<string | null>(null);
  const begin = useRef<Awaited<ReturnType<typeof position.start>> | null>(null);
  const keys = useRef<Record<string, string>>({});
  const dash = useRef<any>(null);
  /** Where the first video starts. The player goes to this once, and to 0 without it. */
  const first = useRef<number>();
  const rotated = useRotateToFullscreen(player);
  /** The address of a video that the browser has given up on. The player itself would show that it is loading, for ever. */
  const [failed, setFailed] = useState<string | null>(null);
  const ready = needsNativeHLS ? src : unlocked;

  useEffect(() => {
    if (needsNativeHLS) return; // It fetches the key itself
    let current = true;
    const key = fetch(`/api/videos/${videoId}/drm-keys`)
      .then(res => res.json())
      .then(data => { if (data.keyId && data.key) keys.current[data.keyId] = data.key; })
      .catch(err => console.warn('No key found, playing without:', err));
    void Promise.all([position.start(), key]).then(([start]) => {
      if (!current) return;
      begin.current = start;
      unlock(dash.current);
      setUnlocked(src);
    });
    return () => { current = false; };
  }, [videoId, src, position.start]);

  useLayoutEffect(() => {
    document.addEventListener('canplay', ignoreEarlyCanPlay, true);
    return () => document.removeEventListener('canplay', ignoreEarlyCanPlay, true);
  }, []);

  useEffect(() => {
    const onError = (event: Event) => {
      const video = videoIn(player);
      // Without an address the player has only been emptied, for the next video
      if (event.target === video && video?.error && video.getAttribute('src')) setFailed(src);
    };
    document.addEventListener('error', onError, true);
    return () => document.removeEventListener('error', onError, true);
  }, [player, src]);

  const unlock = (instance: any) => {
    if (Object.keys(keys.current).length) instance?.setProtectionData({ 'org.w3.clearkey': { clearkeys: { ...keys.current } } });
  };

  const onSetup = (instance: any) => {
    dash.current = instance;
    unlock(instance);
    // dash.js breaks when it has to jump while it is still starting, so it gets the position with the address
    const attach = instance.attachSource.bind(instance);
    instance.attachSource = (address: string) => attach(address, begin.current?.position || undefined);
  };

  const onCanPlay = async () => {
    if (!needsNativeHLS) return begin.current?.go();
    const { position: at, go } = await position.start();
    // Unless the visitor was faster and has chosen a place
    if (at > 0 && placeIn(player) < 3) seek(player, at);
    go();
  };

  first.current ??= ready && begin.current ? begin.current.position : undefined;
  if (!ready) {
    return (
      <div role="status" aria-label="Loading" className="flex h-full w-full items-center justify-center bg-black">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" />
      </div>
    );
  }

  return (
    <div className={`relative bg-black flex items-center justify-center ${rotated ? 'player-filling' : 'w-full h-full'}`}>
      {failed === src && (
        <p role="alert" className="absolute inset-0 z-10 flex items-center justify-center bg-black p-6 text-center">
          This video could not be played. Load the page again, or download the video and play it from there.
        </p>
      )}
      <MediaPlayer
        ref={player}
        className="w-full h-full border-none rounded-none ring-0 outline-none"
        style={{ borderRadius: 0, border: 'none', maxWidth: '100%' }}
        src={ready}
        currentTime={first.current}
        title={title}
        autoPlay
        crossOrigin
        // Safari does not report it, and the player shows no controls until it knows
        streamType="on-demand"
        // Without this the player goes full screen on every play on a phone
        playsInline
        // The button turns an Android phone to landscape; after a rotation that lock would hide the turn back
        fullscreenOrientation={rotated ? 'none' : 'landscape'}
        preferNativeHLS={needsNativeHLS}
        onProviderSetup={(provider: any) => { if (isDASHProvider(provider)) onSetup(provider.instance); }}
        onCanPlay={onCanPlay}
        onTimeUpdate={({ currentTime }) => position.moved(currentTime)}
        onPause={position.save}
        onEnded={() => { position.moved(player.current?.duration ?? 0); position.save(); onEnded(); }}
      >
        <MediaProvider className="border-none rounded-none" />
        <DefaultVideoLayout icons={defaultLayoutIcons} smallLayoutWhen={isSmall} />
      </MediaPlayer>
    </div>
  );
}
