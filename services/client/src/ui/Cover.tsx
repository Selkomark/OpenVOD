import { useState } from 'react';
import type { VideoData } from '../api';
import { formatDuration } from '../format';
import { Icon } from './Icon';

interface Props {
  video: VideoData;
  large?: boolean;
  /** Shows the length in the corner */
  length?: boolean;
  className?: string;
}

/** The picture of a video, or an icon while there is none */
export function Cover({ video, large, length, className = '' }: Props) {
  const url = large ? video.cover_large_url : video.cover_url;
  const [broken, setBroken] = useState<string | null>(null);
  const duration = video.metadata.duration;
  return (
    <span className={`relative block overflow-hidden bg-line ${className}`}>
      {url && broken !== url
        ? <img src={url} alt="" loading={large ? undefined : 'lazy'} onError={() => setBroken(url)} className="h-full w-full object-cover" />
        : <span className="flex h-full w-full items-center justify-center text-muted"><Icon name={video.status === 'ERROR' ? 'warning' : 'videos'} size={24} /></span>}
      {length && !!duration && (
        <span className="absolute bottom-2 right-2 rounded-[7px] bg-ground/90 px-[7px] py-[2px] text-[13px] font-semibold leading-snug">{formatDuration(duration)}</span>
      )}
    </span>
  );
}
