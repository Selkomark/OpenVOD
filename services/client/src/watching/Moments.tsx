import { useEffect, useState, type FormEvent } from 'react';
import { addMoment, fetchMoments, removeMoment, type Moment } from '../api';
import { formatDuration } from '../format';
import { Icon } from '../ui/Icon';
import { useMessages } from '../ui/Messages';
import { SectionTitle } from '../ui/Page';

/** Places in the video with a name. Shown again on every device. */
export function Moments({ videoId, now, jump }: { videoId: string; now: () => number; jump: (at: number) => void }) {
  const { notify } = useMessages();
  const [moments, setMoments] = useState<Moment[]>([]);
  /** The place that is getting a name */
  const [marking, setMarking] = useState<number | null>(null);
  const [name, setName] = useState('');

  useEffect(() => {
    let current = true;
    setMoments([]);
    setMarking(null);
    fetchMoments(videoId).then(found => { if (current) setMoments(found); }, err => { if (current) notify({ text: err.message }); });
    return () => { current = false; };
  }, [videoId, notify]);

  const add = async (at: number, called: string) => {
    try {
      const moment = await addMoment(videoId, at, called);
      setMoments(all => [...all, moment].sort((a, b) => a.at - b.at));
      return true;
    } catch (err: any) { notify({ text: err.message }); return false; }
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (marking !== null && name.trim() && await add(marking, name.trim())) { setMarking(null); setName(''); }
  };
  const remove = async (moment: Moment) => {
    setMoments(all => all.filter(m => m.id !== moment.id));
    try {
      await removeMoment(moment.id);
      notify({ text: `“${moment.name}” removed`, action: { label: 'Undo', run: () => void add(moment.at, moment.name) } });
    } catch (err: any) {
      notify({ text: err.message });
      fetchMoments(videoId).then(setMoments, () => {});
    }
  };

  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <SectionTitle>Moments</SectionTitle>
        <button type="button" className="btn btn-plain px-1 text-sm" onClick={() => setMarking(Math.floor(now()))}><Icon name="plus" />Mark this moment</button>
      </div>
      {marking !== null && (
        <form onSubmit={save} className="my-2 flex flex-wrap items-end gap-2 rounded-2xl bg-raised p-3">
          <label className="label min-w-0 flex-[1_1_160px]">What happens at {formatDuration(marking)}?<input className="field bg-ground" autoFocus maxLength={100} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setMarking(null); }} /></label>
          <button type="submit" className="btn btn-accent min-h-[48px]" disabled={!name.trim()}>Save</button>
          <button type="button" className="btn btn-plain min-h-[48px] px-2" onClick={() => setMarking(null)}>Cancel</button>
        </form>
      )}
      {!moments.length && marking === null && <p className="text-[15px] text-muted">Mark a place in the video to come back to it.</p>}
      <ul className="scroller -mx-5 gap-2 px-5 md:mx-[-12px] md:flex-col md:gap-0 md:px-0">
        {moments.map(moment => (
          <li key={moment.id} className="flex min-w-[150px] max-w-[260px] shrink-0 items-stretch rounded-[14px] border border-line md:max-w-none md:rounded-[10px] md:border-0 md:hover:bg-raised">
            <button type="button" className="min-h-[58px] min-w-0 flex-1 px-[10px] text-left text-sm leading-[1.3] hover:text-accent md:flex md:min-h-[44px] md:items-center md:gap-3 md:px-3 md:text-[15px]" onClick={() => jump(moment.at)}>
              <span className="block min-w-[40px] font-bold text-accent">{formatDuration(moment.at)}</span>
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{moment.name}</span>
            </button>
            <button type="button" aria-label={`Remove ${moment.name}`} className="icon-btn h-auto min-h-[44px] text-muted" onClick={() => void remove(moment)}><Icon name="close" size={16} /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}
