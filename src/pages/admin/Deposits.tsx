import { useCallback, useEffect, useState } from 'react';
import { adminView, type PaymentsData } from '../../lib/adminApi';
import { operatorToken } from '../../lib/supabase';
import { ReasonPicker } from '../Admin';

const SOON_MIN = 15;
const URGENT_MIN = 60;

const REJECT_REASONS = [
  ['name_mismatch', 'Name on the payment doesn’t match the account'],
  ['not_received', 'The payment didn’t arrive in our account'],
  ['suspected_fraud', 'The payment couldn’t be verified'],
  ['other', 'Other (explain in the note)'],
] as const;

const minutes = (since: string) => Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 60_000));
/** '' = just arrived, 'soon' = 15 minutes or more, 'urgent' = an hour or more. */
export const waitLevel = (since: string | null) => (!since || minutes(since) < SOON_MIN ? '' : minutes(since) < URGENT_MIN ? 'soon' : 'urgent');
function waited(since: string) {
  const m = minutes(since);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) return `${Math.floor(m / 60)} h ${m % 60} min`;
  return `${Math.floor(m / 1440)} days`;
}
const usd = (c: number | null | undefined) => (c == null ? '—' : (Number(c) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }));

/** How many paid deposits are waiting, refreshed while the dashboard is open on any tab. */
export function useDepositAlert(on: boolean) {
  const [state, setState] = useState<{ count: number; oldest: string | null }>({ count: 0, oldest: null });
  const load = useCallback(async () => {
    try {
      setState(await adminView<{ count: number; oldest: string | null }>((await operatorToken()) ?? '', { view: 'deposits' }));
    } catch {
      /* keep the last known count; the Payments tab reports errors */
    }
  }, []);
  useEffect(() => {
    if (!on) return;
    load();
    const id = setInterval(() => document.visibilityState === 'visible' && load(), 20_000);
    return () => clearInterval(id);
  }, [on, load]);
  return { ...state, load };
}

export function DepositAlert({ count, oldest, open }: { count: number; oldest: string | null; open: () => void }) {
  if (!count || !oldest) return null;
  const level = waitLevel(oldest);
  return (
    <div className={`dep-alert ${level}`} role={level === 'urgent' ? 'alert' : 'status'}>
      <div>
        <strong>
          {level === 'urgent' ? 'Urgent: ' : ''}
          {count === 1 ? '1 deposit is' : `${count} deposits are`} waiting for you to confirm
        </strong>
        <span className="muted small">Longest wait: {waited(oldest)}. Players can’t use the money until you confirm it.</span>
      </div>
      <button type="button" className="pill-btn sm" onClick={open}>
        Review now
      </button>
    </div>
  );
}

export function DepositQueue({ d, busy, act }: { d: PaymentsData; busy: boolean; act: (body: Record<string, unknown>) => Promise<boolean> }) {
  const urgent = d.depositQueue.filter((p) => waitLevel(p.paid_at) === 'urgent').length;
  return (
    <>
      <section className="adm-card">
        <header className="adm-card-head">
          <h2>Deposits to confirm</h2>
          <span className={urgent ? 'neg' : 'muted'}>{urgent ? `${urgent} urgent, ${d.depositQueue.length} waiting` : `${d.depositQueue.length} waiting`}</span>
        </header>
        {d.depositQueue.length === 0 ? (
          <p className="adm-empty">Nothing waiting.</p>
        ) : (
          <>
            <p className="muted small">These players have paid. Check the money arrived at the processor, then confirm to add it to their balance. Longest wait first.</p>
            <ul className="adm-rows dep-q">
              {d.depositQueue.map((p) => {
                const level = waitLevel(p.paid_at);
                const flags = Object.keys(p.profile?.flags ?? {}).filter((k) => p.profile?.flags[k] === true);
                return (
                  <li key={p.id} className={`adm-row ${level}`}>
                    <div className="adm-row-main">
                      <span className="pick-title">
                        <strong>{usd(p.amount_cents)}</strong>
                        <span>{p.email}</span>
                        <span className={`dep-time ${level}`}>
                          {level === 'urgent' ? 'Urgent, ' : ''}
                          {minutes(p.paid_at) < 1 ? 'just now' : `waiting ${waited(p.paid_at)}`}
                        </span>
                      </span>
                      <span className="wd-context">
                        <span>Paid with <b>{p.payment_methods?.label ?? 'unknown method'}</b></span>
                        <span>ID check <b>{p.profile?.kyc_status ?? 'none'}</b></span>
                        <span>Balance now <b>{usd(p.wallet?.available_cents ?? 0)}</b></span>
                        {flags.length > 0 && <span className="neg">Flags: {flags.join(', ')}</span>}
                      </span>
                      <span className="muted small">
                        Paid {new Date(p.paid_at).toLocaleString()}, {p.provider} ref {p.provider_ref ?? 'none'}
                      </span>
                    </div>
                    <div className="adm-row-actions">
                      <button type="button" className="pill-btn sm" disabled={busy} onClick={() => act({ action: 'reviewDeposit', paymentId: p.id, decision: 'confirm' })}>
                        Confirm {usd(p.amount_cents)}
                      </button>
                      <ReasonPicker reasons={REJECT_REASONS} label="Reject" busy={busy} onPick={(reason) => act({ action: 'reviewDeposit', paymentId: p.id, decision: 'reject', reason })} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {d.refundsDue.length > 0 && (
        <section className="adm-card">
          <header className="adm-card-head">
            <h2>Refunds to send</h2>
            <span className="neg">{d.refundsDue.length}</span>
          </header>
          <p className="muted small">You rejected these after the player paid. Send the money back in your processor’s own dashboard, then mark it here.</p>
          <ul className="adm-rows">
            {d.refundsDue.map((p) => (
              <li key={p.id} className="adm-row">
                <div className="adm-row-main">
                  <strong>
                    {usd(p.amount_cents)} to {p.email}
                  </strong>
                  <span className="muted small">
                    {p.provider} ref {p.provider_ref ?? 'none'}. {p.failure_reason}
                  </span>
                </div>
                <div className="adm-row-actions">
                  <button type="button" className="ghost-sm" disabled={busy} onClick={() => act({ action: 'reviewDeposit', paymentId: p.id, decision: 'refunded' })}>
                    I’ve refunded it
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
