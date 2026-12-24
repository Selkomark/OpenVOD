import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router';
import { editVideo, fetchVideo, NotFoundError, originalUrl, uploadCover, type VideoData } from '../api';
import { useShared } from '../App';
import { formatDay, formatSize, localDay } from '../format';
import { isReady } from '../library/status';
import { Icon } from '../ui/Icon';
import { useMessages } from '../ui/Messages';
import { Empty, Loading, Page, PageTitle } from '../ui/Page';
import { PlaylistPicker } from '../ui/PlaylistDialogs';
import { toJpeg } from '../ui/toJpeg';
import { NotFound } from './NotFound';
import { usePageTitle } from './usePageTitle';

const FRAMES = Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, '0'));
const FIRST_SHOWN = ['01', '05', '09', '13', '17', '20'];

export function EditPage() {
  const { id = '' } = useParams();
  const known = useShared().library.videos?.find(v => v.id === id);
  const [loaded, setLoaded] = useState<VideoData | null>(null);
  const [error, setError] = useState<Error | null>(null);
  usePageTitle('Edit video');
  useEffect(() => { if (!known) fetchVideo(id).then(setLoaded, setError); }, [id, known]);

  // The form starts with what was there when it opened, also when the list is asked for again
  const first = useRef<VideoData | null>(null);
  if (first.current?.id !== id) first.current = null;
  first.current ??= known ?? loaded;

  if (error && !first.current) return error instanceof NotFoundError ? <NotFound text="This video does not exist." /> : <Page><Empty icon="warning" title="The video could not be loaded" text={error.message} /></Page>;
  return first.current ? <EditForm key={id} video={first.current} hasOriginal={(known ?? first.current).has_original} /> : <Page><Loading /></Page>;
}

