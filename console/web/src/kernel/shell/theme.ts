// Light or dark. The choice stays on this computer. Without a choice the page is light (Goal N, #577): the system setting is not followed.
import { useCallback, useEffect, useState } from 'react';

const KEY = 'df-console-look';
function stored(): boolean {
  try {
    const look = localStorage.getItem(KEY);
    return look === 'dark';
  } catch {
    /* no storage: the light look */
  }
  return false;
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
