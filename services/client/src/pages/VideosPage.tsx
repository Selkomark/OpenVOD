import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { fetchStorageUse, type StorageUse, type VideoData } from '../api';
import { SearchField, useShared } from '../App';
import { formatDay, formatDuration, formatSize } from '../format';
import { newestFirst, searchVideos } from '../library/search';
import { describeStep, hasFailed, isBusy, isReady } from '../library/status';
import { Cover } from '../ui/Cover';
import { Icon } from '../ui/Icon';
import { Bar, Loading, Page, PageTitle } from '../ui/Page';
import { keepsInPhotos, SaveButton } from '../ui/SaveDialog';
import { PlaylistPicker } from '../ui/PlaylistDialogs';
import { VideoMenu } from '../ui/VideoMenu';
import { NothingYet, Unreachable } from './HomePage';
import { usePageTitle } from './usePageTitle';

type SortKey = 'title' | 'filmed' | 'size';

export const totalOf = (use: StorageUse | null, video: VideoData) => {
  const usage = use?.videos[video.id];
  return usage ? usage.original + usage.streaming + usage.converted + usage.pictures : Number(video.size_bytes);
};

export function VideosPage() {
  usePageTitle('Videos');
  const { library } = useShared();
  const query = useSearchParams()[0].get('q') ?? '';
  const [sort, setSort] = useState<{ key: SortKey; up: boolean }>({ key: 'filmed', up: false });
  const [chosen, setChosen] = useState<string[]>([]);
  /** On phones the boxes only show after "Select" */
  const [selecting, setSelecting] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [use, setUse] = useState<StorageUse | null>(null);
  const videos = library.videos;

  // Sizes change when a video is ready, deleted or has lost its original
  const state = videos?.map(v => `${v.id}${v.status}${v.has_original}`).join();
  useEffect(() => { if (state !== undefined) fetchStorageUse().then(setUse).catch(() => {}); }, [state]);

  const rows = useMemo(() => {
    const compare: Record<SortKey, (a: VideoData, b: VideoData) => number> = {
      title: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }),
      filmed: (a, b) => newestFirst(b, a),
      size: (a, b) => totalOf(use, a) - totalOf(use, b),
    };
    return searchVideos(videos ?? [], query, library.playlistsOf).sort((a, b) => compare[sort.key](a, b) * (sort.up ? 1 : -1) || newestFirst(a, b));
  }, [videos, query, sort, use, library.playlistsOf]);

  if (!videos) return <Page><PageTitle>Videos</PageTitle>{library.error ? <Unreachable /> : <Loading />}</Page>;

  // Only what can be seen can be chosen, so that nothing hidden is deleted
  const picked = rows.filter(v => chosen.includes(v.id));
  const toggle = (id: string) => setChosen(now => (now.includes(id) ? now.filter(x => x !== id) : [...now, id]));
  const toggleAll = () => setChosen(picked.length === rows.length ? [] : rows.map(v => v.id));
  const stop = () => { setChosen([]); setSelecting(false); };
  const unfinished = videos.filter(v => !isReady(v));
  const menuVideo = videos.find(v => v.id === menuFor);

  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div className="flex w-full items-center justify-between md:w-auto">
          <PageTitle>Videos</PageTitle>
          <div className="flex items-center gap-1 md:hidden">
            {!selecting && <Link to="/settings" aria-label="Settings" className="icon-btn"><Icon name="settings" size={22} /></Link>}
            {!selecting && <Link to="/trash" aria-label="Trash" className="icon-btn"><Icon name="trash" size={22} /></Link>}
            {videos.length > 0 && <button type="button" className="btn px-2 text-accent" onClick={() => (selecting ? stop() : setSelecting(true))}>{selecting ? 'Done' : 'Select'}</button>}
          </div>
        </div>
        {use && videos.length > 0 && <StorageBar use={use} />}
      </div>
      <SearchField className="h-12 shrink-0 md:hidden" placeholder="Search" />

      {unfinished.length > 0 && (
        <section aria-label="Being processed" className="grid grid-cols-1 gap-[14px] sm:grid-cols-[repeat(auto-fit,minmax(min(340px,100%),1fr))]">
          {unfinished.map(video => <ProcessingCard key={video.id} video={video} onRetry={() => library.retry(video.id)} />)}
        </section>
      )}

      {!videos.length ? <NothingYet /> : (
        <section className="flex flex-col gap-2">
          <div className={`min-h-[48px] flex-wrap items-center gap-2 ${picked.length || selecting ? 'sticky top-0 z-20 -mx-1 flex bg-ground px-1 py-2' : 'hidden lg:flex'}`}>
            {picked.length ? (
              <>
                <span className="w-full pr-2 font-bold md:w-auto" role="status">{picked.length} selected</span>
                <button type="button" className="btn btn-line" onClick={() => setPicking(true)}><Icon name="plus" />Add to playlist</button>
                <SaveButton videos={picked.filter(isReady)} className="btn btn-line"><Icon name="download" />{keepsInPhotos ? 'Save' : 'Download'}</SaveButton>
                <button type="button" className="btn btn-line" disabled={!picked.some(v => isReady(v) && v.has_original)} onClick={() => library.deleteOriginals(picked)}><Icon name="disk" />Delete originals</button>
                <button type="button" className="btn btn-line" onClick={() => { void library.trash(picked.map(v => v.id)); stop(); }}><Icon name="trash" />Move to trash</button>
                <button type="button" className="btn btn-plain hidden md:inline-flex" onClick={() => setChosen([])}>Clear</button>
              </>
            ) : <span className="text-muted">{rows.length ? 'Select videos to change several at once.' : 'No videos match.'}</span>}
          </div>

          <VideoTable rows={rows} use={use} playlistsOf={library.playlistsOf} sort={sort} onSort={setSort} chosen={chosen} allChosen={rows.length > 0 && picked.length === rows.length} someChosen={picked.length > 0} toggle={toggle} toggleAll={toggleAll} onMenu={setMenuFor} />

          <ul className="flex flex-col gap-[14px] lg:hidden">
            {!rows.length && !selecting && <li className="text-muted">No videos match.</li>}
            {rows.map(video => (
              <li key={video.id} className="flex items-center gap-3">
                {selecting && <label className="tick -mr-2"><input type="checkbox" aria-label={`Select ${video.title}`} checked={chosen.includes(video.id)} onChange={() => toggle(video.id)} /></label>}
                <Link to={`/video/${video.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-[10px]" onClick={(e) => { if (selecting) { e.preventDefault(); toggle(video.id); } }}>
                  <Cover video={video} progress className="h-[59px] w-[104px] shrink-0 rounded-[10px]" />
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-[15px] font-semibold leading-tight [overflow-wrap:anywhere]">{video.title}</span>
                    <Details video={video} withDay />
                  </span>
                </Link>
                {!selecting && <button type="button" aria-label={`More for ${video.title}`} className="icon-btn" onClick={() => setMenuFor(video.id)}><Icon name="more" size={22} /></button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {picking && picked.length > 0 && <PlaylistPicker videos={picked} onClose={() => setPicking(false)} />}
      {menuVideo && <VideoMenu video={menuVideo} onClose={() => setMenuFor(null)} />}
    </Page>
  );
}

function Details({ video, withDay }: { video: VideoData; withDay?: boolean }) {
  const text = isReady(video)
    ? [video.metadata.duration && formatDuration(video.metadata.duration), withDay && formatDay(video.filmed_at), video.watch.watched && 'watched'].filter(Boolean).join(', ')
    : hasFailed(video) ? 'Stopped' : `Being processed, ${describeStep(video).percent}%`;
  return <span className={`block text-sm font-normal ${hasFailed(video) ? 'text-warning' : 'text-muted'}`}>{text}</span>;
}

function ProcessingCard({ video, onRetry }: { video: VideoData; onRetry: () => Promise<unknown> }) {
  const [trying, setTrying] = useState(false);
  const { text, percent, left } = describeStep(video);
  if (isBusy(video)) {
    return (
      <div className="flex min-w-0 flex-col gap-[10px] rounded-2xl bg-raised px-[18px] py-4">
        <div className="flex justify-between gap-3"><span className="truncate font-semibold">{video.title}</span>{left && <span className="shrink-0 text-sm text-muted">{left}</span>}</div>
        <Bar percent={percent} label={video.title} />
        <span className="text-sm text-muted">{text}</span>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-[14px] rounded-2xl bg-raised px-[18px] py-4 sm:flex-nowrap">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-2 font-semibold"><span className="text-warning"><Icon name="warning" size={20} /></span><span className="truncate">{video.title}</span></span>
        <span className="text-sm text-muted">{text}</span>
      </div>
      <button type="button" className="btn btn-line bg-line" disabled={trying} onClick={async () => { setTrying(true); await onRetry(); setTrying(false); }}><Icon name="retry" />Try again</button>
    </div>
  );
}

function StorageBar({ use: { disk, total } }: { use: StorageUse }) {
  const copies = total.streaming + total.converted + total.pictures;
  const used = total.original + copies;
  // Of the whole disk, but never so small that a part can not be seen
  const width = (bytes: number) => (bytes ? `max(4px, ${(bytes / (disk?.total ?? used)) * 100}%)` : '0');
  return (
    <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-2 md:max-w-[520px]">
      <div className="text-sm font-semibold">{formatSize(used)} used{disk && `, ${formatSize(disk.free)} free on this Mac`}</div>
      <div aria-hidden="true" className="flex h-3 gap-[3px] overflow-hidden rounded-md bg-raised">
        <span className="bg-accent" style={{ width: width(total.original) }} /><span className="bg-streaming" style={{ width: width(copies) }} />
      </div>
      <div className="flex flex-wrap gap-x-[18px] gap-y-1 text-sm text-muted">
        <span className="flex items-center gap-[7px]"><span className="h-[10px] w-[10px] rounded-[3px] bg-accent" />Your original files, {formatSize(total.original)}</span>
        <span className="flex items-center gap-[7px]"><span className="h-[10px] w-[10px] rounded-[3px] bg-streaming" />Copies, {formatSize(copies)}</span>
      </div>
    </div>
  );
}

interface TableProps {
  rows: VideoData[];
  use: StorageUse | null;
  playlistsOf: (id: string) => string[];
  sort: { key: SortKey; up: boolean };
  onSort: (sort: { key: SortKey; up: boolean }) => void;
  chosen: string[];
  allChosen: boolean;
  someChosen: boolean;
  toggle: (id: string) => void;
  toggleAll: () => void;
  onMenu: (id: string) => void;
}

const CELL = 'border-b border-line px-[10px] py-2 align-middle text-[15px] group-last:border-b-0';

function VideoTable({ rows, use, playlistsOf, sort, onSort, chosen, allChosen, someChosen, toggle, toggleAll, onMenu }: TableProps) {
  const all = useRef<HTMLInputElement>(null);
  useEffect(() => { if (all.current) all.current.indeterminate = someChosen && !allChosen; }, [someChosen, allChosen]);

  const heading = (key: SortKey, name: string, width: string) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.up ? 'ascending' : 'descending') : 'none'} className={`border-b border-line px-[10px] text-left text-sm font-semibold text-muted ${width}`}>
      <button type="button" className="min-h-[44px] min-w-[44px] text-left hover:text-ink" onClick={() => onSort({ key, up: sort.key === key ? !sort.up : key === 'title' })}>
        {name} <span aria-hidden="true">{sort.key === key ? (sort.up ? '↑' : '↓') : ''}</span>
      </button>
    </th>
  );

  return (
    <table className="hidden w-full table-fixed border-separate border-spacing-0 lg:table">
      <thead>
        <tr>
          <th scope="col" className="w-12 border-b border-line px-[10px] text-left"><label className="tick"><input ref={all} type="checkbox" aria-label="Select all" checked={allChosen} onChange={toggleAll} /></label></th>
          {heading('title', 'Title', '')}
          <th scope="col" className="w-[17%] border-b border-line px-[10px] text-left text-sm font-semibold text-muted">Playlist</th>
          {heading('filmed', 'Filmed', 'w-[17%]')}
          {heading('size', 'Size', 'w-[13%]')}
          <th scope="col" className="w-[112px] border-b border-line"><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        {rows.map(video => {
          const cell = `${CELL} ${chosen.includes(video.id) ? 'bg-chosen' : ''}`;
          return (
            <tr key={video.id} className="group">
              <td className={cell}><label className="tick"><input type="checkbox" aria-label={`Select ${video.title}`} checked={chosen.includes(video.id)} onChange={() => toggle(video.id)} /></label></td>
              <th scope="row" className={`${cell} text-left font-semibold`}>
                <Link to={`/video/${video.id}`} className="flex items-center gap-[14px] rounded-[9px] hover:text-accent">
                  <Cover video={video} progress className="h-[54px] w-[96px] shrink-0 rounded-[9px]" />
                  <span className="min-w-0"><span className="line-clamp-2 [overflow-wrap:anywhere]">{video.title}</span><Details video={video} /></span>
                </Link>
              </th>
              <td className={`${cell} text-muted`}><span className="line-clamp-2 [overflow-wrap:anywhere]">{playlistsOf(video.id).join(', ')}</span></td>
              <td className={cell}>{formatDay(video.filmed_at)}</td>
              <td className={cell}>{formatSize(totalOf(use, video))}</td>
              <td className={cell}>
                <span className="flex justify-end">
                  <Link to={`/video/${video.id}/edit`} state={{ inApp: true }} aria-label={`Edit ${video.title}`} className="icon-btn"><Icon name="edit" size={20} /></Link>
                  <button type="button" aria-label={`More for ${video.title}`} className="icon-btn" onClick={() => onMenu(video.id)}><Icon name="more" size={22} /></button>
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
