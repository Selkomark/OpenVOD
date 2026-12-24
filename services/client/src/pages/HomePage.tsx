import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { VideoData } from '../api';
import { SearchField, useShared } from '../App';
import { count, formatDay, formatRemaining } from '../format';
import { newestFirst, searchVideos, toContinue } from '../library/search';
import { isBusy, isReady } from '../library/status';
import { Cover } from '../ui/Cover';
import { Icon, Logo } from '../ui/Icon';
import { Empty, Loading, Page, SectionTitle } from '../ui/Page';
import { useWide } from '../ui/useWide';
import { usePageTitle } from './usePageTitle';

const ON_PHONES = 10;

export function HomePage() {
  usePageTitle();
  const { library } = useShared();
  const wide = useWide();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const [searching, setSearching] = useState(!!query);
  const playlist = library.playlists.find(p => p.id === params.get('list'));
  // Another device may have watched something meanwhile
  useEffect(() => { void library.refresh(); }, [library.refresh]);

  const ready = library.videos?.filter(isReady).sort(newestFirst) ?? [];
  const inPlaylist = playlist ? playlist.video_ids.map(id => ready.find(v => v.id === id)).filter((v): v is VideoData => !!v) : ready;
  const found = searchVideos(inPlaylist, query, library.playlistsOf);
  const started = toContinue(ready);
  const pick = (id?: string) => setParams(now => { if (id) now.set('list', id); else now.delete('list'); return now; }, { replace: true, preventScrollReset: true });

  const results = <VideoGrid videos={found} empty={`No videos match. Try a shorter word${playlist ? ' or another playlist' : ''}.`} />;
  let content: ReactNode;
  if (!library.videos) content = library.error ? <Unreachable /> : <Loading />;
  else if (!ready.length) content = <NothingYet busy={library.videos.filter(isBusy).length} />;
  else if (query) content = <Section title="Results">{results}</Section>;
  else if (wide) {
    content = (
      <>
        {!playlist && started.length > 0 && <Section title="Continue watching"><Continue videos={started} /></Section>}
        <Section title={playlist?.name ?? 'Newest first'}>
          {library.playlists.length > 0 && (
            <div role="group" aria-label="Playlist" className="flex flex-wrap gap-2">
              {[{ id: undefined, name: 'All' }, ...library.playlists].map(p => (
                <button key={p.id ?? ''} type="button" aria-pressed={p.id === playlist?.id} onClick={() => pick(p.id)}
                  className={`min-h-[44px] max-w-[240px] truncate rounded-xl border border-line px-4 text-sm font-semibold ${p.id === playlist?.id ? 'bg-ink text-ground' : 'hover:text-accent'}`}>{p.name}</button>
              ))}
            </div>
          )}
          {playlist && !found.length ? <p className="text-muted">There is nothing to watch in this playlist yet.</p> : results}
        </Section>
      </>
    );
  } else {
    content = (
      <>
        {started[0] && <Hero video={started[0]} />}
        {started.length > 1 && <Section title="Continue watching"><Row videos={started.slice(1)} /></Section>}
        <Section title="Newest" more={ready.length > ON_PHONES && <Link to="/videos" className="btn btn-plain px-0 text-sm">All {ready.length}</Link>}><Row videos={ready.slice(0, ON_PHONES)} /></Section>
        <PlaylistTiles />
      </>
    );
  }

  return (
    <Page>
      <header className="flex items-center justify-between gap-3 md:hidden">
        {searching
          ? <><SearchField className="h-12 flex-1" autoFocus placeholder="Search" />{!query && <button type="button" className="btn btn-plain px-1" onClick={() => setSearching(false)}>Cancel</button>}</>
          : <>
            <h1><Link to="/" className="flex min-h-[44px] items-center gap-[10px] text-[30px] font-bold leading-[1.1] tracking-[-0.02em]"><Logo size={34} />OpenVOD</Link></h1>
            <button type="button" aria-label="Search" className="icon-btn bg-raised" onClick={() => setSearching(true)}><Icon name="search" size={22} /></button>
          </>}
      </header>
      {content}
    </Page>
  );
}

function Section({ title, more, children }: { title: string; more?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 md:gap-[14px]">
      <div className="flex items-center justify-between gap-3"><SectionTitle>{title}</SectionTitle>{more}</div>
      {children}
    </section>
  );
}

const left = (video: VideoData) => formatRemaining((video.metadata.duration ?? 0) - video.watch.position);

/** The video that was watched last, large, with up to two others beside it */
function Continue({ videos: [first, ...others] }: { videos: VideoData[] }) {
  return (
    <div className="flex items-start gap-5">
      <div className={`min-w-0 ${others.length ? 'flex-[448]' : 'w-full max-w-[720px]'}`}><Hero video={first!} /></div>
      {others.length > 0 && <div className="flex min-w-[150px] flex-[160] flex-col gap-4">{others.slice(0, 2).map(video => <Card key={video.id} video={video} />)}</div>}
    </div>
  );
}

