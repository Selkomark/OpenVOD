import { useCallback, useEffect, useRef, useState } from 'react';
import { RequestError, runUpload } from './runUpload';
import { cancelUpload, createUpload, transport } from './transport';
import { fingerprintOf, forget, isSameFile, keptFile, readUnfinished, remember, type Unfinished } from './unfinished';

export interface UploadState {
  name: string;
  size: number;
  sent: number;
  /** needs-file: the browser kept no copy, so the visitor has to choose the file again */
  phase: 'sending' | 'waiting' | 'needs-file';
}

const wait = async (ms: number) => {
  await new Promise(r => setTimeout(r, ms));
  if (!navigator.onLine) await new Promise(r => window.addEventListener('online', r, { once: true }));
};

/** One upload at a time. An unfinished one goes on by itself when the page opens again. */
export function useUpload(onDone: (videoId: string) => void) {
  const [state, setState] = useState<UploadState | null>(null);
  const [error, setError] = useState('');
  const current = useRef<Unfinished | null>(null);
  const running = useRef<AbortController | null>(null);
  const done = useRef(onDone);
  done.current = onDone;

  const run = useCallback(async (upload: Unfinished, file: Blob) => {
    const control = new AbortController();
    running.current = control;
    current.current = upload;
    const show = (change: Partial<UploadState>) =>
      setState(s => ({ name: upload.name, size: upload.size, sent: 0, phase: 'sending', ...s, ...change }));
    show({ phase: 'sending' });
    try {
      const video = await runUpload(upload.id, file, {
        transport, signal: control.signal, wait,
        onProgress: sent => show({ sent }),
        onWaiting: waiting => show({ phase: waiting ? 'waiting' : 'sending' }),
      });
      current.current = null;
      done.current(video.id);
      await forget(upload.id);
      setState(null);
    } catch (err: any) {
      if (control.signal.aborted) return;
      current.current = null;
      await forget(upload.id);
      setState(null);
      setError(err.message);
    }
  }, []);

  const start = useCallback(async (file: File) => {
    setError('');
    try {
      const waiting = current.current;
      if (waiting) {
        if (!(await isSameFile(file, waiting))) throw new Error(`This is another file. Choose ${waiting.name} to continue, or cancel its upload first.`);
        void remember(waiting, file);
        return void run(waiting, file);
      }
      setState({ name: file.name, size: file.size, sent: 0, phase: 'sending' });
      const upload = { id: await createUpload(file), name: file.name, size: file.size, fingerprint: await fingerprintOf(file) };
      void remember(upload, file);
      void run(upload, file);
    } catch (err: any) {
      if (!current.current) setState(null);
      setError(err.message);
    }
  }, [run]);

  const cancel = useCallback(async () => {
    const upload = current.current;
    running.current?.abort();
    current.current = null;
    setState(null);
    setError('');
    if (!upload) return;
    await forget(upload.id);
    // Without an answer the API removes the pieces after a day
    await cancelUpload(upload.id).catch(() => {});
  }, []);

  useEffect(() => {
    const upload = readUnfinished();
    if (!upload) return;
    let closed = false;
    current.current = upload;
    setState({ name: upload.name, size: upload.size, sent: 0, phase: 'sending' });
    (async () => {
      const file = await keptFile(upload);
      if (closed) return;
      if (file) return run(upload, file);
      const sent = await transport.offset(upload.id).catch(err => (err instanceof RequestError && err.status === 404 ? null : 0));
      if (closed) return;
      if (sent === null) {
        current.current = null;
        setState(null);
        setError('The unfinished upload is no longer there. Please start again.');
        return forget(upload.id);
      }
      setState({ name: upload.name, size: upload.size, sent, phase: 'needs-file' });
    })();
    return () => { closed = true; running.current?.abort(); };
  }, [run]);

  return { state, error, start, cancel };
}
