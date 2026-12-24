import { useCallback, useEffect, useState } from 'react';
import { fetchTrash, purgeVideos, restoreVideos, type TrashedVideo } from '../api';
import { useShared } from '../App';
import { count } from '../format';
import { useMessages } from '../ui/Messages';
import { Cover } from '../ui/Cover';
import { Empty, Loading, Page, PageTitle } from '../ui/Page';
import { Icon } from '../ui/Icon';
import { usePageTitle } from './usePageTitle';

const daysLeft = (video: TrashedVideo) => Math.max(0, Math.ceil((Date.parse(video.purge_at) - Date.now()) / 86_400_000));

export function TrashPage() {
  usePageTitle('Trash');
  const { library } = useShared();
  const { notify, confirm } = useMessages();
  const [videos, setVideos] = useState<TrashedVideo[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => fetchTrash().then(v => { setVideos(v); setError(''); }, err => setError(err.message)), []);
  // Also after an "Undo" while this page is open
  useEffect(() => { void load(); }, [load, library.videos]);

  const change = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await work(); notify({ text: done }); } catch (err: any) { notify({ text: err.message }); }
    await Promise.all([load(), library.refresh()]);
    setBusy(false);
  };
  const purge = async (which: TrashedVideo[]) => {
    const one = which.length === 1;
    const agreed = await confirm({
      title: one ? `Delete “${which[0]!.title}” forever?` : `Delete ${which.length} videos forever?`,
      text: `The original and all copies ${one ? 'of this video' : 'of these videos'} are removed from the server. This can not be undone.`,
      action: 'Delete forever',
    });
    if (agreed) await change(() => purgeVideos(which.map(v => v.id)), one ? 'Deleted forever' : `${which.length} videos deleted forever`);
  };

  return (
    <Page>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>Trash</PageTitle>
        {!!videos?.length && <button type="button" className="btn btn-line" disabled={busy} onClick={() => purge(videos)}><Icon name="trash" />Empty trash</button>}
      </div>
      {!videos ? (error
        ? <Empty icon="warning" title="The trash could not be loaded" text={error}><button type="button" className="btn btn-accent mt-2" onClick={() => void load()}><Icon name="retry" />Try again</button></Empty>
        : <Loading />)
        : !videos.length ? <Empty icon="trash" title="The trash is empty" text="Videos that you move here stay for 30 days, in case you want them back." />
        : (
          <>
            <p className="-mt-3 text-muted">Videos stay here for 30 days. After that they are deleted with all their files.</p>
            <ul className="flex flex-col">
              {videos.map(video => (
                <li key={video.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line py-3 last:border-0">
                  <Cover video={video} className="h-[59px] w-[104px] shrink-0 rounded-[10px]" />
                  <div className="min-w-0 flex-[1_1_160px]">
                    <div className="line-clamp-2 font-semibold leading-tight [overflow-wrap:anywhere]">{video.title}</div>
                    <div className="mt-1 text-sm text-muted">{daysLeft(video) ? `${count(daysLeft(video), 'day')} left` : 'Goes today'}</div>
                  </div>
                  <div className="flex w-full gap-2 sm:w-auto">
                    <button type="button" className="btn btn-line flex-1" disabled={busy} onClick={() => change(() => restoreVideos([video.id]), `“${video.title}” is back`)}><Icon name="retry" className="-scale-x-100" />Restore</button>
                    <button type="button" className="btn btn-line flex-1" disabled={busy} aria-label={`Delete ${video.title} forever`} onClick={() => purge([video])}>Delete forever</button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
    </Page>
  );
}
