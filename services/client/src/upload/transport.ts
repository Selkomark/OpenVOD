import { RequestError, UnreadableFile, type Transport } from './runUpload';

const BASE = '/api/uploads';
const SILENCE = 30_000;

async function request(path: string, init?: RequestInit) {
  const res = await fetch(BASE + path, { ...init, signal: AbortSignal.timeout(SILENCE) }).catch(() => { throw new RequestError(0); });
  const answer = await res.json().catch(() => null);
  if (!res.ok) throw new RequestError(res.status, answer?.error ?? `The upload failed (${res.status})`);
  // The development server answers with its page while the API restarts
  if (!answer) throw new RequestError(0);
  return answer;
}

export const createUpload = async (file: { name: string; size: number; type: string }): Promise<string> =>
  (await request('', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: file.name, size: file.size, type: file.type }),
  })).id;

export const cancelUpload = (id: string) => request(`/${id}`, { method: 'DELETE' });

export const transport: Transport = {
  offset: async id => (await request(`/${id}`)).offset,
  finish: id => request(`/${id}/finish`, { method: 'POST' }),

  // XMLHttpRequest, because fetch does not report how much was sent
  send: (id, offset, piece, onSent, signal) => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    // A phone can lose its network without an error, so silence counts as one
    let timer: ReturnType<typeof setTimeout>;
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => xhr.abort(), SILENCE); };
    const stop = () => xhr.abort();
    signal.addEventListener('abort', stop);
    xhr.upload.onprogress = e => { alive(); onSent(e.loaded); };
    xhr.onloadend = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      let answer: any = null;
      try { answer = JSON.parse(xhr.responseText); } catch { /* no answer, or one that is not from the API */ }
      if (xhr.status === 200 && answer) resolve(answer.offset);
      else if (xhr.status && xhr.status !== 200) reject(new RequestError(xhr.status, answer?.error));
      // Without an answer it was the connection, unless the file itself can not be read
      else piece.slice(0, 1).arrayBuffer().then(() => reject(new RequestError(0)), () => reject(new UnreadableFile()));
    };
    xhr.open('PATCH', `${BASE}/${id}`);
    xhr.setRequestHeader('Upload-Offset', String(offset));
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    alive();
    xhr.send(piece);
  }),
};
