import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../../components/Icon';
import { REAL_MONEY } from '../../lib/supabase';

/** The dashboard's frame: a slim top bar, a side menu and the page, laid out like WordPress admin. */

export type Tab = 'overview' | 'players' | 'games' | 'picks' | 'lineups' | 'payments' | 'support' | 'notifications' | 'testimonials' | 'compliance' | 'admins' | 'audit';

/** One list for the menu, the page titles and which tabs exist. `gap` starts a new group in the menu. */
const PAGES: { id: Tab; label: string; icon: IconName; hint: string; live?: boolean; gap?: boolean }[] = [
  { id: 'overview', label: 'Dashboard', icon: 'board', hint: 'What needs you today.' },
  { id: 'games', label: 'Games', icon: 'calendar', hint: 'Add games and close them when they finish.', gap: true },
  { id: 'picks', label: 'Picks', icon: 'trend', hint: 'Player lines people can choose, and their final results.' },
  { id: 'lineups', label: 'Lineups', icon: 'ticket', hint: 'Ready-made lineups shown on the homepage.' },
  { id: 'players', label: 'Players', icon: 'user', hint: 'Accounts, balances and activity.', live: true, gap: true },
  { id: 'payments', label: 'Payments', icon: 'bolt', hint: 'Deposits, withdrawals and payment types.', live: true },
  { id: 'support', label: 'Support', icon: 'chat', hint: 'Messages from players and visitors.', live: true },
  { id: 'notifications', label: 'Notifications', icon: 'phone', hint: 'Send a message to players’ phones, and get your own alerts.', live: true },
  { id: 'testimonials', label: 'Testimonials', icon: 'star', hint: 'Reviews shown on the homepage.', live: true, gap: true },
  { id: 'compliance', label: 'Compliance', icon: 'shield', hint: 'Identity checks and where people can play.', live: true, gap: true },
  { id: 'admins', label: 'Admins', icon: 'home', hint: 'Who can open this dashboard.', live: true },
  { id: 'audit', label: 'Activity log', icon: 'eye', hint: 'Everything that happened, and who did it.', live: true },
];
const OPEN_PAGES = PAGES.filter((p) => REAL_MONEY || !p.live);
export const toTab = (t: string | null): Tab => OPEN_PAGES.find((p) => p.id === t)?.id ?? 'overview';

export interface Badge {
  n: number;
  level?: string;
  label: string;
}

const FOLD = 'pa-admin-folded';
function savedFold() {
  try {
    return localStorage.getItem(FOLD) === '1';
  } catch {
    return false;
  }
}

export function AdminShell({ tab, go, badges, email, onSignOut, children }: { tab: Tab; go: (t: Tab) => void; badges: Partial<Record<Tab, Badge>>; email?: string; onSignOut: () => void; children: ReactNode }) {
  const [folded, setFolded] = useState(savedFold);
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const page = PAGES.find((p) => p.id === tab)!;

  // The player site's own bars and support button step aside while the dashboard is open.
  useEffect(() => {
    document.documentElement.classList.add('wpa-on');
    return () => document.documentElement.classList.remove('wpa-on');
  }, []);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [open]);

  const visit = (t: Tab) => {
    setOpen(false);
    go(t);
  };
  const fold = () => {
    setFolded(!folded);
    try {
      localStorage.setItem(FOLD, folded ? '0' : '1');
    } catch {
      /* private window: the menu just isn't remembered */
    }
  };

  return (
    <div className={`wpa ${folded ? 'folded' : ''} ${open ? 'open' : ''}`}>
      <header className="wpa-bar">
        <button ref={toggle} type="button" className="wpa-burger" aria-label="Menu" aria-expanded={open} aria-controls="wpa-menu" onClick={() => setOpen(!open)}>
          <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M3 5h14M3 10h14M3 15h14" />
          </svg>
        </button>
        <Link to="/" className="wpa-site" title="Open the site players see">
          <Icon name="home" size={16} />
          <span>ClutchBoard</span>
        </Link>
        {(['payments', 'support'] as const).map((t) => {
          const b = badges[t];
          return b?.n ? (
            <button key={t} type="button" className="wpa-note" aria-label={b.label} title={b.label} onClick={() => visit(t)}>
              <Icon name={PAGES.find((p) => p.id === t)!.icon} size={15} /> {b.n}
            </button>
          ) : null;
        })}
        <button type="button" className="wpa-new" onClick={() => visit('picks')}>
          <Icon name="plus" size={15} strokeWidth={2.5} /> New pick
        </button>
        <span className="wpa-me">{email}</span>
        <button type="button" className="wpa-out" aria-label="Sign out" title="Sign out" onClick={onSignOut}>
          <Icon name="logout" size={15} /> <span>Sign out</span>
        </button>
      </header>

      {open && <div className="wpa-shade" onClick={() => setOpen(false)} />}

      <nav id="wpa-menu" className="wpa-menu" aria-label="Admin">
        <ul>
          {OPEN_PAGES.map((p) => {
            const b = badges[p.id];
            return (
              <li key={p.id} className={p.gap ? 'gap' : ''}>
                <button type="button" className={p.id === tab ? 'on' : ''} aria-current={p.id === tab ? 'page' : undefined} title={folded ? p.label : undefined} onClick={() => visit(p.id)}>
                  <Icon name={p.icon} size={18} />
                  <span className="wpa-label">{p.label}</span>
                  {!!b?.n && (
                    <span className={`wpa-badge ${b.level ?? ''}`} title={b.label}>
                      {b.n}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" className="wpa-fold" aria-pressed={folded} title={folded ? 'Expand menu' : undefined} onClick={fold}>
          <Icon name="arrow" size={16} />
          <span className="wpa-label">{folded ? 'Expand menu' : 'Collapse menu'}</span>
        </button>
      </nav>

      <div className="wpa-main">
        <header className="wpa-title">
          <h1>{page.label}</h1>
          <p>{page.hint}</p>
        </header>
        {children}
      </div>
    </div>
  );
}

/** "All (4) | Upcoming (2)" links above a table. */
export function Views<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; n: number }[] }) {
  return (
    <div className="wpa-views" role="group" aria-label="Show">
      {items.map((i) => (
        <button key={i.id} type="button" aria-pressed={value === i.id} onClick={() => onChange(i.id)}>
          {i.label} <span>({i.n})</span>
        </button>
      ))}
    </div>
  );
}
