import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { useShared } from '../App';
import { NotFoundError, pollVideoStatus, retryVideo, type VideoData } from '../api';
import { VideoPlayer, playlistName } from '../components/VideoPlayer';
import { VideoStatusCard } from '../components/VideoStatusCard';
import { NotFound } from './NotFound';
import { usePageTitle } from './usePageTitle';

export function VideoPage() {
  const { id } = useParams();
  // Starts from nothing for each video
  return <Video key={id} id={id!} />;
}

function Video({ id }: { id: string }) {
  const { videos } = useShared();
  // From the list, the player is there during the tap that opened it. Phones allow sound only then.
  const [video, setVideo] = useState<VideoData | null>(() => videos.find(v => v.id === id && v.status === 'PUBLISHED') ?? null);
  const [missing, setMissing] = useState(false);
  // Asking for the status stops after a failure and starts again with another try
  const [tries, setTries] = useState(0);
  usePageTitle(video?.filename);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    const ask = async () => {
      try {
        const data = await pollVideoStatus(id);
        if (left) return;
        // The player keeps the address it started with, also when the video is packaged again meanwhile
        setVideo(now => (now?.status === 'PUBLISHED' ? now : data));
        if (data.status === 'PUBLISHED' || data.status === 'ERROR') return;
      } catch (err) {
        if (left) return;
        if (err instanceof NotFoundError) return setMissing(true);
        console.error('Polling error', err);
      }
      timer = setTimeout(ask, 2000);
    };
    ask();
    return () => { left = true; clearTimeout(timer); };
  }, [id, tries]);

  const handleRetry = async () => {
    await retryVideo(id);
    setTries(n => n + 1);
  };

  if (missing) return <NotFound text="This video does not exist." />;
  if (!video) return null;
  if (video.status !== 'PUBLISHED') {
    return (
      <div className="max-w-5xl w-full mt-8 px-4">
        <VideoStatusCard video={video} onRetry={handleRetry} />
      </div>
    );
  }

  const { width, height, duration, resolution_label } = video.metadata ?? {};
  return (
    <div className="w-full flex flex-col items-center">
      <div className="w-full bg-black flex justify-center border-b border-white/5">
        <div className="w-full max-w-screen-2xl aspect-video max-h-[80vh] flex items-center justify-center">
          <VideoPlayer src={`${video.stream_path}/${playlistName}`} videoId={video.id} />
        </div>
      </div>

      <div className="w-full max-w-[1400px] px-6 sm:px-10 mt-6 text-left">
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight break-words">{video.filename}</h1>
        <div className="flex items-center gap-3 mt-2 text-sm text-gray-400 flex-wrap">
          {resolution_label && (
            <span className="bg-white/10 text-white/80 px-2 py-0.5 rounded text-xs font-semibold uppercase">{resolution_label}</span>
          )}
          {width && height && <span>{width}×{height}</span>}
          {duration && duration > 0 && (
            <span>{Math.floor(duration / 60)}:{Math.floor(duration % 60).toString().padStart(2, '0')}</span>
          )}
          <span>{(parseInt(video.size_bytes || '0') / (1024 * 1024)).toFixed(1)} MB</span>
        </div>
      </div>
    </div>
  );
}
