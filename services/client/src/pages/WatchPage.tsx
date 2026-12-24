import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { downloadUrl, fetchVideo, NotFoundError, type VideoData } from '../api';
import { useShared } from '../App';
import { VideoPlayer, playlistName } from '../components/VideoPlayer';
import { formatDay } from '../format';
import { describeStep, hasFailed, isReady } from '../library/status';
import { Icon } from '../ui/Icon';
import { Bar, Empty, Page } from '../ui/Page';
import { NotFound } from './NotFound';
import { usePageTitle } from './usePageTitle';

export function WatchPage() {
  const { id = '' } = useParams();
  // Starts from nothing for each video
  return <Watch key={id} id={id} />;
}

function Watch({ id }: { id: string }) {
  const { library } = useShared();
  const navigate = useNavigate();
  // From the list, the player is there during the tap that opened it. Phones allow sound only then.
  const listed = library.videos?.find(v => v.id === id);
  // The list has no videos from the trash, and none at all while it is loading
  const [asked, setAsked] = useState<VideoData | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const missing = !!library.videos && !listed;
  useEffect(() => { if (missing) fetchVideo(id).then(setAsked, setError); }, [id, missing]);
  const video = listed ?? asked;
  usePageTitle(video?.title);

  // The player keeps the address it started with, also when the video is packaged again meanwhile
  const [src, setSrc] = useState<string | null>(null);
  if (!src && video && isReady(video)) setSrc(`${video.stream_path}/${playlistName}`);

  if (!video) {
    if (error instanceof NotFoundError) return <NotFound text="This video does not exist." />;
    const failure = error?.message ?? library.error;
    return failure ? <Page><Empty icon="warning" title="The video could not be loaded" text={failure} /></Page> : null;
  }

  const back = (
    <Link to="/" aria-label="Back" className="absolute left-2 top-[max(8px,env(safe-area-inset-top))] z-10 flex h-11 w-11 items-center justify-center rounded-full bg-ground/70 md:hidden"><Icon name="back" size={22} /></Link>
  );
  const tile = 'flex min-h-[64px] flex-1 flex-col items-center justify-center gap-[5px] rounded-[14px] bg-raised text-[13px] font-semibold md:btn md:btn-line md:flex-none md:flex-row md:gap-2 md:text-[15px]';

  return (
    <Page className="!px-0 !pt-0 md:!px-[clamp(16px,2.5vw,32px)] md:!pt-7">
      <div className="flex min-w-0 flex-col gap-[18px]">
        <div className="relative w-full bg-[#120c14] pt-[env(safe-area-inset-top)] md:overflow-hidden md:rounded-[20px] md:pt-0">
          {back}
          {src
            ? <div className="aspect-video max-h-[74dvh] w-full"><VideoPlayer src={src} videoId={video.id} /></div>
            : <NotReady video={video} onRetry={() => library.retry(id)} />}
        </div>

        <div className="flex flex-col gap-[14px] px-5 md:px-0">
          <div>
            <h1 className="text-[26px] leading-[1.15] tracking-[-0.01em] [overflow-wrap:anywhere] md:text-[32px]">{video.title}</h1>
            <p className="mt-1 text-[15px] text-muted md:mt-[6px]">Filmed {formatDay(video.filmed_at, true)}</p>
          </div>
          {video.deleted_at
            ? <p className="flex flex-wrap items-center gap-3 text-muted">This video is in the trash. <Link to="/trash" className="btn btn-line">Open the trash</Link></p>
            : (
              <div className="flex flex-wrap gap-2 md:gap-[10px]">
                <Link to={`/video/${id}/edit`} state={{ inApp: true }} className={tile}><Icon name="edit" />Edit</Link>
                {isReady(video) && <a href={downloadUrl(id)} download className={tile}><Icon name="download" />Download</a>}
                <button type="button" className={tile} onClick={async () => { if (await library.trash([id])) navigate('/'); }}><Icon name="trash" /><span className="md:hidden">Trash</span><span className="hidden md:inline">Move to trash</span></button>
              </div>
            )}
          {video.description && <p className="max-w-[62ch] whitespace-pre-line text-[15px] leading-[1.55] [overflow-wrap:anywhere] md:text-base">{video.description}</p>}
        </div>
      </div>
    </Page>
  );
}

function NotReady({ video, onRetry }: { video: VideoData; onRetry: () => Promise<unknown> }) {
  const [trying, setTrying] = useState(false);
  const { text, percent, left } = describeStep(video);
  const failed = hasFailed(video);
  return (
    <div className="flex aspect-video max-h-[74dvh] w-full flex-col items-center justify-center gap-4 px-8 text-center">
      {failed ? <Icon name="warning" size={36} className="text-warning" /> : <div className="w-full max-w-[360px]"><Bar percent={percent} label="Progress" /></div>}
      <p role="status">{text}{left && <span className="block text-sm text-muted">{left}</span>}</p>
      {failed && !video.deleted_at && <button type="button" className="btn btn-accent" disabled={trying} onClick={async () => { setTrying(true); await onRetry(); setTrying(false); }}><Icon name="retry" />Try again</button>}
    </div>
  );
}
