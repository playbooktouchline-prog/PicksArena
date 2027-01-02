import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { useStore } from '../store';
import { uploadSupportPhoto } from '../lib/photo';
import { askSupportUpload, getSupport, sendSupport } from '../lib/supabase';
import { MESSAGE_MAX, type SupportView } from '../shared/community';
import { Icon } from './Icon';
import { PhotoPicker } from './PhotoPicker';

const OPEN = 'picksarena:support';
/** Opens the chat from anywhere, e.g. the Account page. */
export const openSupport = () => window.dispatchEvent(new Event(OPEN));

/** The link changes on every refresh, so keep showing the first one: otherwise the photo would download again each time. */
function ChatPhoto({ src }: { src: string }) {
  const [shown, setShown] = useState(src);
  return (
    <a className="sup-photo" href={src} target="_blank" rel="noreferrer">
      <img src={shown} alt="Photo in this chat. Tap to open it full size." onError={() => shown !== src && setShown(src)} />
    </a>
  );
}

export function MessageList({ messages, mine }: { messages: SupportView['messages']; mine: 'player' | 'operator' }) {
  const end = useRef<HTMLLIElement>(null);
  const last = messages[messages.length - 1]?.id;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [last]);
  return (
    <ul className="sup-messages" aria-live="polite">
      {messages.map((m, i) => (
        <li key={m.id} ref={i === messages.length - 1 ? end : undefined} className={m.from_operator === (mine === 'operator') ? 'mine' : ''}>
          {m.image ? <ChatPhoto src={m.image} /> : m.image === '' && <p>This photo can’t be opened right now.</p>}
          {m.body && <p>{m.body}</p>}
          <small>
            {m.from_operator === (mine === 'operator') ? 'You' : m.from_operator ? 'Support' : 'Player'},{' '}
            {new Date(m.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
          </small>
        </li>
      ))}
    </ul>
  );
}

/** Customer support chat, on every page except the dashboard. Works signed out too. */
export function SupportChat() {
  const { realMoney, session } = useStore();
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<SupportView | null>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const hidden = !realMoney || pathname === '/admin';
  const userId = session?.userId;

  const load = useCallback(async (seen: boolean) => {
    try {
      setView(await getSupport(seen));
      setErr(null);
    } catch (e) {
      if (seen) setErr((e as Error).message);
    }
  }, []);

  // A different person signed in or out: never show the previous conversation.
  useEffect(() => {
    setView(null);
    setPhoto(null);
  }, [userId]);

  // Open: check every 5 seconds. Closed: every 90 seconds, for the unread dot.
  useEffect(() => {
    if (hidden) return;
    const check = () => document.visibilityState === 'visible' && load(open);
    check();
    const id = setInterval(check, open ? 5000 : 90_000);
    return () => clearInterval(id);
  }, [hidden, open, load, userId]);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN, show);
    return () => window.removeEventListener(OPEN, show);
  }, []);

  // A tapped notification about a reply opens the chat.
  useEffect(() => {
    if (new URLSearchParams(search).has('support')) setOpen(true);
  }, [search]);

  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus();
  }, []);
  useEffect(() => {
    if (!open) return;
    box.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, close]);

  if (hidden) return null;
  const messages = view?.messages ?? [];

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || (!text.trim() && !photo)) return;
    setBusy(true);
    setErr(null);
    try {
      const image = photo ? await uploadSupportPhoto(photo, askSupportUpload) : undefined;
      setView(await sendSupport(text, image));
      setText('');
      setPhoto(null);
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button ref={button} type="button" className={`sup-fab ${pathname === '/board' ? 'on-board' : pathname === '/account' ? 'on-account' : ''}`} aria-expanded={open} aria-label={view?.unread ? 'Support, new reply' : 'Support'} onClick={() => setOpen((o) => !o)}>
        <Icon name="chat" size={20} />
        <span>Support</span>
        {view?.unread && !open && <i aria-hidden />}
      </button>
      {open && (
        <section className="sup-panel" role="dialog" aria-labelledby="sup-title">
          <header>
            <div>
              <h2 id="sup-title">Support</h2>
              <p>{view?.status === 'closed' ? 'This conversation was closed. Write again to reopen it.' : 'Tell us what’s wrong and we’ll reply here.'}</p>
            </div>
            <button type="button" className="icon-btn" aria-label="Close support" onClick={close}>
              <Icon name="close" size={18} />
            </button>
          </header>
          {messages.length > 0 && <MessageList messages={messages} mine="player" />}
          <form onSubmit={send}>
            {err && <p className="ticket-error">{err}</p>}
            <label className="field">
              <span>Message</span>
              <textarea ref={box} rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={MESSAGE_MAX} />
            </label>
            <PhotoPicker photo={photo} onChange={setPhoto} disabled={busy} />
            <button type="submit" className="cta" disabled={busy || (!text.trim() && !photo)}>
              <span>{busy ? 'Sending…' : 'Send message'}</span>
              <Icon name="arrow" size={18} />
            </button>
            {!session && <p className="sup-hint">Replies show in this chat, on this device.</p>}
          </form>
        </section>
      )}
    </>
  );
}
