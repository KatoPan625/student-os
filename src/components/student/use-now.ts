'use client';

import { useSyncExternalStore } from 'react';

const STEP = 30_000;
function subscribe(notify: () => void) {
  const id = window.setInterval(notify, STEP / 2);
  document.addEventListener('visibilitychange', notify);
  return () => {
    window.clearInterval(id);
    document.removeEventListener('visibilitychange', notify);
  };
}

/** Current time in 30-second steps. The server's value is used for hydration so markup never mismatches. */
export function useNow(serverNow: number): number {
  return useSyncExternalStore(subscribe, () => Math.floor(Date.now() / STEP) * STEP, () => serverNow);
}
