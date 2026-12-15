/**
 * Light / dark theme. 'system' follows the phone's setting.
 * The choice is remembered on this device.
 */
import { useEffect, useState } from 'react';

const KEY = 'penny_theme';
const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);

export function getThemePref() {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function resolvedTheme(pref = getThemePref()) {
  if (pref === 'light' || pref === 'dark') return pref;
  return media()?.matches ? 'dark' : 'light';
}

export function applyTheme(pref = getThemePref()) {
  const dark = resolvedTheme(pref) === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0B0E14' : '#F6F7F9');
}

export function setThemePref(pref) {
  try {
    if (pref === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    // storage unavailable: the choice lasts until the app closes
  }
  applyTheme(pref);
  window.dispatchEvent(new CustomEvent('penny-theme', { detail: pref }));
}

/** [pref, resolved] — updates when the setting or the phone's theme changes. */
export function useTheme() {
  const [pref, setPref] = useState(getThemePref);
  const [resolved, setResolved] = useState(() => resolvedTheme());

  useEffect(() => {
    const sync = () => {
      const p = getThemePref();
      setPref(p);
      setResolved(resolvedTheme(p));
      applyTheme(p);
    };
    const mq = media();
    mq?.addEventListener?.('change', sync);
    window.addEventListener('penny-theme', sync);
    return () => {
      mq?.removeEventListener?.('change', sync);
      window.removeEventListener('penny-theme', sync);
    };
  }, []);

  return [pref, resolved];
}
