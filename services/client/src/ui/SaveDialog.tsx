import { useEffect, useRef, useState, type ReactNode } from 'react';
import { downloadUrl, type VideoData } from '../api';
import { count, formatSize } from '../format';
import { download } from '../saving/download';
import { fetchPieces } from '../saving/fetchPieces';
import { deviceName } from '../watching/device';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { Bar } from './Page';

const device = deviceName();

/** iPhones and iPads put a download in Files. Only their share sheet can put a video in Photos. */
export const keepsInPhotos = (device === 'iPhone' || device === 'iPad') && canShareVideos();

function canShareVideos() {
  try { return navigator.canShare?.({ files: [new File(['.'], 'video.mp4', { type: 'video/mp4' })] }) ?? false; } catch { return false; }
}

interface ButtonProps {
  videos: VideoData[];
  className: string;
  children: ReactNode;
  /** Shows the dialog in another place than here */
  onAsk?: () => void;
  onStarted?: () => void;
}

/** Downloads the videos, or on an iPhone asks where they should go */
export function SaveButton({ videos, className, children, onAsk, onStarted }: ButtonProps) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" className={className} disabled={!videos.length} onClick={() => {
        if (keepsInPhotos) return onAsk ? onAsk() : setAsking(true);
        void download(videos.map(v => downloadUrl(v.id)));
        onStarted?.();
      }}>{children}</button>
      {asking && <SaveDialog videos={videos} onClose={() => setAsking(false)} />}
    </>
  );
}

export function SaveDialog({ videos, onClose }: { videos: VideoData[]; onClose: () => void }) {
  const [state, setState] = useState<{ at: number; part: number; total: number } | null>(null);
  const [files, setFiles] = useState<File[] | null>(null);
  const [error, setError] = useState('');
  const loading = useRef<AbortController | null>(null);
  useEffect(() => () => loading.current?.abort(), []);

  const load = async () => {
    const control = loading.current = new AbortController();
    setError('');
    const loaded: File[] = [];
    try {
      for (const [at, video] of videos.entries()) {
        setState({ at, part: 0, total: 0 });
        const pieces = await fetchPieces(downloadUrl(video.id), { signal: control.signal, onProgress: (bytes, total) => setState({ at, part: bytes / total, total }) });
        loaded.push(new File(pieces, fileName(video.title, loaded.map(f => f.name)), { type: 'video/mp4' }));
      }
      setFiles(loaded);
    } catch (err: any) {
      if (!control.signal.aborted) setError(err.message);
    }
    setState(null);
  };

  // Needs a tap of its own: the phone allows the share sheet only right after one
  const share = async () => {
    try {
      await navigator.share({ files: files! });
      onClose();
    } catch (err: any) {
      if (err.name !== 'AbortError') setError('The phone could not take the video this way. Save it to Files instead.');
    }
  };

  const what = videos.length === 1 ? 'the video' : count(videos.length, 'video');
  return (
    <Dialog label={`Save to the ${device}`} onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="pt-2 text-[23px] leading-tight">Save to the {device}</h2>
        <button type="button" aria-label="Close" className="icon-btn" onClick={onClose}><Icon name="close" size={22} /></button>
      </div>
      <div className="mt-2 flex flex-col gap-4">
        <p className="text-muted">{files ? <>Ready. Choose <strong className="text-ink">Save {videos.length === 1 ? 'Video' : `${videos.length} Videos`}</strong> in the next step to put {videos.length === 1 ? 'it' : 'them'} in Photos.</> : 'Then it plays without a connection, also when the Mac is asleep.'}</p>
        {state && (
          <div className="flex flex-col gap-2">
            <Bar percent={state.part * 100} label="Loading" />
            <span className="text-sm text-muted">{videos.length > 1 && `${state.at + 1} of ${videos.length}: `}{state.total ? `${Math.floor(state.part * 100)}% of ${formatSize(state.total)}` : 'Starting…'}. Keep this page open.</span>
          </div>
        )}
        {error && <p role="alert" className="flex items-center gap-2"><Icon name="warning" className="text-warning" size={20} />{error}</p>}
        <div className="flex flex-col gap-2">
          {files
            ? <button type="button" className="btn btn-accent min-h-[54px] text-[17px]" onClick={() => void share()}>Save to Photos</button>
            : <button type="button" className="btn btn-accent min-h-[54px] text-[17px]" disabled={!!state} onClick={() => void load()}>{state ? `Loading ${what}…` : 'Save to Photos'}</button>}
          {!state && <button type="button" className="btn btn-line min-h-[54px] text-[17px]" onClick={() => { void download(videos.map(v => downloadUrl(v.id))); onClose(); }}>Save to Files</button>}
        </div>
      </div>
    </Dialog>
  );
}

/** Without characters that file names can not have, and not twice the same */
export function fileName(title: string, taken: string[]) {
  const name = title.replace(/[/\\:*?"<>|\u0000-\u001f]/g, ' ').trim() || 'video';
  for (let i = 1; ; i++) {
    const file = `${name}${i > 1 ? ` ${i}` : ''}.mp4`;
    if (!taken.includes(file)) return file;
  }
}
