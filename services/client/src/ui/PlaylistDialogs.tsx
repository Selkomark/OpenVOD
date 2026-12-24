import { useState, type FormEvent } from 'react';
import type { VideoData } from '../api';
import { useShared } from '../App';
import { count } from '../format';
import { Dialog } from './Dialog';
import { Icon } from './Icon';

const Head = ({ title, onClose }: { title: string; onClose: () => void }) => (
  <div className="flex items-center justify-between gap-3">
    <h2 className="min-w-0 text-[23px] leading-tight [overflow-wrap:anywhere]">{title}</h2>
    <button type="button" aria-label="Close" className="icon-btn -mr-2" onClick={onClose}><Icon name="close" size={22} /></button>
  </div>
);

/** For a new playlist, or to rename one */
export function PlaylistNameDialog({ title, name: old = '', action, onSave, onClose }: { title: string; name?: string; action: string; onSave: (name: string) => unknown; onClose: () => void }) {
  const [name, setName] = useState(old);
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onClose();
    if (name.trim() !== old) onSave(name.trim());
  };
  return (
    <Dialog label={title} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <Head title={title} onClose={onClose} />
        <label className="label">Name<input className="field" autoFocus required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
        <button type="submit" className="btn btn-accent self-end" disabled={!name.trim()}>{action}</button>
      </form>
    </Dialog>
  );
}

/** Puts one or several videos in playlists, or takes them out. Each tap counts at once. */
export function PlaylistPicker({ videos, onClose }: { videos: VideoData[]; onClose: () => void }) {
  const { library } = useShared();
  const [name, setName] = useState('');
  const ids = videos.map(v => v.id);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() && await library.createPlaylist(name.trim(), ids)) setName('');
  };

  return (
    <Dialog label="Playlists" onClose={onClose}>
      <Head title={videos.length === 1 ? 'Playlists' : `Playlists for ${count(videos.length, 'video')}`} onClose={onClose} />
      <ul className="mt-2 flex flex-col">
        {library.playlists.map(playlist => {
          const inside = ids.filter(id => playlist.video_ids.includes(id)).length;
          return (
            <li key={playlist.id}>
              <label className="flex min-h-[50px] cursor-pointer items-center gap-4">
                <span className="tick -ml-[11px] -mr-[22px]">
                  <input type="checkbox" checked={inside === ids.length} ref={box => { if (box) box.indeterminate = inside > 0 && inside < ids.length; }}
                    onChange={() => void library.setInPlaylist(playlist.id, ids, inside < ids.length)} />
                </span>
                <span className="min-w-0 flex-1 pl-[11px] text-[17px] font-medium [overflow-wrap:anywhere]">{playlist.name}</span>
                <span className="text-sm text-muted">{playlist.video_ids.length}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <form onSubmit={create} className="mt-3 flex items-end gap-2">
        <label className="label min-w-0 flex-1">New playlist<input className="field" maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
        <button type="submit" className="btn btn-line min-h-[48px] bg-line" disabled={!name.trim()}><Icon name="plus" />Add</button>
      </form>
    </Dialog>
  );
}
