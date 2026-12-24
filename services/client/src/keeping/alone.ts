/** Resolves once no other tab has this lock. Held until the page closes, or until the signal ends it. */
export const aloneWith = (lock: string) => (onBusy: () => void, signal: AbortSignal) => {
  if (!navigator.locks) return Promise.resolve(); // Not on plain http
  return new Promise<void>((resolve, reject) => {
    const hold = () => new Promise<void>(release => { resolve(); signal.addEventListener('abort', () => release()); });
    navigator.locks.request(lock, { ifAvailable: true }, got => {
      if (got) return hold();
      onBusy();
      navigator.locks.request(lock, { signal }, hold).catch(reject);
    }).catch(reject);
  });
};
