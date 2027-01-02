import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { PhotoPicker } from '../../components/PhotoPicker';
import { PushSwitches } from '../../components/PushSwitches';
import { MessageList } from '../../components/SupportChat';
import { adminAction, adminView } from '../../lib/adminApi';
import { uploadSupportPhoto } from '../../lib/photo';
import { operatorToken } from '../../lib/supabase';
import { MESSAGE_MAX, type SupportMessage, type SupportThread } from '../../shared/community';

const when = (s: string) => new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Every support conversation, refreshed while the dashboard is open. Used for the tab's count too. */
export function useSupportThreads(on: boolean) {
  const [threads, setThreads] = useState<SupportThread[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setThreads((await adminView<{ threads: SupportThread[] }>(await operatorToken(), { view: 'support' })).threads);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    if (!on) return;
    load();
    const id = setInterval(() => document.visibilityState === 'visible' && load(), 20_000);
    return () => clearInterval(id);
  }, [on, load]);
  return { threads, setThreads, error };
}

export function SupportTab({ threads, setThreads, error, openPlayer }: { threads: SupportThread[] | null; setThreads: (t: SupportThread[]) => void; error: string | null; openPlayer: (id: string) => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[] | null>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const thread = threads?.find((t) => t.id === selected);

  useEffect(() => {
    if (!selected) return;
    let alive = true;
    setMessages(null);
    setText('');
    setPhoto(null);
    const load = async () => {
      try {
        const r = await adminView<{ messages: SupportMessage[] }>(await operatorToken(), { view: 'supportThread', id: selected });
        if (alive) setMessages(r.messages);
      } catch (e) {
        if (alive) setErr((e as Error).message);
      }
    };
    load();
    const id = setInterval(() => document.visibilityState === 'visible' && load(), 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [selected]);

  const act = async (body: Record<string, unknown>, attach?: File | null) => {
    setBusy(true);
    setErr(null);
    try {
      if (attach) body.image = await uploadSupportPhoto(attach, async (type, bytes) => adminAction(await operatorToken(), { action: 'supportUpload', type, bytes }));
      const r = await adminAction<{ messages: SupportMessage[]; threads: SupportThread[] }>(await operatorToken(), { ...body, threadId: selected });
      setMessages(r.messages);
      setThreads(r.threads);
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const reply = async (e: FormEvent) => {
    e.preventDefault();
    if (await act({ action: 'supportReply', message: text }, photo)) {
      setText('');
      setPhoto(null);
    }
  };

  if (!threads) return <p className="muted">{error ?? 'Loading conversations…'}</p>;
  return (
    <div className="adm-split sup-admin">
      <section className="adm-card">
        <header className="adm-card-head">
          <h2>Conversations</h2>
          <span className="muted">{threads.filter((t) => t.operator_unread).length} new</span>
        </header>
        <PushSwitches admin />
        {threads.length === 0 ? (
          <p className="adm-empty">No messages yet. Players reach you with the Support button.</p>
        ) : (
          <ul className="sup-threads">
            {threads.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className={t.id === selected ? 'on' : ''}
                  aria-pressed={t.id === selected}
                  onClick={() => {
                    setSelected(t.id);
                    setErr(null);
                    setThreads(threads.map((x) => (x.id === t.id ? { ...x, operator_unread: false } : x)));
                  }}
                >
                  <strong>{t.email}</strong>
                  <small>
                    {t.user_id ? 'Player' : 'Not signed in'}, {when(t.updated_at)}
                  </small>
                  {t.operator_unread ? <span className="pd-tag ok">New</span> : t.status === 'closed' ? <span className="pd-tag">Closed</span> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="adm-card">
        {err && <p className="ticket-error">{err}</p>}
        {!thread ? (
          <p className="adm-empty">Choose a conversation to read and reply.</p>
        ) : (
          <>
            <header className="adm-card-head wrap">
              <h2 className="pd-email">{thread.email}</h2>
              <div className="adm-row-actions">
                {thread.user_id && (
                  <button type="button" className="ghost-sm" onClick={() => openPlayer(thread.user_id!)}>
                    Open account
                  </button>
                )}
                <button type="button" className="ghost-sm" disabled={busy} onClick={() => act({ action: 'supportStatus', status: thread.status === 'open' ? 'closed' : 'open' })}>
                  {thread.status === 'open' ? 'Close conversation' : 'Reopen'}
                </button>
              </div>
            </header>
            {!thread.user_id && <p className="muted small">They weren’t signed in, so this email isn’t confirmed. Don’t share account details with them here.</p>}
            {messages ? <MessageList messages={messages} mine="operator" /> : <p className="muted">Loading…</p>}
            <form className="adm-form" onSubmit={reply}>
              <label className="field">
                <span>Reply</span>
                <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={MESSAGE_MAX} />
              </label>
              <PhotoPicker photo={photo} onChange={setPhoto} disabled={busy} />
              <button type="submit" className="pill-btn sm" disabled={busy || (!text.trim() && !photo)}>
                Send reply
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
