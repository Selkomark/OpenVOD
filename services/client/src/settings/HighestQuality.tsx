import { useEffect, useState } from 'react';
import { changeSettings, fetchSettings, type Settings } from '../api';
import { useMessages } from '../ui/Messages';
import { SectionTitle } from '../ui/Page';

const CHOICES: { value: number | null; name: string }[] = [
  { value: null, name: 'As filmed' }, { value: 2160, name: '4K' }, { value: 1440, name: '1440p' }, { value: 1080, name: '1080p' }, { value: 720, name: '720p' }, { value: 480, name: '480p' },
];

export function HighestQuality() {
  const { notify } = useMessages();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { fetchSettings().then(setSettings, err => setError(err.message)); }, []);

  const change = async (highest_quality: number | null) => {
    const before = settings;
    setSettings({ highest_quality });
    try { setSettings(await changeSettings({ highest_quality })); } catch (err: any) { setSettings(before); notify({ text: err.message }); }
  };

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-raised p-5">
      <SectionTitle id="quality">Highest quality to keep</SectionTitle>
      <p className="max-w-[62ch] text-muted">Applies to new uploads. Copies for watching are never larger than this, which saves space and time. The original keeps its quality until you delete it.</p>
      <div role="radiogroup" aria-labelledby="quality" className="flex flex-wrap gap-2">
        {CHOICES.map(({ value, name }) => (
          <label key={name} className={`inline-flex min-h-[44px] cursor-pointer items-center rounded-xl border px-4 text-sm font-semibold focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-accent ${settings?.highest_quality === value ? 'border-ink bg-ink text-ground' : 'border-line hover:text-accent'}`}>
            <input type="radio" name="quality" className="sr-only" disabled={!settings} checked={settings?.highest_quality === value} onChange={() => void change(value)} />{name}
          </label>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
