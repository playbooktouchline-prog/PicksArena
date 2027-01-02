import { useInstallPrompt } from '../lib/device';
import { usePush } from '../lib/push';

/** Notification switches for this device: on Account for players, and on the dashboard for admins. */
export function PushSwitches({ admin = false }: { admin?: boolean }) {
  const push = usePush();
  const { isIOS, installed } = useInstallPrompt();
  if (!push.supported)
    return <p className="muted small">{isIOS && !installed ? 'On iPhone, add ClutchBoard to your home screen first, then open it from there and come back to this page.' : 'This browser can’t show notifications. Try Chrome, or install the app.'}</p>;
  const on = !!push.state?.on;
  return (
    <div className="push-switches">
      <label className="switch">
        <input type="checkbox" checked={on} disabled={push.busy || !push.state} onChange={(e) => push.setOn(e.target.checked)} />
        <span className="switch-ui" aria-hidden />
        <span>
          <strong>Notifications on this device</strong>
          <small>{admin ? 'New deposits to confirm and new support messages.' : 'Lineup results, deposits, withdrawals and support replies.'}</small>
        </span>
      </label>
      {on && !admin && (
        <label className="switch">
          <input type="checkbox" checked={!!push.state?.news} disabled={push.busy} onChange={(e) => push.setNews(e.target.checked)} />
          <span className="switch-ui" aria-hidden />
          <span>
            <strong>New picks and news</strong>
            <small>Occasional messages from ClutchBoard.</small>
          </span>
        </label>
      )}
      {push.error && (
        <p className="ticket-error" role="alert">
          {push.error}
        </p>
      )}
    </div>
  );
}
