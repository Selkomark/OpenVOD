import React, { useState, useEffect, useRef } from 'react';
import '@vidstack/react/player/styles/default/theme.css';
import '@vidstack/react/player/styles/default/layouts/video.css';
import { MediaPlayer, MediaProvider, isDASHProvider, type MediaPlayerInstance } from '@vidstack/react';
import { defaultLayoutIcons, DefaultVideoLayout } from '@vidstack/react/player/layouts/default';
import { useRotateToFullscreen } from './useRotateToFullscreen';

// Safari, and every browser on an iPhone, cannot play the encrypted DASH stream but plays HLS itself.
// canPlayType does not tell them apart: Chrome also answers "maybe" for HLS.
const needsNativeHLS = navigator.vendor.startsWith('Apple');
export const playlistName = needsNativeHLS ? 'master.m3u8' : 'manifest.mpd';

interface VideoPlayerProps {
  src: string;
  videoId: string;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({ src, videoId }) => {
  const [drmKeys, setDrmKeys] = useState<{ keyId: string; key: string } | null>(null);
  const player = useRef<MediaPlayerInstance>(null);
  const rotated = useRotateToFullscreen(player);

  useEffect(() => {
    if (needsNativeHLS) return; // It fetches the key itself
    fetch(`/api/videos/${videoId}/drm-keys`)
      .then(res => res.json())
      .then(data => {
        if (data.keyId && data.key) {
          setDrmKeys(data);
        }
      })
      .catch(err => console.warn('No DRM keys found, playing unprotected:', err));
  }, [videoId]);

  const onProviderSetup = (provider: any) => {
    if (isDASHProvider(provider) && drmKeys) {
      provider.instance?.setProtectionData({
        'org.w3.clearkey': {
          clearkeys: {
            [drmKeys.keyId]: drmKeys.key
          }
        }
      });
    }
  };

  // Wait for DRM keys before rendering the player
  if (!drmKeys && !needsNativeHLS) {
    return (
      <div className="w-full h-full bg-black flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-2 border-white/20 border-t-white rounded-full"></div>
      </div>
    );
  }

  return (
    <div className={`bg-black flex items-center justify-center ${rotated ? 'player-filling' : 'w-full h-full'}`}>
      <MediaPlayer 
        ref={player}
        className="w-full h-full border-none rounded-none ring-0 outline-none" 
        style={{ borderRadius: 0, border: 'none', maxWidth: '100%' }}
        src={src} 
        autoPlay 
        crossOrigin
        // Safari does not report it, and the player shows no controls until it knows
        streamType="on-demand"
        // Without this the player goes full screen on every play on a phone
        playsInline
        // The button turns an Android phone to landscape; after a rotation that lock would hide the turn back
        fullscreenOrientation={rotated ? 'none' : 'landscape'}
        preferNativeHLS={needsNativeHLS}
        onProviderSetup={onProviderSetup}
      >
        <MediaProvider className="border-none rounded-none" />
        <DefaultVideoLayout icons={defaultLayoutIcons} />
      </MediaPlayer>
    </div>
  );
};
