import { useEffect, useRef, useState } from 'react';
import type { MediaPlayerInstance } from '@vidstack/react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { fetchVideo, NotFoundError, type Playlist, type VideoData } from '../api';
import { useShared } from '../App';
import { VideoPlayer, placeIn, playlistName, seek } from '../components/VideoPlayer';
import { formatDay } from '../format';
import { describeStep, hasFailed, isReady } from '../library/status';
import { Cover } from '../ui/Cover';
import { Icon } from '../ui/Icon';
import { Bar, Empty, Page, SectionTitle } from '../ui/Page';
import { PlaylistPicker } from '../ui/PlaylistDialogs';
import { keepsInPhotos } from '../saving/keepsInPhotos';
import { SaveButton } from '../ui/SaveDialog';
import { Moments } from '../watching/Moments';
import { usePosition } from '../watching/usePosition';
import { NotFound } from './NotFound';
import { usePageTitle } from './usePageTitle';

export function WatchPage() {
  const { id = '' } = useParams();
  const { library } = useShared();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [picking, setPicking] = useState(false);
  const player = useRef<MediaPlayerInstance>(null);

  // From the list, the player is there during the tap that opened it. Phones allow sound only then.
  const listed = library.videos?.find(v => v.id === id);
  // The list has no videos from the trash, and none at all while it is loading
  const [asked, setAsked] = useState<{ id: string; video?: VideoData; error?: Error } | null>(null);
  const missing = !!library.videos && !listed;
  useEffect(() => {
    if (missing) fetchVideo(id).then(video => setAsked({ id, video }), error => setAsked({ id, error }));
  }, [id, missing]);
  const found = asked?.id === id ? asked : null;
  const video = listed ?? found?.video;
  usePageTitle(video?.title);

  // The player keeps the address it started with, also when the video is packaged again meanwhile
  const kept = useRef({ id: '', src: '' });
  if (video && isReady(video) && kept.current.id !== id) kept.current = { id, src: `${video.stream_path}/${playlistName}` };
  const src = kept.current.id === id ? kept.current.src : null;
  const position = usePosition(src ? video : undefined, library.setWatch);

  // Playing goes on to the next one only when the visitor started from the playlist
  const chosen = library.playlists.find(p => p.id === params.get('list') && p.video_ids.includes(id));
  const playlist = chosen ?? library.playlists.find(p => p.video_ids.includes(id));
  const ready = playlist?.video_ids.map(v => library.videos?.find(x => x.id === v)).filter((v): v is VideoData => !!v && isReady(v)) ?? [];
  const next = ready[ready.findIndex(v => v.id === id) + 1];

  if (!video) {
    if (found?.error instanceof NotFoundError) return <NotFound text="This video does not exist." />;
    const failure = found?.error?.message ?? library.error;
    return failure ? <Page><Empty icon="warning" title="The video could not be loaded" text={failure} /></Page> : null;
  }

  const tile = 'flex min-h-[64px] flex-1 flex-col items-center justify-center gap-[5px] rounded-[14px] bg-raised text-[13px] font-semibold md:btn md:btn-line md:flex-none md:flex-row md:gap-2 md:text-[15px]';
  const names = library.playlists.filter(p => p.video_ids.includes(id));

  return (
    <Page className="!px-0 !pt-0 md:!px-[clamp(16px,2.5vw,32px)] md:!pt-7">
      <div className="flex min-w-0 flex-col gap-[22px] xl:flex-row xl:gap-7">
        <div className="flex min-w-0 flex-col gap-[18px] xl:flex-1">
          <div className="relative w-full overflow-x-clip bg-[#120c14] pt-[env(safe-area-inset-top)] md:overflow-hidden md:rounded-[20px] md:pt-0">
            <Link to="/" aria-label="Back" className="absolute left-2 top-[max(8px,env(safe-area-inset-top))] z-10 flex h-11 w-11 items-center justify-center rounded-full bg-ground/70 md:hidden"><Icon name="back" size={22} /></Link>
            {src
              ? <div className="aspect-video max-h-[74dvh] w-full"><VideoPlayer player={player} src={src} videoId={id} title={video.title} position={position} onEnded={() => { if (chosen && next) navigate(`/video/${next.id}?list=${chosen.id}`, { replace: true }); }} /></div>
              : <NotReady video={video} onRetry={() => library.retry(id)} />}
          </div>

          <div className="flex flex-col gap-[14px] px-5 md:px-0">
            <div>
              <h1 className="text-[26px] leading-[1.15] tracking-[-0.01em] [overflow-wrap:anywhere] md:text-[32px]">{video.title}</h1>
              <p className="mt-1 text-[15px] text-muted md:mt-[6px]">
                Filmed {formatDay(video.filmed_at, true)}
                {names.map((p, i) => <span key={p.id}>{i ? ', ' : ', in '}<Link to={`/playlist/${p.id}`} className="-my-[13px] inline-block min-w-[44px] py-[13px] underline decoration-line underline-offset-4 hover:text-accent">{p.name}</Link></span>)}
              </p>
            </div>
            {video.deleted_at
              ? <p className="flex flex-wrap items-center gap-3 text-muted">This video is in the trash. <Link to="/trash" className="btn btn-line">Open the trash</Link></p>
              : (
                <div className="flex flex-wrap gap-2 md:gap-[10px]">
                  {isReady(video) && <SaveButton videos={[video]} className={`${tile} md:order-3`}><Icon name="download" />{keepsInPhotos ? 'Save' : 'Download'}</SaveButton>}
                  <button type="button" className={`${tile} md:order-2`} onClick={() => setPicking(true)}><Icon name="plus" /><span className="md:hidden">Playlist</span><span className="hidden md:inline">Add to playlist</span></button>
                  <Link to={`/video/${id}/edit`} state={{ inApp: true }} className={`${tile} md:order-1`}><Icon name="edit" />Edit</Link>
                  <button type="button" className={`${tile} md:order-4`} onClick={async () => { if (await library.trash([id])) navigate('/'); }}><Icon name="trash" /><span className="md:hidden">Trash</span><span className="hidden md:inline">Move to trash</span></button>
                </div>
              )}
            {video.description && <p className="max-w-[62ch] whitespace-pre-line text-[15px] leading-[1.55] [overflow-wrap:anywhere] md:text-base">{video.description}</p>}
          </div>
        </div>

        <aside className="flex min-w-0 flex-col gap-[22px] px-5 md:px-0 xl:w-[300px] xl:shrink-0">
          {playlist && ready.length > 1 && <Playing playlist={playlist} videos={ready} id={id} next={chosen && next} />}
          {src && <div className="order-first xl:order-none"><Moments videoId={id} now={() => placeIn(player)} jump={(at) => { seek(player, at); void player.current?.play().catch(() => {}); player.current?.el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }} /></div>}
        </aside>
      </div>
      {picking && <PlaylistPicker videos={[video]} onClose={() => setPicking(false)} />}
    </Page>
  );
}

