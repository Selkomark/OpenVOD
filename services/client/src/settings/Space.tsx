import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchStorageUse, type StorageUse, type Usage, type VideoData } from '../api';
import { useShared } from '../App';
import { count, formatSize } from '../format';
import { isReady } from '../library/status';
import { Cover } from '../ui/Cover';
import { Icon } from '../ui/Icon';
import { SectionTitle } from '../ui/Page';
import { StorageBar } from '../ui/StorageBar';

const KINDS: { kind: keyof Usage; name: string; short: string }[] = [
  { kind: 'original', name: 'Original files', short: 'Original' },
  { kind: 'streaming', name: 'Copies for watching', short: 'Watching' },
  { kind: 'converted', name: 'Copies for downloading', short: 'Downloading' },
  { kind: 'pictures', name: 'Preview pictures', short: 'Pictures' },
];
const SHOWN = 6;
const NOTHING: Usage = { original: 0, streaming: 0, converted: 0, pictures: 0 };
export const sum = (usage: Usage) => KINDS.reduce((total, { kind }) => total + usage[kind], 0);

/** What uses the disk, and originals to delete */
export function Space() {
  const { library } = useShared();
  const [use, setUse] = useState<StorageUse | null>(null);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [all, setAll] = useState(false);

  const videos = library.videos;
  const state = videos?.map(v => `${v.id}${v.status}${v.has_original}`).join();
  useEffect(() => { if (state !== undefined) fetchStorageUse().then(answer => { setUse(answer); setError(''); }, err => setError(err.message)); }, [state]);

  if (!videos || !use) return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-raised p-5">
      <SectionTitle>Space on the disk</SectionTitle>
      <p role="status" className="text-muted">{error || library.error || 'Measuring…'}</p>
    </section>
  );

  const usage = (video: VideoData) => use.videos[video.id] ?? NOTHING;
  const rows = [...videos].sort((a, b) => sum(usage(b)) - sum(usage(a)));
  const shown = all ? rows : rows.slice(0, SHOWN);
  const canDelete = (video: VideoData) => isReady(video) && video.has_original;
  // Only what can be seen can be chosen
  const picked = shown.filter(v => chosen.includes(v.id) && canDelete(v));
  const deletable = shown.filter(canDelete);
  const listed = new Set(videos.map(v => v.id));
  const trash = Object.entries(use.videos).reduce((total, [id, u]) => (listed.has(id) ? total : total + sum(u)), 0);

  return (
    <section className="flex flex-col gap-5 rounded-[20px] bg-raised p-5" aria-labelledby="space">
      <SectionTitle id="space">Space on the disk</SectionTitle>
      <div className="flex"><StorageBar use={use} /></div>
      <dl className="flex flex-col">
        {KINDS.map(({ kind, name }) => <div key={kind} className="flex min-h-[40px] items-center justify-between gap-4 border-b border-line"><dt>{name}</dt><dd className="font-semibold">{use.total[kind] ? formatSize(use.total[kind]) : 'None'}</dd></div>)}
        {trash > 0 && <div className="flex min-h-[44px] items-center justify-between gap-4 border-b border-line text-muted"><dt>Of all this, in the <Link to="/trash" className="inline-flex min-h-[44px] items-center text-ink underline decoration-line underline-offset-4 hover:text-accent">trash</Link></dt><dd>{formatSize(trash)}</dd></div>}
        {use.disk && <div className="flex min-h-[40px] items-center justify-between gap-4"><dt>Free on this Mac</dt><dd className="font-semibold">{formatSize(use.disk.free)}</dd></div>}
      </dl>

      {rows.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h3 className="font-sans text-base">Largest videos</h3>
            {deletable.length > 0 && <button type="button" className="btn btn-plain -mr-4" onClick={() => setChosen(picked.length === deletable.length ? [] : deletable.map(v => v.id))}>{picked.length === deletable.length ? 'Clear' : 'Select all'}</button>}
          </div>
          <ul className="flex flex-col gap-2">
            {shown.map(video => (
              <li key={video.id}>
                <label className={`flex items-center gap-3 rounded-xl py-2 ${canDelete(video) ? 'cursor-pointer' : ''}`}>
                  <span className="tick m-0 -ml-3"><input type="checkbox" aria-label={`Select ${video.title}`} className="disabled:opacity-30" disabled={!canDelete(video)} checked={picked.includes(video)} onChange={() => setChosen(now => (now.includes(video.id) ? now.filter(id => id !== video.id) : [...now, video.id]))} /></span>
                  <Cover video={video} className="hidden h-[50px] w-[88px] shrink-0 rounded-[10px] sm:block" />
                  <span className="min-w-0 flex-1">
                    <span className="flex justify-between gap-3 font-semibold"><span className="truncate">{video.title}</span><span className="shrink-0">{formatSize(sum(usage(video)))}</span></span>
                    <span className="block text-sm text-muted">{KINDS.filter(({ kind }) => usage(video)[kind]).map(({ kind, short }) => `${short} ${formatSize(usage(video)[kind])}`).join(', ')}{!video.has_original && '. Original deleted'}{video.copied_at && '. On the second disk'}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {rows.length > SHOWN && <button type="button" className="btn btn-line bg-line" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
            {picked.length > 0 && <button type="button" className="btn btn-accent" onClick={() => void library.deleteOriginals(picked)}><Icon name="disk" />Delete {count(picked.length, 'original')}, free {formatSize(picked.reduce((total, v) => total + usage(v).original, 0))}</button>}
          </div>
          <p className="text-sm text-muted">Without its original a video still plays and downloads, but the file as you filmed it is gone.</p>
        </div>
      )}
    </section>
  );
}
