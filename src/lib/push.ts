import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../store';
import { getPushKey, postPush } from './supabase';

/** This phone's notifications: on, off and which kind. */

const OFF = 'picksarena:push-off';

/** iPhones only offer this inside the installed app, so it's false in Safari until then. */
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** The person switched notifications off themselves, so don't ask again. */
export function pushDeclined(): boolean {
  try {
    return localStorage.getItem(OFF) === '1';
  } catch {
    return false;
  }
}
function setDeclined(v: boolean) {
  try {
    if (v) localStorage.setItem(OFF, '1');
    else localStorage.removeItem(OFF);
  } catch {
    /* private window */
  }
}

export async function currentPush(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

const parts = (s: PushSubscription) => {
  const { keys } = s.toJSON();
  return { endpoint: s.endpoint, p256dh: keys?.p256dh, auth: keys?.auth };
};

const bytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Must run straight from a tap: browsers ignore the question otherwise. */
export async function enablePush(): Promise<{ news: boolean }> {
  if (!pushSupported()) throw new Error('This browser can’t show notifications. Install the app first.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked for ClutchBoard. Allow them in your phone or browser settings.');
  const { key } = await getPushKey();
  const reg = await navigator.serviceWorker.getRegistration();
  if (!key || !reg) throw new Error('Notifications aren’t available right now. Try again soon.');
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  try {
    const r = await postPush({ action: 'on', ...parts(sub) });
    setDeclined(false);
    return { news: r.news ?? true };
  } catch (e) {
    await sub.unsubscribe().catch(() => false);
    throw e;
  }
}

/** Signing out passes `declined: false`, so the next sign-in on this phone can be asked again. */
export async function disablePush(declined = true) {
  const sub = await currentPush().catch(() => null);
  if (declined) setDeclined(true);
  if (!sub) return;
  await postPush({ action: 'off', endpoint: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe().catch(() => false);
}

/** Keeps the server's copy right after the browser renews the address or another account signs in. */
export async function syncPush(news?: boolean): Promise<{ on: boolean; news: boolean }> {
  const sub = await currentPush();
  if (!sub) return { on: false, news: true };
  const r = await postPush({ action: 'on', ...parts(sub), ...(news === undefined ? {} : { news }) });
  return { on: true, news: r.news ?? true };
}

/** For switches: the state of this device plus actions that report their own errors. */
export function usePush() {
  const { session } = useStore();
  const userId = session?.userId;
  const [state, setState] = useState<{ on: boolean; news: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (userId) syncPush().then(setState, () => setState({ on: false, news: true }));
  }, [userId]);
  const run = useCallback(async (work: () => Promise<{ on: boolean; news: boolean }>) => {
    setBusy(true);
    setError(null);
    try {
      setState(await work());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);
  return {
    supported: pushSupported(),
    state,
    busy,
    error,
    setOn: (on: boolean) =>
      run(async () => {
        if (on) return { on: true, ...(await enablePush()) };
        await disablePush();
        return { on: false, news: true };
      }),
    setNews: (news: boolean) => run(() => syncPush(news)),
  };
}
