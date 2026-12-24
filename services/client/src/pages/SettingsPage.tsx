import { useEffect, useState } from 'react';
import { fetchAwake, setAwake, type Awake } from '../api';
import { useMessages } from '../ui/Messages';
import { Page, PageTitle, SectionTitle } from '../ui/Page';
import { Switch } from '../ui/Switch';
import { HighestQuality } from '../settings/HighestQuality';
import { SecondDiskPart } from '../settings/SecondDiskPart';
import { Space } from '../settings/Space';
import { usePageTitle } from './usePageTitle';

export function SettingsPage() {
  usePageTitle('Settings');
  return (
    <Page className="max-w-[760px]">
      <PageTitle>Settings</PageTitle>
      <Space />
      <HighestQuality />
      <SecondDiskPart />
      <KeepAwake />
    </Page>
  );
}

function KeepAwake() {
  const { notify } = useMessages();
  const [awake, setState] = useState<Awake | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const ask = () => fetchAwake().then(answer => { setState(answer); setError(''); }, err => setError(err.message));
    void ask();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void ask(); }, 10_000);
    return () => clearInterval(timer);
  }, []);

  const change = async (enabled: boolean) => {
    const before = awake!;
    setState({ ...before, enabled });
    try { setState(await setAwake(enabled)); } catch (err: any) { setState(before); notify({ text: err.message }); }
  };

  const now = !awake ? null
    : !awake.helper ? (awake.enabled ? 'No effect yet: the helper is not running on the Mac.' : 'The helper is not running on the Mac.')
    : !awake.enabled ? 'The Mac sleeps as usual.'
    : awake.helper.awake ? 'The Mac stays awake now.'
    : awake.helper.on_power ? 'Starting…' : 'The Mac is on battery, so it sleeps as usual.';

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-raised p-5" aria-labelledby="awake">
      <div className="flex items-center justify-between gap-4">
        <SectionTitle id="awake">Keep the Mac awake on power</SectionTitle>
        <Switch labelledBy="awake" checked={awake?.enabled ?? false} disabled={!awake} onChange={change} />
      </div>
      <p className="max-w-[62ch] text-muted">Videos play only while the Mac is awake. This keeps it awake as long as it is charging. Its screen can still turn off.</p>
      <p role="status" className="font-semibold">{error || now}</p>
      <p className="max-w-[62ch] text-sm text-muted">Closing the lid of a MacBook still puts it to sleep, unless a display, a keyboard and a mouse are connected as well.</p>
      {awake && !awake.helper && (
        <div className="flex flex-col gap-2 border-t border-line pt-4 text-sm">
          <p className="text-muted">vod runs in containers that can not keep the Mac awake themselves. A small helper does it. To install it, run this on the Mac, in the folder of vod:</p>
          <code className="overflow-x-auto rounded-xl bg-ground px-4 py-3 text-[14px]">./keep-awake/keep-awake.sh install</code>
        </div>
      )}
    </section>
  );
}
