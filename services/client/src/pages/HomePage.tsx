import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { VideoData } from '../api';
import { SearchField, useShared } from '../App';
import { count, formatDay } from '../format';
import { newestFirst, searchVideos } from '../library/search';
import { isBusy, isReady } from '../library/status';
import { Cover } from '../ui/Cover';
import { Icon, Logo } from '../ui/Icon';
import { Empty, Loading, Page, SectionTitle } from '../ui/Page';
import { usePageTitle } from './usePageTitle';

export function HomePage() {
  usePageTitle();
  const { library } = useShared();
  const query = useSearchParams()[0].get('q') ?? '';
  const [searching, setSearching] = useState(!!query);
  const ready = library.videos?.filter(isReady).sort(newestFirst);
  const found = searchVideos(ready ?? [], query);

  return (
    <Page>
      <header className="flex items-center justify-between gap-3 md:hidden">
        {searching
          ? <><SearchField className="h-12 flex-1" autoFocus placeholder="Search" />{!query && <button type="button" className="btn btn-plain px-1" onClick={() => setSearching(false)}>Cancel</button>}</>
          : <>
            <h1><Link to="/" className="flex min-h-[44px] items-center gap-[10px] text-[30px] font-bold leading-[1.1] tracking-[-0.02em]"><Logo size={34} />vod</Link></h1>
            <button type="button" aria-label="Search" className="icon-btn bg-raised" onClick={() => setSearching(true)}><Icon name="search" size={22} /></button>
          </>}
      </header>
      {!library.videos ? (library.error ? <Unreachable /> : <Loading />)
        : !ready!.length ? <NothingYet busy={library.videos.filter(isBusy).length} />
        : (
          <section className="flex flex-col gap-[14px]">
            <SectionTitle>{query ? 'Results' : 'Newest first'}</SectionTitle>
            {found.length ? <VideoGrid videos={found} /> : <p className="text-muted">No videos match. Try a shorter word.</p>}
          </section>
        )}
    </Page>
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

export function VideoGrid({ videos }: { videos: VideoData[] }) {
  return (
    <ul className="grid grid-cols-2 gap-x-[14px] gap-y-[22px] md:grid-cols-[repeat(auto-fill,minmax(220px,1fr))] md:gap-x-[18px]">
      {videos.map(video => (
        <li key={video.id} className="min-w-0">
          <Link to={`/video/${video.id}`} className="group flex flex-col gap-2 rounded-[14px]">
            <Cover video={video} length className="aspect-video rounded-[14px]" />
            <span className="line-clamp-2 text-[15px] font-semibold leading-snug [overflow-wrap:anywhere] group-hover:text-accent">{video.title}</span>
            <span className="-mt-[6px] text-sm text-muted">{formatDay(video.filmed_at)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
