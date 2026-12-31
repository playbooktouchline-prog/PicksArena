import { useSyncExternalStore } from 'react';

/** Light haptic tick on devices that support it (Android Chrome). No-op elsewhere. */
export function haptic(pattern: number | number[] = 8) {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
  } catch {
    /* ignore */
  }
}

/** The browser's own install question (Chrome, Edge and Samsung Internet on Android, and desktop). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const nav = typeof navigator === 'undefined' ? null : navigator;
/** iPads say they are Macs, but Macs have no touch screen. */
const isIOS = !!nav && (/iphone|ipad|ipod/i.test(nav.userAgent) || (/macintosh/i.test(nav.userAgent) && nav.maxTouchPoints > 1));
export const isPhone = () => isIOS || /android/i.test(navigator.userAgent);

// Browsers ask once, often before any page has drawn, so listen from the start and share it with every button.
let install: { event: BeforeInstallPromptEvent | null; installed: boolean } = {
  event: null,
  installed: typeof window !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true),
};
const listeners = new Set<() => void>();
const update = (next: Partial<typeof install>) => {
  install = { ...install, ...next };
  listeners.forEach((l) => l());
};
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    update({ event: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => update({ installed: true, event: null }));
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useInstallPrompt() {
  const { event, installed } = useSyncExternalStore(subscribe, () => install);
  return {
    installed,
    canPrompt: !!event,
    isIOS,
    prompt: async () => {
      if (!event) return;
      update({ event: null }); // each question can only be asked once
      await event.prompt();
      await event.userChoice;
    },
  };
}
