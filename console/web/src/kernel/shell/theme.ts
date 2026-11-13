// Light or dark. The choice stays on this computer. Without a choice the page follows the system.
import { useCallback, useEffect, useState } from 'react';

const KEY = 'df-console-look';
function stored(): boolean {
  try {
    const look = localStorage.getItem(KEY);
    if (look === 'dark' || look === 'light') return look === 'dark';
  } catch {
    /* no storage: follow the system */
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function useDark(): [dark: boolean, toggle: () => void] {
  const [dark, setDark] = useState(stored);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);
  const toggle = useCallback(() => {
    setDark((now) => {
      try {
        localStorage.setItem(KEY, now ? 'light' : 'dark');
      } catch {
        /* no storage: the choice lasts until the page closes */
      }
      return !now;
    });
  }, []);
  return [dark, toggle];
}
