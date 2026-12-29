import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useStore } from '../store';
import { money } from '../lib/format';
import { MAX_DEPOSIT, MIN_DEPOSIT } from '../lib/payouts';
import {
  cancelWithdrawal,
  fetchPayments,
  getPayTypes,
  requestWithdrawal,
  startDeposit,
  type PaymentMethodRow,
  type PaymentRow,
} from '../lib/supabase';
import { PAY_TYPES, type PayType } from '../shared/community';
import { Icon } from './Icon';

const STATUS_LABEL: Record<string, string> = {
  created: 'Waiting for payment',
  confirming: 'Processing',
  refunded: 'Refunded',
  succeeded: 'Added',
  failed: 'Failed',
  reversed: 'Charged back',
  requested: 'Requested',
  approved: 'Sending',
  paid: 'Sent',
  rejected: 'Declined',
  cancelled: 'Cancelled',
};

/** Review reasons are stored as "code: text"; players only need the text. */
const reasonText = (r: string) => r.replace(/^[a-z_]+: /, '');

const PRESETS = [25, 50, 100, 250];

/** Real-money wallet: deposit via the processor's hosted checkout, withdraw back to a used method, history. */
export function WalletPanel() {
  const { wallet, refreshAccount, notify } = useStore();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<{ payments: PaymentRow[]; methods: PaymentMethodRow[] } | null>(null);
  const [mode, setMode] = useState<'none' | 'deposit' | 'withdraw'>('none');
  const [amount, setAmount] = useState('50');
  const [methodId, setMethodId] = useState('');
  const [types, setTypes] = useState<PayType[] | null>(null);
  const [payType, setPayType] = useState<PayType | undefined>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());

  const load = useCallback(async () => {
    try {
      setData(await fetchPayments());
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (mode !== 'deposit') return;
    getPayTypes().then(
      (r) => {
        setTypes(r.types);
        setPayType((t) => (t && r.types?.includes(t) ? t : r.types?.[0]));
      },
      () => undefined, // the server checks again when they continue
    );
  }, [mode]);

  // Back from the processor: the redirect itself never credits anything — poll until the webhook lands.
  const returned = params.get('deposit');
  const [settling, setSettling] = useState(!!returned);
  useEffect(() => {
    if (!returned) return;
    let n = 0;
    setSettling(true);
    const id = setInterval(async () => {
      n++;
      await Promise.all([load(), refreshAccount()]);
      if (n >= 6) {
        clearInterval(id);
        setSettling(false);
      }
    }, 2000);
    return () => clearInterval(id);
  }, [returned, load, refreshAccount]);

  // Paid, and waiting for us to confirm it: keep checking, so the balance shows up without a reload.
  const confirming = useMemo(() => data?.payments.filter((p) => p.direction === 'deposit' && p.status === 'confirming') ?? [], [data]);
  const waiting = confirming.length;
  const wasWaiting = useRef(0);
  useEffect(() => {
    if (waiting < wasWaiting.current) refreshAccount();
    wasWaiting.current = waiting;
    if (!waiting) return;
    const id = setInterval(() => document.visibilityState === 'visible' && load(), 10_000);
    return () => clearInterval(id);
  }, [waiting, load, refreshAccount]);

  // New form = new idempotency key; retries of the same submission reuse it.
  useEffect(() => {
    key.current = crypto.randomUUID();
  }, [mode, amount, methodId, payType]);

  const withdrawable = useMemo(() => {
    if (!data) return [];
    const used = new Set(data.payments.filter((p) => p.direction === 'deposit' && p.status === 'succeeded').map((p) => p.methodId));
    return data.methods.filter((m) => m.status === 'active' && used.has(m.id));
  }, [data]);
  useEffect(() => {
    if (!methodId && withdrawable[0]) setMethodId(withdrawable[0].id);
  }, [withdrawable, methodId]);

  const cents = Math.round(Number(amount) * 100);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (mode === 'deposit') {
        const r = await startDeposit(cents, payType, key.current);
        window.location.href = r.redirectUrl;
        return;
      }
      await requestWithdrawal(cents, methodId, key.current);
      notify('Withdrawal requested. We’ll review it shortly.');
      setMode('none');
      await Promise.all([load(), refreshAccount()]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const latest = data?.payments.find((p) => p.direction === 'deposit');
  const justPaid = !!returned && (!data || (latest?.status === 'created' && settling));
  const processing = justPaid || waiting > 0;
  const waitingTotal = confirming.reduce((s, p) => s + p.amount, 0);
  const closed = mode === 'deposit' && types?.length === 0;

  return (
    <section className="group" id="wallet">
      <h2 className="group-title">Wallet</h2>

      {processing && (
        <div className="dep-wait" role="status">
          <span className="dep-spin" aria-hidden />
          <div>
            <strong>Processing... Balance will appear shortly</strong>
            {waiting > 0 && (
              <span className="small">
                We received your {money(waitingTotal)} {waiting > 1 ? 'in deposits' : 'deposit'} and are confirming it. You don’t need to pay again.
              </span>
            )}
          </div>
        </div>
      )}
      {returned && !processing && latest && (
        <p className={`adm-banner ${latest.status === 'succeeded' ? 'ok' : ''}`} role="status">
          {latest.status === 'succeeded'
            ? `${money(latest.amount)} was added to your balance.`
            : latest.status === 'failed'
              ? `That deposit didn’t go through${latest.failureReason ? ` (${latest.failureReason.replace(/_/g, ' ')})` : ''}. It wasn’t added to your balance.`
              : latest.status === 'rejected' || latest.status === 'refunded'
                ? `We couldn’t accept your ${money(latest.amount)} deposit. ${latest.status === 'refunded' ? 'It has been refunded.' : 'We’ll refund it to the way you paid.'}`
                : latest.status === 'reversed'
                  ? 'That deposit was charged back.'
                  : 'We haven’t received that payment yet. If you did pay, it will show here soon. Don’t pay again.'}{' '}
          <button type="button" className="text-btn" onClick={() => setParams({}, { replace: true })}>
            Dismiss
          </button>
        </p>
      )}

      <div className="wallet-buttons">
        <button type="button" className={`pill-btn ${mode === 'deposit' ? 'on' : ''}`} onClick={() => setMode(mode === 'deposit' ? 'none' : 'deposit')}>
          <Icon name="plus" size={14} strokeWidth={3} /> Add funds
        </button>
        <button
          type="button"
          className={`ghost-sm ${mode === 'withdraw' ? 'on' : ''}`}
          onClick={() => {
            setMode(mode === 'withdraw' ? 'none' : 'withdraw');
            setAmount(String(Math.max(10, Math.floor(wallet?.available ?? 0))));
          }}
        >
          Withdraw
        </button>
      </div>

      {mode !== 'none' && (
        <form className="adm-card adm-form wallet-form" onSubmit={submit}>
          {mode === 'deposit' && (
            <div className="chips-row">
              {PRESETS.map((p) => (
                <button key={p} type="button" className={`chip ${Number(amount) === p ? 'on' : ''}`} onClick={() => setAmount(String(p))}>
                  ${p}
                </button>
              ))}
            </div>
          )}
          {mode === 'deposit' && types && types.length > 0 && (
            <div className="field" role="group" aria-labelledby="pay-with">
              <span id="pay-with">Pay with</span>
              <div className="chips-row">
                {PAY_TYPES.filter((t) => types.includes(t.id)).map((t) => (
                  <button key={t.id} type="button" className={`chip ${payType === t.id ? 'on' : ''}`} aria-pressed={payType === t.id} onClick={() => setPayType(t.id)}>
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {closed && <p className="adm-banner">Deposits aren’t open yet.</p>}
          <label className="field">
            <span>Amount</span>
            <input type="number" inputMode="decimal" min={MIN_DEPOSIT} max={mode === 'deposit' ? MAX_DEPOSIT : undefined} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </label>
          {mode === 'withdraw' &&
            (withdrawable.length ? (
              <label className="field">
                <span>Send to</span>
                <select value={methodId} onChange={(e) => setMethodId(e.target.value)} required>
                  {withdrawable.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="muted small">Withdrawals go back to a payment method you’ve deposited with. Make a deposit first.</p>
            ))}
          <p className="muted small">
            {mode === 'deposit'
              ? `You’ll finish paying on our payment partner’s secure page. $${MIN_DEPOSIT} minimum, $${MAX_DEPOSIT.toLocaleString('en-US')} maximum per deposit. We confirm each deposit before it reaches your balance.`
              : `Available to withdraw: ${money(wallet?.available ?? 0)}. Withdrawals need a verified identity and are reviewed before they’re sent.`}
          </p>
          {err && <p className="ticket-error">{err}</p>}
          <button type="submit" className="cta" disabled={busy || closed || !(cents >= 1000) || (mode === 'withdraw' && !withdrawable.length)}>
            <span>{busy ? 'Working…' : mode === 'deposit' ? `Continue to payment` : `Request ${Number.isFinite(cents) ? money(cents / 100) : ''} withdrawal`}</span>
            <Icon name="arrow" size={18} />
          </button>
        </form>
      )}

      {data && data.payments.length > 0 && (
        <ul className="pay-history">
          {data.payments.map((p) => (
            <li key={p.id}>
              <span className={`pay-dir ${p.direction}`}>
                <Icon name={p.direction === 'deposit' ? 'down' : 'up'} size={14} strokeWidth={3} />
              </span>
              <div>
                <strong>
                  {p.direction === 'deposit' ? 'Deposit' : 'Withdrawal'} {money(p.amount)}
                </strong>
                <span className="muted small">
                  {new Date(p.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                  {(p.status === 'rejected' || p.status === 'refunded') && p.failureReason ? `. ${reasonText(p.failureReason)}` : ''}
                </span>
              </div>
              <span className={`pay-status s-${p.status}`}>
                {/* An abandoned checkout isn't failed here: the processor may still confirm it, and reconciliation would catch that. */}
                {p.status === 'created' && Date.now() - p.createdAt > 30 * 60_000 ? 'Not completed' : p.direction === 'deposit' && p.status === 'rejected' ? 'Refund on the way' : STATUS_LABEL[p.status] ?? p.status}
              </span>
              {p.status === 'requested' && (
                <button
                  type="button"
                  className="text-btn"
                  onClick={async () => {
                    try {
                      await cancelWithdrawal(p.id);
                      notify('Withdrawal cancelled. The money is back in your balance.');
                      await Promise.all([load(), refreshAccount()]);
                    } catch (e) {
                      setErr((e as Error).message);
                    }
                  }}
                >
                  Cancel
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
