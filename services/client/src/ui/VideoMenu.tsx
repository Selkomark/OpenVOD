import { useState } from 'react';
import { Link } from 'react-router';
import { downloadSize, type VideoData } from '../api';
import { useShared } from '../App';
import { isReady } from '../library/status';
import { deviceName } from '../watching/device';
import { Cover } from './Cover';
import { Dialog } from './Dialog';
import { Icon, type IconName } from './Icon';
import { PlaylistPicker } from './PlaylistDialogs';
import { keepsInPhotos } from '../saving/keepsInPhotos';
import { SaveButton, SaveDialog } from './SaveDialog';

const device = deviceName();
const ROW = 'flex min-h-[52px] w-full items-center gap-[14px] text-left text-[17px] font-medium hover:text-accent';

function Row({ icon, text, hint }: { icon: IconName; text: string; hint?: string }) {
  return <><Icon name={icon} size={22} /><span className="flex-1">{text}</span>{hint && <span className="text-sm text-muted">{hint}</span>}</>;
}

/** Everything that can be done with one video */
export function VideoMenu({ video, onClose }: { video: VideoData; onClose: () => void }) {
  const { library } = useShared();
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const size = downloadSize(video);
  const act = (work: () => unknown) => () => { onClose(); work(); };

  if (saving) return <SaveDialog videos={[video]} onClose={onClose} />;
  if (picking) return <PlaylistPicker videos={[video]} onClose={onClose} />;
  return (
    <Dialog label={video.title} onClose={onClose}>
      <div className="flex items-center gap-[14px] pb-3">
        <Cover video={video} className="h-[59px] w-[104px] shrink-0 rounded-[10px]" />
        <h2 className="line-clamp-2 min-w-0 flex-1 text-[19px] leading-[1.2] [overflow-wrap:anywhere]">{video.title}</h2>
        <button type="button" aria-label="Close" className="icon-btn" onClick={onClose}><Icon name="close" size={22} /></button>
      </div>
      {isReady(video) && size && <SaveButton videos={[video]} className={ROW} onAsk={() => setSaving(true)} onStarted={onClose}><Row icon="download" text={keepsInPhotos ? `Save to the ${device}` : 'Download'} hint={`as ${size}p`} /></SaveButton>}
      <button type="button" className={ROW} onClick={() => setPicking(true)}><Row icon="plus" text="Add to playlist" /></button>
      {isReady(video) && <button type="button" className={ROW} onClick={act(() => library.markWatched(video.id, !video.watch.watched))}><Row icon="check" text={video.watch.watched ? 'Mark as not watched' : 'Mark as watched'} /></button>}
      <Link to={`/video/${video.id}/edit`} state={{ inApp: true }} className={ROW}><Row icon="edit" text="Edit title and cover" /></Link>
      {isReady(video) && video.has_original && <button type="button" className={ROW} onClick={act(() => library.deleteOriginals([video]))}><Row icon="disk" text="Delete original" hint="keeps the copies" /></button>}
      <button type="button" className={ROW} onClick={act(() => library.trash([video.id]))}><Row icon="trash" text="Move to trash" hint="kept 30 days" /></button>
    </Dialog>
  );
}
