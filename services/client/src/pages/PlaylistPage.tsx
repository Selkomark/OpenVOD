import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { VideoData } from '../api';
import { useShared } from '../App';
import { count, formatDay, formatRemaining } from '../format';
import { isReady } from '../library/status';
import { Cover } from '../ui/Cover';
import { Icon } from '../ui/Icon';
import { useMessages } from '../ui/Messages';
import { Empty, Loading, Page, PageTitle } from '../ui/Page';
import { PlaylistNameDialog } from '../ui/PlaylistDialogs';
import { Unreachable } from './HomePage';
import { NotFound } from './NotFound';
import { usePageTitle } from './usePageTitle';

export function PlaylistPage() {
  const { id } = useParams();
  const { library } = useShared();
  const { confirm, notify } = useMessages();
  const navigate = useNavigate();
  const [renaming, setRenaming] = useState(false);
  const [arranging, setArranging] = useState(false);
  const playlist = library.playlists.find(p => p.id === id);
  usePageTitle(playlist?.name);

  if (!library.videos) return <Page>{library.error ? <Unreachable /> : <Loading />}</Page>;
  if (!playlist) return <NotFound text="This playlist does not exist." />;

  const videos = playlist.video_ids.map(v => library.videos!.find(x => x.id === v)).filter((v): v is VideoData => !!v);
  const minutes = Math.round(videos.reduce((sum, v) => sum + (v.metadata.duration ?? 0), 0) / 60);
  // Goes on with the video that was started, or with the first that is not watched
  const ready = videos.filter(isReady);
  const first = ready.find(v => v.watch.position > 0) ?? ready.find(v => !v.watch.watched) ?? ready[0];

  const move = (from: number, to: number) => {
    const ids = videos.map(v => v.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    void library.orderPlaylist(playlist.id, ids);
  };
  const remove = (video: VideoData) => {
    const before = videos.map(v => v.id);
    void library.setInPlaylist(playlist.id, [video.id], false);
    notify({ text: `Taken out of ${playlist.name}`, action: { label: 'Undo', run: async () => { await library.setInPlaylist(playlist.id, [video.id], true); await library.orderPlaylist(playlist.id, before); } } });
  };
  const erase = async () => {
    if (!await confirm({ title: `Delete the playlist “${playlist.name}”?`, text: 'The videos in it stay in OpenVOD.', action: 'Delete playlist' })) return;
    if (await library.deletePlaylist(playlist.id)) navigate('/', { replace: true });
  };

  return (
    <Page>
      <div className="flex flex-col gap-4">
        <div className="[overflow-wrap:anywhere]">
          <PageTitle>{playlist.name}</PageTitle>
          <p className="mt-1 text-muted">{count(videos.length, 'video')}{minutes > 0 && `, ${minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`}`}</p>
        </div>
        <div className="flex flex-wrap gap-2 md:gap-[10px]">
          {first && <Link to={`/video/${first.id}?list=${playlist.id}`} className="btn btn-accent"><Icon name="play" size={16} />{first.watch.position > 0 ? 'Resume' : 'Play'}</Link>}
          {videos.length > 0 && <button type="button" className="btn btn-line" aria-pressed={arranging} onClick={() => setArranging(!arranging)}><Icon name={arranging ? 'check' : 'list'} />{arranging ? 'Done' : 'Arrange'}</button>}
          <button type="button" className="btn btn-line" onClick={() => setRenaming(true)}><Icon name="edit" />Rename</button>
          <button type="button" className="btn btn-line" onClick={erase}><Icon name="trash" />Delete</button>
        </div>
      </div>
      {!videos.length ? (
        <Empty icon="list" title="Nothing in this playlist yet" text="Select videos and choose “Add to playlist”."><Link to="/videos" className="btn btn-accent mt-2">Go to your videos</Link></Empty>
      ) : (
        <ol className="flex flex-col gap-[14px]">
          {videos.map((video, i) => (
            <li key={video.id} className="flex items-center gap-1">
              <Link to={`/video/${video.id}?list=${playlist.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-[10px] hover:text-accent md:gap-[14px]">
                <Cover video={video} length={!arranging} progress className={`aspect-video shrink-0 rounded-[10px] ${arranging ? 'hidden w-[96px] sm:block' : 'w-[128px] md:w-[176px]'}`} />
                <span className="min-w-0">
                  <span className="line-clamp-2 font-semibold leading-tight [overflow-wrap:anywhere]">{video.title}</span>
                  <span className="mt-1 block text-sm text-muted">{!isReady(video) ? 'Not ready yet' : video.watch.position > 0 && video.metadata.duration ? formatRemaining(video.metadata.duration - video.watch.position) : video.watch.watched ? 'Watched' : formatDay(video.filmed_at)}</span>
                </span>
              </Link>
              {arranging && (
                <span className="flex shrink-0">
                  <button type="button" aria-label={`Move ${video.title} up`} disabled={i === 0} className="icon-btn disabled:opacity-35" onClick={() => move(i, i - 1)}><Icon name="up" size={20} /></button>
                  <button type="button" aria-label={`Move ${video.title} down`} disabled={i === videos.length - 1} className="icon-btn disabled:opacity-35" onClick={() => move(i, i + 1)}><Icon name="down" size={20} /></button>
                  <button type="button" aria-label={`Take ${video.title} out`} className="icon-btn" onClick={() => remove(video)}><Icon name="close" size={20} /></button>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
      {renaming && <PlaylistNameDialog title="Rename playlist" action="Save" name={playlist.name} onSave={name => library.renamePlaylist(playlist.id, name)} onClose={() => setRenaming(false)} />}
    </Page>
  );
}
