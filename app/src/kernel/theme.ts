import { useCallback, useEffect, useState } from 'react';

type Theme = 'light' | 'dark';
const KEY = 'df.theme';
const start = (): Theme => {
  try { const saved = localStorage.getItem(KEY); if (saved === 'light' || saved === 'dark') return saved; } catch { /* no storage */ }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};
let current: Theme = start();
const listeners = new Set<(t: Theme) => void>();
const apply = (t: Theme) => document.documentElement.classList.toggle('dark', t === 'dark');
apply(current);

/** Follows the system at first; the switch is kept in this browser. */
export function useTheme() {
  const [theme, set] = useState(current);
  useEffect(() => { listeners.add(set); return () => { listeners.delete(set); }; }, []);
  const toggle = useCallback(() => {
    current = current === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(KEY, current); } catch { /* kept until reload */ }
    apply(current); listeners.forEach(l => l(current));
  }, []);
  return { theme, toggle };
}
