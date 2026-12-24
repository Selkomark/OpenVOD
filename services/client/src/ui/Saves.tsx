import { useState } from 'react';
import { count, formatSize, formatSpeed, formatTimeLeft } from '../format';
import { totalOf, type Save } from '../saving/downloadQueue';
import { partOf } from '../saving/summarize';
import { useDownloads } from '../saving/useDownloads';
import { Icon } from './Icon';
import { Bar } from './Page';

/** What is on its way to Photos, and what can be done with it */
export function Saves() {
  const { saves } = useDownloads();
  const busy = saves.some(s => s.phase === 'loading' || s.phase === 'next' || s.phase === 'waiting');
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-5">{saves.map(save => <Row key={save.key} save={save} />)}</ul>
      {busy && (saves.some(s => s.unsafe)
        ? <p className="text-sm text-warning">This browser does not keep what is loaded. Keep this page open until the video is in Photos.</p>
        : <p className="text-sm text-muted">You can close this and look at other pages. While OpenVOD is in the background nothing is loaded. It goes on when you come back.</p>)}
    </div>
  );
}

function Row({ save }: { save: Save }) {
  const { queue } = useDownloads();
  const [problem, setProblem] = useState('');
  const { key, phase, videos, gone, loaded } = save;
  const total = totalOf(save);
  const percent = Math.floor(partOf(save) * 100);
  const name = videos.length === 1 ? videos[0]!.title : videos.length ? count(videos.length, 'video') : gone.join(', ');

  const text = {
    next: loaded ? `${percent}% loaded. Goes on in a moment.` : 'Next',
    loading: total ? `${percent}%, ${formatSize(loaded)} of ${formatSize(total)}` : 'Starting…',
    waiting: `${percent}% loaded. No connection, trying again…`,
    'signed-out': `Paused at ${percent}%. You have to sign in again. Then it goes on from there.`,
    ready: <>Choose <strong className="text-ink">Save {videos.length === 1 ? 'Video' : `${videos.length} Videos`}</strong> in the next step.</>,
    failed: save.error,
  }[phase];

  return (
    <li className="flex flex-col gap-2">
      <div className="flex min-h-[44px] items-center gap-2">
        <span className="line-clamp-2 min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{name}</span>
        <button type="button" className="btn btn-plain -mr-2 px-2" aria-label={`${phase === 'ready' || phase === 'failed' ? 'Remove' : 'Cancel'} ${name}`} onClick={() => void queue.remove(key)}>{phase === 'ready' || phase === 'failed' ? 'Remove' : 'Cancel'}</button>
      </div>
      {phase !== 'ready' && phase !== 'failed' && <Bar percent={percent} label={name} />}
      <span role={phase === 'failed' ? 'alert' : undefined} className="flex items-center gap-2 text-sm text-muted">
        {phase === 'failed' && <Icon name="warning" className="shrink-0 text-warning" />}
        <span className="flex flex-1 flex-wrap justify-between gap-x-4">
          <span>{text}</span>
          {phase === 'loading' && save.speed !== undefined && <span>{formatSpeed(save.speed)}, {formatTimeLeft((total - loaded) / save.speed)}</span>}
        </span>
      </span>
      {save.startedOver && phase !== 'failed' && <p className="text-sm text-muted">Started over, as the video was changed meanwhile.</p>}
      {gone.length > 0 && videos.length > 0 && <p className="text-sm text-warning">No longer there: {gone.join(', ')}</p>}
      {problem && <p role="alert" className="text-sm text-warning">{problem}</p>}
      {phase === 'ready' && <button type="button" className="btn btn-accent min-h-[54px] text-[17px]" onClick={() => { setProblem(''); queue.share(key).catch(err => setProblem(err.message)); }}>Save to Photos</button>}
      {phase === 'signed-out' && <button type="button" className="btn btn-accent min-h-[54px] text-[17px]" onClick={() => location.reload()}>Sign in again</button>}
      {queue.canRetry(save) && <button type="button" className="btn btn-line min-h-[48px]" onClick={() => queue.retry(key)}><Icon name="retry" />Try again</button>}
    </li>
  );
}
