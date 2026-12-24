import { useSyncExternalStore } from 'react';

const wide = window.matchMedia('(min-width: 768px)');
const subscribe = (changed: () => void) => { wide.addEventListener('change', changed); return () => wide.removeEventListener('change', changed); };

/** For the few places where a phone gets another arrangement, and not only other sizes */
export const useWide = () => useSyncExternalStore(subscribe, () => wide.matches);
