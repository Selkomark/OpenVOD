import { useEffect, useState, type ReactNode } from 'react';
import { downloadUrl, type VideoData } from '../api';
import { download } from '../saving/download';
import { keepsInPhotos } from '../saving/keepsInPhotos';
import { useDownloads } from '../saving/useDownloads';
import { deviceName } from '../watching/device';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { Saves } from './Saves';

const device = deviceName();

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

/** Without videos it only shows what is on its way */
export function SaveDialog({ videos, onClose }: { videos?: VideoData[]; onClose: () => void }) {
  const { saves, elsewhere, queue } = useDownloads();
  const [asked, setAsked] = useState(false);
  const known = !videos || asked || !!queue.find(videos.map(v => v.id));
  // It opened with a list, and everything on it is saved or cancelled
  const [listed, setListed] = useState(false);
  useEffect(() => {
    if (saves.length && known) setListed(true);
    else if (listed) onClose();
  }, [saves.length, known, listed, onClose]);

  return (
    <Dialog label={`Save to the ${device}`} onClose={onClose}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="pt-2 text-[23px] leading-tight">Save to the {device}</h2>
        <button type="button" aria-label="Close" className="icon-btn" onClick={onClose}><Icon name="close" size={22} /></button>
      </div>
      <div className="mt-2 flex flex-col gap-4">
        {known && !elsewhere ? <Saves /> : (
          <>
            <p className="text-muted">{elsewhere ? 'OpenVOD is open in another tab, and videos for Photos are loaded there. Close it to go on here.' : 'Then it plays without a connection, also when the server is off.'}</p>
            <div className="flex flex-col gap-2">
              {videos && !elsewhere && <button type="button" className="btn btn-accent min-h-[54px] text-[17px]" onClick={() => { setAsked(true); void queue.add(videos); }}>Save to Photos</button>}
              {videos && <button type="button" className="btn btn-line min-h-[54px] text-[17px]" onClick={() => { void download(videos.map(v => downloadUrl(v.id))); onClose(); }}>Save to Files</button>}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
