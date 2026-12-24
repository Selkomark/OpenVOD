import { useEffect, useState } from 'react';
import { acceptSecondDisk, copyToSecondDisk, fetchSecondDisk, type SecondDisk } from '../api';
import { useShared } from '../App';
import { count, formatDay, formatSize, localDay } from '../format';
import { useMessages } from '../ui/Messages';
import { Bar, SectionTitle } from '../ui/Page';

/** Copies of the originals on another disk */
export function SecondDiskPart() {
  const { library: { videos, refresh } } = useShared();
  const { notify, confirm } = useMessages();
  const [disk, setDisk] = useState<SecondDisk | null>(null);
  const [error, setError] = useState('');

  const busy = !!disk?.copying;
  useEffect(() => {
    const ask = () => fetchSecondDisk().then(answer => { setDisk(answer); setError(''); }, err => setError(err.message));
    void ask();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void ask(); }, busy ? 1500 : 10_000);
    return () => clearInterval(timer);
  }, [busy]);
  // The list tells which videos have a copy
  const copied = disk?.copied;
  useEffect(() => { if (copied) void refresh(); }, [copied, refresh]);

  const act = async (work: () => Promise<SecondDisk>) => { try { setDisk(await work()); } catch (err: any) { notify({ text: err.message }); } };
  const use = async () => {
    const agreed = disk?.state !== 'missing' || await confirm({
      title: 'Use the folder as it is now?', action: 'Use this folder',
      text: 'Only do this if the right disk is connected. OpenVOD then copies all originals there again. Otherwise connect the disk, and it goes on by itself.',
    });
    if (agreed) await act(acceptSecondDisk);
  };
  const title = videos?.find(v => v.id === disk?.copying?.id)?.title ?? 'a video';

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-raised p-5" aria-labelledby="second-disk">
      <SectionTitle id="second-disk">Copy originals to a second disk</SectionTitle>
      {!disk ? <p role="status" className="text-muted">{error || 'Loading…'}</p>
        : disk.state === 'off' ? (
          <>
            <p className="max-w-[62ch] text-muted">Off. To turn it on, make a folder on the disk and put these lines in a file called .env in the folder of OpenVOD:</p>
            <code className="whitespace-pre-wrap rounded-xl [overflow-wrap:anywhere] bg-ground px-4 py-3 text-[14px]">{'COMPOSE_FILE=docker-compose.yml:docker-compose.second-disk.yml\nSECOND_DISK=/mnt/backup/vod'}</code>
            <p className="max-w-[62ch] text-muted">Then run <code className="text-ink">docker compose up -d --build</code> there and come back here. OpenVOD then only starts while the disk is connected.</p>
          </>
        ) : disk.state === 'new' ? (
          <>
            <p className="max-w-[62ch] text-muted">The folder is there{disk.disk && `, with ${formatSize(disk.disk.free)} free`}. OpenVOD copies every original to it, and each new one once it is ready. It never deletes anything there.</p>
            <button type="button" className="btn btn-accent self-start" onClick={() => void use()}>Use this folder</button>
          </>
        ) : disk.state === 'missing' ? (
          <>
            <p role="status" className="font-semibold">The second disk is not connected.</p>
            <p className="max-w-[62ch] text-muted">Nothing is copied until it is back. {count(disk.waiting, 'original')} without a copy.</p>
            <button type="button" className="btn btn-line self-start bg-line" onClick={() => void use()}>It is another disk now</button>
          </>
        ) : (
          <>
            <p role="status" className="font-semibold">
              {disk.waiting ? `${disk.copied} of ${count(disk.copied + disk.waiting, 'original')} copied` : disk.copied ? `${disk.copied === 1 ? 'The original is' : `All ${disk.copied} originals are`} copied` : 'There are no originals to copy yet'}
              {disk.last_copied_at && `, last on ${formatDay(localDay(disk.last_copied_at))}`}.
            </p>
            {disk.copying && <div className="flex flex-col gap-2"><Bar percent={disk.copying.percent} label="Copying" /><span className="text-sm text-muted">Copying {title}</span></div>}
            {disk.error && <p role="alert" className="text-warning">{disk.error}</p>}
            <p className="max-w-[62ch] text-sm text-muted">{disk.disk && `${formatSize(disk.disk.free)} free on the second disk. `}Copies stay there when you delete a video or its original.</p>
            {disk.waiting > 0 && !disk.copying && <button type="button" className="btn btn-line self-start bg-line" onClick={() => void act(copyToSecondDisk)}>Copy now</button>}
          </>
        )}
    </section>
  );
}