function EditForm({ video, hasOriginal }: { video: VideoData; hasOriginal: boolean }) {
  const { library } = useShared();
  const { notify, confirm } = useMessages();
  const navigate = useNavigate();
  const inApp = useLocation().state?.inApp;

  const [title, setTitle] = useState(video.title);
  const [description, setDescription] = useState(video.description);
  const [filmedAt, setFilmedAt] = useState(video.filmed_at);
  const [cover, setCover] = useState<string | Blob>(video.cover ?? '01');
  const [allFrames, setAllFrames] = useState(false);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const saved = useRef(false);

  const picture = useMemo(() => (cover instanceof Blob ? URL.createObjectURL(cover) : null), [cover]);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture); }, [picture]);

  const change: Parameters<typeof editVideo>[1] = {};
  if (title.trim() !== video.title) change.title = title.trim();
  if (description.trim() !== video.description) change.description = description.trim();
  if (filmedAt !== video.filmed_at) change.filmed_at = filmedAt;
  if (typeof cover === 'string' && cover !== (video.cover ?? '01')) change.cover = cover;
  const changed = Object.keys(change).length > 0 || cover instanceof Blob;

  const leave = () => (inApp ? navigate(-1) : navigate(`/video/${video.id}`, { replace: true }));
  const blocker = useBlocker(({ currentLocation, nextLocation }) => changed && !saved.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    void confirm({ title: 'Leave without saving?', text: 'Your changes to this video are lost.', action: 'Leave' }).then(yes => (yes ? blocker.proceed() : blocker.reset()));
  }, [blocker, confirm]);

  const save = async () => {
    setSaving(true);
    try {
      if (Object.keys(change).length) await editVideo(video.id, change);
      if (cover instanceof Blob) await uploadCover(video.id, cover);
      saved.current = true;
      await library.refresh();
      notify({ text: 'Saved' });
      leave();
    } catch (err: any) {
      notify({ text: err.message });
      setSaving(false);
    }
  };

  const chooseOwn = async (file?: File) => {
    if (!file) return;
    try { setCover(await toJpeg(file)); } catch { notify({ text: 'This picture could not be read' }); }
  };

  const shownFrames = allFrames ? FRAMES : FIRST_SHOWN.includes(String(cover)) || !FRAMES.includes(String(cover)) ? FIRST_SHOWN : [String(cover), ...FIRST_SHOWN.slice(1)];
  const preview = picture ?? (typeof cover === 'string' && cover.startsWith('own:') ? video.cover_large_url : video.frames_path && `${video.frames_path}/${cover}.jpeg`);

  return (
    <>
    <form className="contents" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Page>
        <header className="flex items-center justify-between gap-3">
          <Link to="/videos" className="inline-flex min-h-[44px] items-center gap-[6px] font-semibold hover:text-accent"><Icon name="back" size={20} />Videos</Link>
          <div className="flex gap-[10px]">
            <button type="button" className="btn btn-plain" onClick={leave}>Cancel</button>
            <button type="submit" className="btn btn-accent px-6" disabled={saving || !title.trim() || !filmedAt}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </header>
        <PageTitle>Edit video</PageTitle>

        <div className="flex flex-wrap gap-9">
          <div className="flex min-w-0 flex-[1_1_min(100%,380px)] flex-col gap-5">
            <label className="label">Title<input className="field" value={title} maxLength={200} required onChange={e => setTitle(e.target.value)} /></label>
            <label className="label">Description<textarea className="field resize-y leading-normal" rows={4} maxLength={5000} value={description} onChange={e => setDescription(e.target.value)} /></label>
            <div className="flex flex-wrap gap-4">
              <label className="label min-w-0 flex-[1_1_170px]">Filmed on<input type="date" className="field appearance-none" value={filmedAt} required onChange={e => setFilmedAt(e.target.value)} /></label>
              <div className="label min-w-0 flex-[1_1_170px]">Playlists
                <button type="button" className="field flex items-center justify-between gap-2 text-left" onClick={() => setPicking(true)}><span className="truncate">{library.playlistsOf(video.id).join(', ') || 'None'}</span><Icon name="next" className="text-muted" /></button>
              </div>
            </div>
            <section className="flex flex-col gap-1 pt-[6px]">
              <h2 className="text-[21px]">Original file</h2>
              {hasOriginal ? (
                <>
                  <p className="text-[15px] text-muted [overflow-wrap:anywhere]">
                    {video.filename}, {formatSize(Number(video.size_bytes))}. {video.copied_at && `Copied to the second disk on ${formatDay(localDay(video.copied_at))}. `}{isReady(video) && 'You can delete it and keep watching the streaming copy, but this can’t be undone.'}
                  </p>
                  <div className="flex flex-wrap gap-[10px] pt-[10px]">
                    <a href={originalUrl(video.id)} download className="btn btn-line"><Icon name="download" />Download original</a>
                    {isReady(video) && <button type="button" className="btn btn-line" onClick={() => library.deleteOriginals([video])}><Icon name="disk" />Delete original</button>}
                  </div>
                </>
              ) : <p className="text-[15px] text-muted [overflow-wrap:anywhere]">{video.filename} was deleted{video.copied_at && ', and is only on the second disk now'}. The copies for watching and downloading are still there.</p>}
            </section>
          </div>

          <div className="flex min-w-0 flex-[1_1_min(100%,380px)] flex-col gap-[14px]">
            <div className="relative aspect-video overflow-hidden rounded-[18px] bg-raised">
              {preview ? <img src={preview} alt="Chosen cover" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-muted">There are pictures to choose from once the video is ready</span>}
              <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-ground/90 to-transparent px-[18px] pb-[14px] pt-11 font-display text-[21px] font-semibold">{title}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[21px]">Cover</h2>
              <label className="btn btn-plain cursor-pointer px-0 focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-accent">
                <Icon name="upload" />Use my own picture
                <input type="file" accept="image/*" className="sr-only" onChange={e => { void chooseOwn(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            </div>
            {video.frames_path && (
              <>
                <div className="grid grid-cols-3 gap-[10px]">
                  {shownFrames.map(frame => (
                    <button key={frame} type="button" aria-label={`Frame ${Number(frame)}`} aria-pressed={cover === frame} onClick={() => setCover(frame)}
                      className={`aspect-video overflow-hidden rounded-[14px] border-[3px] bg-raised ${cover === frame ? 'border-accent' : 'border-transparent hover:border-line'}`}>
                      <img src={`${video.frames_path}/${frame}.jpeg`} alt="" className="h-full w-full rounded-[10px] object-cover" />
                    </button>
                  ))}
                </div>
                {!allFrames && <button type="button" className="btn btn-plain self-start px-0" onClick={() => setAllFrames(true)}>Show more pictures</button>}
              </>
            )}
          </div>
        </div>
      </Page>
    </form>
    {picking && <PlaylistPicker videos={[video]} onClose={() => setPicking(false)} />}
    </>
  );
}
