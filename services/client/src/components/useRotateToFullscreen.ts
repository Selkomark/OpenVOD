import { useEffect, useState, type RefObject } from 'react';
import type { MediaPlayerInstance } from '@vidstack/react';

/** What an iPhone offers instead of the Fullscreen API: the video element's own full screen. */
type IPhoneVideo = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
};

/**
 * On phones and tablets, turning to landscape while a video plays makes it full screen, and turning
 * back to portrait ends that again.
 *
 * An iPhone allows this only once that video has been told to play during a tap. A video that started by
 * itself has not, so there `rotated` tells the player to fill the visible page, and the
 * next tap on it opens the real full screen.
 */
export function useRotateToFullscreen(player: RefObject<MediaPlayerInstance>) {
  const [rotated, setRotated] = useState(false);

  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    const landscape = window.matchMedia('(orientation: landscape)');
    let startedHere = false;
    let resume = false;

    const getVideo = () => player.current?.el?.querySelector('video') as IPhoneVideo | null | undefined;

    const enterOnIPhone = (video: IPhoneVideo) => {
      try {
        video.webkitEnterFullscreen!();
        setRotated(false);
      } catch {
        setRotated(true);
      }
    };

    const onTurn = () => {
      const media = player.current;
      const video = getVideo();
      if (landscape.matches) {
        // Full screen that the user opened with the button stays theirs
        if (!media || media.state.paused || media.state.fullscreen) return;
        startedHere = true;
        if (!document.fullscreenEnabled && video?.webkitEnterFullscreen) return enterOnIPhone(video);
        setRotated(true);
        if (document.fullscreenEnabled) media.enterFullscreen().catch(() => {});
      } else if (startedHere) {
        startedHere = false;
        setRotated(false);
        if (document.fullscreenElement) media?.exitFullscreen().catch(() => {});
        else if (video?.webkitDisplayingFullscreen) {
          // An iPhone pauses the video when its full screen closes
          resume = !video.paused;
          video.webkitExitFullscreen?.();
        }
      }
    };

    const onTap = (event: TouchEvent) => {
      const video = getVideo();
      if (document.fullscreenEnabled || !video?.webkitEnterFullscreen || video.paused) return;
      if (!player.current?.el?.contains(event.target as Node)) return;
      // Playing again changes nothing for a playing video, but during a tap it lifts the iPhone's restriction
      video.play().catch(() => {});
      if (startedHere && !video.webkitDisplayingFullscreen) enterOnIPhone(video);
    };

    // Also when the visitor closes it with the iPhone's own button. This event does not bubble.
    const onEnd = () => {
      startedHere = false;
      setRotated(false);
      if (resume) getVideo()?.play().catch(() => {});
      resume = false;
    };

    landscape.addEventListener('change', onTurn);
    document.addEventListener('touchend', onTap, true);
    document.addEventListener('webkitendfullscreen', onEnd, true);
    return () => {
      landscape.removeEventListener('change', onTurn);
      document.removeEventListener('touchend', onTap, true);
      document.removeEventListener('webkitendfullscreen', onEnd, true);
    };
  }, [player]);

  useEffect(() => {
    document.documentElement.classList.toggle('player-fills-page', rotated);
    return () => document.documentElement.classList.remove('player-fills-page');
  }, [rotated]);

  return rotated;
}
