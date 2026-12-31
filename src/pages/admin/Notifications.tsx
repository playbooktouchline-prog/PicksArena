import { useEffect, useState, type FormEvent } from 'react';
import { askConfirm } from '../../components/NativeDialog';
import { Icon } from '../../components/Icon';
import { PushSwitches } from '../../components/PushSwitches';
import { adminAction, adminView } from '../../lib/adminApi';
import { operatorToken } from '../../lib/supabase';
import { PUSH_BODY_MAX, PUSH_LINKS, PUSH_TITLE_MAX } from '../../shared/push';

interface PushView {
  ready: boolean;
  players: number;
  recent: { id: number; at: string; actor: string; details: { title?: string; body?: string; sent?: number } }[];
}

const people = (n: number) => `${n} player${n === 1 ? '' : 's'}`;

export function NotificationsTab({ notify }: { notify: (m: string) => void }) {
  const [view, setView] = useState<PushView | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [url, setUrl] = useState<string>('/board');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setView(await adminView<PushView>(await operatorToken(), { view: 'push' }));
      } catch (e) {
        setErr((e as Error).message);
      }
    })();
  }, []);

  const send = async (test: boolean) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await adminAction<{ sent: number; push: PushView }>(await operatorToken(), { action: 'sendPush', title, body, url, test });
      setView(r.push);
      notify(test ? 'Test sent to your devices' : `Sent to ${r.sent} device${r.sent === 1 ? '' : 's'}`);
      if (!test) {
        setTitle('');
        setBody('');
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await askConfirm({ title: `Send to ${people(view!.players)}?`, message: `“${title.trim()}” goes to their phones right away and can’t be taken back.`, confirmLabel: 'Send now' })) send(false);
  };
  const ready = !!view?.ready;
  const filled = !!title.trim() && !!body.trim();

  return (
    <div className="adm-split">
      <form className="adm-card adm-form" onSubmit={submit}>
        <header className="adm-card-head">
          <h2>Send a notification</h2>
        </header>
        {view && !ready && <p className="adm-error">Notifications need a database update before they can be used.</p>}
        <label className="field">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={PUSH_TITLE_MAX} required placeholder="e.g. Tonight’s picks are up" />
        </label>
        <label className="field">
          <span>
            Message <small className="muted">({PUSH_BODY_MAX - body.length} characters left)</small>
          </span>
          <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={PUSH_BODY_MAX} required />
        </label>
        <label className="field">
          <span>Page it opens</span>
          <select value={url} onChange={(e) => setUrl(e.target.value)}>
            {PUSH_LINKS.map((l) => (
              <option key={l.url} value={l.url}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <p className="muted small">People on a break, self-excluded or blocked never get these.</p>
        {err && (
          <p className="ticket-error" role="alert">
            {err}
          </p>
        )}
        <div className="push-send">
          <button type="submit" className="cta" disabled={busy || !ready || !filled || !view?.players}>
            <span>{view?.players ? `Send to ${people(view.players)}` : 'No players yet'}</span>
            <Icon name="arrow" size={18} />
          </button>
          <button type="button" className="ghost-sm" disabled={busy || !ready || !filled} onClick={() => send(true)}>
            Send me a test
          </button>
        </div>
      </form>

      <div className="adm-stack">
        <section className="adm-card">
          <header className="adm-card-head">
            <h2>Your own alerts</h2>
          </header>
          <PushSwitches admin />
        </section>
        <section className="adm-card">
          <header className="adm-card-head">
            <h2>Sent</h2>
          </header>
          {!view ? (
            !err && <p className="muted">Loading…</p>
          ) : view.recent.length === 0 ? (
            <p className="adm-empty">Nothing sent yet.</p>
          ) : (
            <table className="wpt">
              <thead>
                <tr>
                  <th scope="col">Message</th>
                  <th scope="col">Devices</th>
                  <th scope="col">Sent</th>
                </tr>
              </thead>
              <tbody>
                {view.recent.map((r) => (
                  <tr key={r.id}>
                    <td className="wpt-main">
                      <strong>{r.details.title}</strong>
                      <span className="muted small">{r.details.body}</span>
                    </td>
                    <td data-label="Devices">{r.details.sent ?? 0}</td>
                    <td data-label="Sent">
                      {new Date(r.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                      <br />
                      <span className="muted small">{r.actor.replace(/^operator:/, '')}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
