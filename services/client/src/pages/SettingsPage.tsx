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
    : !awake.helper ? (awake.enabled ? 'No effect yet: the helper is not running on the server.' : 'The helper is not running on the server.')
    : !awake.enabled ? 'The server sleeps as usual.'
    : awake.helper.awake ? 'The server stays awake now.'
    : awake.helper.on_power ? 'Starting…' : 'The server is on battery, so it sleeps as usual.';

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-raised p-5" aria-labelledby="awake">
      <div className="flex items-center justify-between gap-4">
        <SectionTitle id="awake">Keep the server awake on power</SectionTitle>
        <Switch labelledBy="awake" checked={awake?.enabled ?? false} disabled={!awake} onChange={change} />
      </div>
      <p className="max-w-[62ch] text-muted">Only needed if OpenVOD runs on a computer that goes to sleep, such as a laptop. Videos play only while it is awake. This keeps it awake as long as it is on power. Its screen can still turn off.</p>
      <p role="status" className="font-semibold">{error || now}</p>
      <p className="max-w-[62ch] text-sm text-muted">Closing the lid of a laptop can still put it to sleep.</p>
      {awake && !awake.helper && (
        <div className="flex flex-col gap-2 border-t border-line pt-4 text-sm">
          <p className="text-muted">OpenVOD runs in containers that can not keep the server awake themselves. On macOS a small helper does it. To install it, run this on the server, in the folder of OpenVOD:</p>
          <code className="overflow-x-auto rounded-xl bg-ground px-4 py-3 text-[14px]">./keep-awake/keep-awake.sh install</code>
          <p className="text-muted">There is no helper for Linux. Turn off sleep in the settings of the system instead.</p>
        </div>
      )}
    </section>
  );
}
