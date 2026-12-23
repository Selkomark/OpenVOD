import { useEffect, useState, type RefObject } from 'react';
import type { MediaPlayerInstance } from '@vidstack/react';

/**
 * On phones and tablets, turning to landscape while a video plays makes it full screen, and turning
 * back to portrait ends that again. iPhones only allow real full screen from a tap, so there `rotated`
 * tells the player to fill the visible page instead.
 */
export function useRotateToFullscreen(player: RefObject<MediaPlayerInstance>) {
  const [rotated, setRotated] = useState(false);

  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    const landscape = window.matchMedia('(orientation: landscape)');
    let startedHere = false;

    const onTurn = () => {
      const media = player.current;
      if (landscape.matches) {
        // Full screen that the user opened with the button stays theirs
        if (!media || media.state.paused || media.state.fullscreen) return;
        startedHere = true;
        setRotated(true);
        if (document.fullscreenEnabled) media.enterFullscreen().catch(() => {});
      } else if (startedHere) {
        startedHere = false;
        setRotated(false);
        if (document.fullscreenElement) media?.exitFullscreen().catch(() => {});
      }
    };

    landscape.addEventListener('change', onTurn);
    return () => landscape.removeEventListener('change', onTurn);
  }, [player]);

  useEffect(() => {
    document.documentElement.classList.toggle('player-fills-page', rotated);
    return () => document.documentElement.classList.remove('player-fills-page');
  }, [rotated]);

  return rotated;
}