function Playing({ playlist, videos, id, next }: { playlist: Playlist; videos: VideoData[]; id: string; next?: VideoData }) {
  const at = videos.findIndex(v => v.id === id);
  return (
    <section className={at === videos.length - 1 ? 'hidden md:block' : ''}>
      <SectionTitle><span className="md:hidden">Next in </span><Link to={`/playlist/${playlist.id}`} className="-my-[10px] inline-block min-w-[44px] py-[10px] hover:text-accent">{playlist.name}</Link></SectionTitle>
      <ul className="-mx-2 mt-1 flex flex-col gap-1 xl:max-h-[52vh] xl:overflow-y-auto">
        {videos.map((video, i) => (
          <li key={video.id} className={i <= at ? 'hidden md:block' : ''}>
            <Link to={`/video/${video.id}?list=${playlist.id}`} replace aria-current={video.id === id ? 'true' : undefined} className={`flex gap-3 rounded-[14px] p-2 hover:text-accent ${video.id === id ? 'bg-line' : ''}`}>
              <Cover video={video} length progress className="aspect-video w-[136px] shrink-0 rounded-[10px]" />
              <span className="flex min-w-0 flex-col gap-[2px]">
                <span className="line-clamp-2 text-[15px] font-semibold leading-[1.3] [overflow-wrap:anywhere]">{video.title}</span>
                <span className="text-sm text-muted">{video.id === id ? 'Playing' : video === next ? 'Up next' : formatDay(video.filmed_at)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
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
