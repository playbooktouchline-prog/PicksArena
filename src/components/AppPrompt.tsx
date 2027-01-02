import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { isPhone, useInstallPrompt } from '../lib/device';
import { currentPush, enablePush, pushDeclined, pushSupported, syncPush } from '../lib/push';
import { REAL_MONEY, excludedUntil, getPushKey } from '../lib/supabase';
import { nextPromptAt } from '../shared/push';
import { useStore } from '../store';

/**
 * The pop-up on phones that offers to install the app and, once someone is signed in, to turn on
 * notifications. It waits a little after the page opens, then comes back at scattered times
 * (nextPromptAt) until it's accepted or told to stop. It never covers a form, a payment or a lineup.
 */

type Kind = 'install' | 'push';
interface Memory {
  shown: number;
  next: number;
  never?: boolean;
}
const KEY = 'picksarena:prompts';
const NEW: Memory = { shown: 0, next: 0 };

function recall(): Partial<Record<Kind, Memory>> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}
/** False when the browser can't remember: then don't show at all, or it would come back on every page load. */
function remember(kind: Kind, m: Memory): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...recall(), [kind]: m }));
    return true;
  } catch {
    return false;
  }
}

const QUIET = /^\/(admin|login|pay|responsible-gaming)/;
const BUSY = '#splash, .sheet-root, .nd-root, .sup-panel, .ticket-bar, input:focus, textarea:focus, select:focus';

export function AppPrompt() {
  const { session, profile, notify } = useStore();
  const { pathname } = useLocation();
  const install = useInstallPrompt();
  const [kind, setKind] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const userId = session?.userId;
  const quiet = QUIET.test(pathname) || !!excludedUntil(profile?.self_exclusion_until);

  useEffect(() => {
    if (userId) syncPush().catch(() => undefined);
  }, [userId]);

  useEffect(() => {
    if (quiet) setKind(null);
    if (quiet || kind || !isPhone()) return;
    let stop = false;
    const look = async () => {
      const memory = recall();
      const due = (k: Kind) => {
        const m = memory[k] ?? NEW;
        return !m.never && Date.now() >= m.next;
      };
      let pick: Kind | null = null;
      if (!install.installed && due('install')) pick = 'install';
      else if (REAL_MONEY && userId && due('push') && pushSupported() && Notification.permission !== 'denied' && !pushDeclined() && !(await currentPush()) && (await getPushKey()).key) pick = 'push';
      if (stop || !pick || document.visibilityState !== 'visible' || document.querySelector(BUSY)) return;
      const shown = (memory[pick]?.shown ?? 0) + 1;
      // Counted when it appears, so a reload doesn't bring it straight back.
      if (!remember(pick, { shown, next: nextPromptAt(shown, Date.now()) })) return;
      setError(null);
      setKind(pick);
    };
    const check = () => look().catch(() => undefined);
    const first = setTimeout(check, 15_000 + Math.random() * 20_000);
    const again = setInterval(check, 60_000);
    return () => {
      stop = true;
      clearTimeout(first);
      clearInterval(again);
    };
  }, [quiet, kind, userId, install.installed]);

  if (!kind || (kind === 'install' && install.installed) || (kind === 'push' && !userId)) return null;

  const never = () => {
    remember(kind, { ...(recall()[kind] ?? NEW), never: true });
    setKind(null);
  };
  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      if (kind === 'install') await install.prompt();
      else {
        await enablePush();
        notify('Notifications are on');
      }
      setKind(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const steps = kind === 'install' && !install.canPrompt;

  return (
    <section className="ap" role="dialog" aria-labelledby="ap-title">
      <img src="/icons/icon-192.png" alt="" width={48} height={48} />
      <div className="ap-text">
        <h2 id="ap-title">{kind === 'install' ? 'Install ClutchBoard' : 'Know when your lineup finishes'}</h2>
        <p>
          {kind === 'install'
            ? 'Open it from your home screen, full screen, like any other app.'
            : 'Get results, deposit updates, support replies and new picks on this phone. You can choose which in Account.'}
        </p>
      </div>
      {steps && (
        <ol className="ap-steps">
          {install.isIOS ? (
            <>
              <li>
                Tap <b>Share</b>
                <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M10 12V2.5M6.8 5.5 10 2.3l3.2 3.2M6 8.5H4.5v9h11v-9H14" />
                </svg>
                in your browser. It may be behind the <b>•••</b> button.
              </li>
              <li>
                Choose <b>Add to Home Screen</b>, then <b>Add</b>.
              </li>
            </>
          ) : (
            <>
              <li>
                Open your browser’s menu (<b>⋮</b>).
              </li>
              <li>
                Choose <b>Install app</b> or <b>Add to Home screen</b>.
              </li>
            </>
          )}
        </ol>
      )}
      {error && (
        <p className="ap-error" role="alert">
          {error}
        </p>
      )}
      <div className="ap-actions">
        <button type="button" className="ap-later" onClick={() => setKind(null)}>
          {steps ? 'Got it' : 'Not now'}
        </button>
        {!steps && (
          <button type="button" className="ap-yes" disabled={busy} onClick={accept}>
            {kind === 'install' ? 'Install' : 'Turn on'}
          </button>
        )}
      </div>
      {(recall()[kind]?.shown ?? 0) > 1 && (
        <button type="button" className="ap-never" onClick={never}>
          Don’t show this again
        </button>
      )}
    </section>
  );
}