function Hero({ video }: { video: VideoData }) {
  return (
    <Link to={`/video/${video.id}`} className="relative block h-[236px] overflow-hidden rounded-[20px] md:aspect-video md:h-auto">
      <Cover video={video} large className="h-full" />
      <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-ground/95 to-transparent px-4 pb-5 pt-[60px] md:px-6 md:pb-[26px]">
        <span className="min-w-0">
          <span className="line-clamp-2 font-display text-[22px] font-semibold leading-[1.15] [overflow-wrap:anywhere] md:text-[clamp(22px,2.4vw,30px)]">{video.title}</span>
          <span className="block text-sm md:text-[15px]">{left(video)}{video.watch.device && `, last watched on ${video.watch.device}`}</span>
        </span>
        <span className="flex h-12 w-12 shrink-0 items-center justify-center gap-2 rounded-full bg-accent font-bold text-onaccent md:h-11 md:w-auto md:rounded-xl md:px-[18px]">
          <Icon name="play" size={16} /><span className="sr-only md:not-sr-only">Resume</span>
        </span>
      </span>
      <span className="absolute inset-x-0 bottom-0 h-[6px] bg-ground/60"><span className="block h-full bg-accent" style={{ width: `${(video.watch.position / (video.metadata.duration || 1)) * 100}%` }} /></span>
    </Link>
  );
}

function Card({ video }: { video: VideoData }) {
  return (
    <Link to={`/video/${video.id}`} className="group flex flex-col gap-2 rounded-[14px]">
      <Cover video={video} length={!video.watch.position} progress className="aspect-video rounded-[14px]" />
      <span className="line-clamp-2 text-[15px] font-semibold leading-snug [overflow-wrap:anywhere] group-hover:text-accent">{video.title}</span>
      <span className="-mt-[6px] text-sm text-muted">{video.watch.position ? left(video) : formatDay(video.filmed_at)}</span>
    </Link>
  );
}

const Row = ({ videos }: { videos: VideoData[] }) => (
  <ul className="scroller -mx-5 scroll-px-5 px-5">{videos.map(video => <li key={video.id} className="w-[200px] shrink-0 snap-start"><Card video={video} /></li>)}</ul>
);

function PlaylistTiles() {
  const { library, newPlaylist } = useShared();
  const tile = 'relative flex h-24 w-[150px] items-end overflow-hidden rounded-[14px] bg-raised px-3 pb-[10px] text-left font-bold leading-tight';
  return (
    <Section title="Playlists">
      <ul className="scroller -mx-5 scroll-px-5 px-5">
        {library.playlists.map(playlist => {
          const video = library.videos!.find(v => v.id === playlist.video_ids[0]);
          return (
            <li key={playlist.id} className="shrink-0 snap-start">
              <Link to={`/playlist/${playlist.id}`} className={tile}>
                {video && <><Cover video={video} className="!absolute inset-0" /><span className="absolute inset-0 bg-ground/50" /></>}
                <span className="relative line-clamp-2 [overflow-wrap:anywhere]">{playlist.name}</span>
              </Link>
            </li>
          );
        })}
        <li className="shrink-0 snap-start"><button type="button" className={`${tile} !items-center justify-center gap-2 border border-dashed border-line !bg-transparent !pb-0`} onClick={newPlaylist}><Icon name="plus" />New playlist</button></li>
      </ul>
    </Section>
  );
}

export function Unreachable() {
  const { library } = useShared();
  return (
    <Empty icon="warning" title="The videos could not be loaded" text={library.error}>
      <button type="button" className="btn btn-accent mt-2" onClick={() => void library.refresh()}><Icon name="retry" />Try again</button>
    </Empty>
  );
}

export function NothingYet({ busy = 0 }: { busy?: number }) {
  return busy
    ? <Empty icon="videos" title="Your first videos are on their way" text={`${count(busy, 'video is', 'videos are')} being processed and will be here once ready.`}><Link to="/videos" className="btn btn-line mt-2 bg-line">See how far they are</Link></Empty>
    : <Empty icon="videos" title="No videos yet" text="Upload one from this device. It will be ready to watch on all of them."><Link to="/upload" className="btn btn-accent mt-2"><Icon name="upload" />Upload</Link></Empty>;
}

function VideoGrid({ videos, empty }: { videos: VideoData[]; empty: string }) {
  if (!videos.length) return <p className="text-muted">{empty}</p>;
  return (
    <ul className="grid grid-cols-2 gap-x-[14px] gap-y-[22px] md:grid-cols-[repeat(auto-fill,minmax(220px,1fr))] md:gap-x-[18px]">
      {videos.map(video => <li key={video.id} className="min-w-0"><Card video={video} /></li>)}
    </ul>
  );
}
