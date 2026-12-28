'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';
import { parseTheme, THEME_KEY, type Theme } from '@/lib/theme';

const OPTIONS: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
  { value: 'system', label: 'Theo máy' },
];
const CHANGED = 'student-os:theme-changed';

function subscribe(notify: () => void) {
  window.addEventListener('storage', notify);
  window.addEventListener(CHANGED, notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener(CHANGED, notify);
  };
}

function readTheme(): Theme {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return 'system';
  }
}

function applyTheme(theme: Theme) {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'system' as Theme);
  useLayoutEffect(() => applyTheme(readTheme()), [theme]);

  const choose = (next: Theme) => {
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Storage blocked (private mode): the choice still applies until the page reloads.
      applyTheme(next);
    }
    window.dispatchEvent(new Event(CHANGED));
  };

  return (
    <div className="segments" role="group" aria-label="Giao diện">
      {OPTIONS.map((option) => (
        <button key={option.value} type="button" aria-pressed={theme === option.value} onClick={() => choose(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
