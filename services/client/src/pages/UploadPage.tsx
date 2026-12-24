import { useState, type DragEvent } from 'react';
import { Link } from 'react-router';
import { useShared } from '../App';
import { formatSize, formatTimeLeft } from '../format';
import { describeStep, hasFailed, isReady } from '../library/status';
import type { Upload } from '../upload/uploadQueue';
import { Icon } from '../ui/Icon';
import { Bar, Empty, Page, PageTitle, SectionTitle } from '../ui/Page';
import { usePageTitle } from './usePageTitle';

export function UploadPage() {
  usePageTitle('Uploads');
  const { uploads, elsewhere, queue } = useShared().uploads;
  const [over, setOver] = useState(false);
  const drag = (e: DragEvent) => { e.preventDefault(); setOver(e.type === 'dragover'); };
  const done = uploads.filter(u => u.phase === 'done').length;

  if (elsewhere) return (
    <Page className="max-w-[760px]">
      <PageTitle>Uploads</PageTitle>
      <Empty icon="upload" title="vod is open in another tab" text="Uploads go through that tab. Add videos there, or close it to go on here." />
    </Page>
  );

  return (
    <Page className="max-w-[760px]">
      <PageTitle>Uploads</PageTitle>
      <div onDragOver={drag} onDragLeave={drag} onDrop={(e) => { drag(e); void queue.add([...e.dataTransfer.files].filter(f => f.type.startsWith('video/'))); }}
        className={`flex flex-col gap-3 rounded-[20px] md:items-center md:border-2 md:border-dashed md:px-6 md:text-center ${uploads.length ? 'md:py-7' : 'md:py-14'} ${over ? 'md:border-accent md:bg-raised' : 'md:border-line'}`}>
        <FileChooser queue={queue} className="btn-accent min-h-[54px] rounded-2xl text-[17px] md:px-8"><Icon name="plus" />Choose videos</FileChooser>
        <p className="max-w-[56ch] text-sm text-muted"><span className="hidden md:inline">Or drop them here. </span>Pick as many as you like, up to 2 GB each. They upload one after another and continue after a lost connection. Keep this page open.</p>
      </div>
      {uploads.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex min-h-[44px] items-center justify-between gap-3">
            <SectionTitle>{done} of {uploads.length} uploaded</SectionTitle>
            {done > 0 && <button type="button" className="btn btn-plain -mr-4" onClick={queue.clearDone}>Clear finished</button>}
          </div>
          <ul className="flex flex-col gap-3">{uploads.map(upload => <Row key={upload.key} upload={upload} queue={queue} />)}</ul>
        </section>
      )}
    </Page>
  );
}

type Queue = ReturnType<typeof useShared>['uploads']['queue'];

function FileChooser({ queue, className, children }: { queue: Queue; className: string; children: React.ReactNode }) {
  return (
    <label className={`btn cursor-pointer focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-accent ${className}`}>
      {children}
      <input type="file" multiple className="sr-only" accept="video/*" onChange={(e) => { void queue.add([...e.target.files ?? []]); e.target.value = ''; }} />
    </label>
  );
}

function Row({ upload, queue }: { upload: Upload; queue: Queue }) {
  const { library } = useShared();
  const video = library.videos?.find(v => v.id === upload.videoId);
  const percent = Math.floor((upload.sent / upload.size) * 100);
  const { phase } = upload;

  const text = {
    next: 'Next',
    sending: `${percent}% of ${formatSize(upload.size)}${upload.secondsLeft === undefined ? '' : `, ${formatTimeLeft(upload.secondsLeft)}`}`,
    waiting: 'No connection. Trying again…',
    'needs-file': 'Paused. Choose the same file again to continue where it stopped.',
    failed: upload.error,
    done: !video ? 'Uploaded' : isReady(video) ? 'Ready to watch' : hasFailed(video) ? 'Uploaded, but it could not be processed' : `Uploaded. ${describeStep(video).text}.`,
  }[phase];

  return (
    <li className="flex flex-col gap-[9px] rounded-2xl bg-raised py-[10px] pl-4 pr-2">
      <div className="flex min-h-[44px] items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-semibold">{video?.title ?? upload.name}</span>
        {phase === 'done' && (video
          ? <Link to={`/video/${video.id}`} className="btn btn-line mr-2 bg-line">{isReady(video) ? 'Watch' : 'Open'}</Link>
          : <span className="mr-2 inline-flex text-accent"><Icon name="check" size={20} /></span>)}
        {phase === 'failed' && queue.canRetry(upload) && <button type="button" className="btn btn-line bg-line" onClick={() => queue.retry(upload.key)}><Icon name="retry" />Try again</button>}
        {phase === 'needs-file' && <FileChooser queue={queue} className="btn-line bg-line">Choose file</FileChooser>}
        {phase !== 'done' && <button type="button" aria-label={phase === 'failed' ? `Take ${upload.name} off the list` : `Cancel ${upload.name}`} className="icon-btn" onClick={() => void queue.remove(upload.key)}><Icon name="close" size={20} /></button>}
      </div>
      {(phase === 'sending' || phase === 'waiting' || (phase === 'needs-file' && percent > 0)) && <div className="pr-2"><Bar percent={percent} label={upload.name} /></div>}
      <span role={phase === 'failed' ? 'alert' : undefined} className="flex items-center gap-2 pb-1 pr-2 text-sm text-muted">{phase === 'failed' && <Icon name="warning" className="text-warning" />}{text}</span>
    </li>
  );
}
