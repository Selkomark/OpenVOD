import { useState, type DragEvent } from 'react';
import { useShared } from '../App';
import { formatSize } from '../format';
import { Icon } from '../ui/Icon';
import { Bar, Page, PageTitle } from '../ui/Page';
import { usePageTitle } from './usePageTitle';

export function UploadPage() {
  usePageTitle('Uploads');
  const { state, error, start, cancel } = useShared().upload;
  const [over, setOver] = useState(false);
  const percent = state ? Math.floor((state.sent / state.size) * 100) : 0;

  const drag = (e: DragEvent) => { e.preventDefault(); setOver(e.type === 'dragover'); };
  const chooser = (text: string, className: string) => (
    <label className={`btn cursor-pointer focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-accent ${className}`}>
      {text}
      <input type="file" className="sr-only" accept="video/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) void start(file); e.target.value = ''; }} />
    </label>
  );

  return (
    <Page className="max-w-[760px]">
      <PageTitle>Uploads</PageTitle>
      {state ? (
        <div className="flex flex-col gap-[9px] rounded-2xl bg-raised px-4 py-[14px]">
          <div className="flex items-center justify-between gap-[10px]"><span className="min-w-0 truncate font-semibold">{state.name}</span><button type="button" aria-label={`Cancel ${state.name}`} className="icon-btn" onClick={() => void cancel()}><Icon name="close" size={20} /></button></div>
          <Bar percent={percent} label={state.name} />
          <span className="text-sm text-muted">{{ sending: `${percent}% of ${formatSize(state.size)}`, waiting: 'No connection. Trying again…', 'needs-file': 'Paused. Choose the same file again to continue where it stopped.' }[state.phase]}</span>
          {state.phase === 'needs-file' && chooser('Choose file', 'btn-line self-start bg-line')}
        </div>
      ) : (
        <div onDragOver={drag} onDragLeave={drag} onDrop={(e) => { drag(e); const file = [...e.dataTransfer.files].find(f => f.type.startsWith('video/')); if (file) void start(file); }}
          className={`flex flex-col gap-3 rounded-[20px] md:items-center md:border-2 md:border-dashed md:px-6 md:py-14 ${over ? 'md:border-accent md:bg-raised' : 'md:border-line'}`}>
          {chooser('Choose a video', 'btn-accent min-h-[54px] rounded-2xl text-[17px] md:px-8')}
          <p className="text-sm text-muted"><span className="hidden md:inline">Or drop it here. </span>Up to 2 GB. An upload continues after a lost connection. Keep this page open.</p>
        </div>
      )}
      {error && <p role="alert" className="flex items-center gap-2 rounded-2xl bg-raised p-4"><Icon name="warning" className="text-warning" size={20} />{error}</p>}
    </Page>
  );
}
