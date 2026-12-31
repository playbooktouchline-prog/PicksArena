import { PUSH_BODY_MAX, PUSH_LINKS, PUSH_TITLE_MAX, type PushMessage } from '../src/shared/push.js';
import { listOperators } from './console.js';
import { clientIp } from './geo.js';
import { db, playerFrom, rateLimit, supabaseConfigured } from './supabase.js';
import { deliver, makeKeys, validTarget, type PushKeys, type PushTarget } from './webpush.js';

/**
 * Notifications: who gets them and when (migration …000014).
 * The notify* functions never throw and wait only a few seconds: an alert that can't be sent must never
 * undo or hold up the payment, reply or result it is about.
 */

export class PushError extends Error {}

const SITE = 'https://picks-arena.vercel.app';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const usd = (cents: unknown) => (Number(cents) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

let cached: PushKeys | null = null;
async function keys(): Promise<PushKeys> {
  if (cached) return cached;
  const read = async () => {
    const { data, error } = await db().from('push_keys').select('public_key, private_jwk').maybeSingle();
    if (error) throw new Error(error.message);
    return data as PushKeys | null;
  };
  let k = await read();
  if (!k) {
    // Two first visitors at once: the database keeps one key, and both use it.
    const { error } = await db().from('push_keys').insert(makeKeys());
    if (error && error.code !== '23505') throw new Error(error.message);
    k = await read();
  }
  if (!k) throw new Error('No notification key.');
  return (cached = k);
}

// ---------------------------------------------------------------------------
// A phone turning notifications on or off
// ---------------------------------------------------------------------------

const UNAVAILABLE = 'Notifications aren’t available right now. Try again soon.';

/** GET /api/board?view=push — the public key a phone needs to subscribe; null while notifications aren't set up. */
export async function pushGET(): Promise<Response> {
  if (!supabaseConfigured()) return json({ key: null });
  return json({ key: await keys().then((k) => k.public_key, () => null) });
}

/** POST /api/board?view=push {action: 'on' | 'off', endpoint, p256dh, auth, news?} */
export async function pushPOST(req: Request): Promise<Response> {
  if (!supabaseConfigured()) return json({ error: UNAVAILABLE }, 503);
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  const limited = await rateLimit(`push:${clientIp(req) ?? 'unknown'}`, 30, 60);
  if (limited) return limited;
  const endpoint = String(b?.endpoint ?? '');
  if (b?.action === 'off') {
    // Only the phone itself knows its address, so this works after signing out too.
    const { error } = await db().from('push_subscriptions').delete().eq('endpoint', endpoint);
    return error ? json({ error: UNAVAILABLE }, 503) : json({ ok: true });
  }
  const user = await playerFrom(req);
  if (!user) return json({ error: 'Sign in to turn on notifications.' }, 401);
  const target: PushTarget = { endpoint, p256dh: String(b?.p256dh ?? ''), auth: String(b?.auth ?? '') };
  if (!validTarget(target)) return json({ error: 'This browser can’t receive notifications.' }, 422);
  const { data, error } = await db()
    .from('push_subscriptions')
    .upsert({ ...target, user_id: user.id, updated_at: new Date().toISOString(), ...(typeof b.news === 'boolean' ? { news: b.news } : {}) }, { onConflict: 'endpoint' })
    .select('news')
    .single();
  return error ? json({ error: UNAVAILABLE }, 503) : json({ ok: true, news: data.news });
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

type Sub = PushTarget & { user_id: string };

async function subs(filter: { users?: string[]; news?: boolean }): Promise<Sub[]> {
  if (filter.users && !filter.users.length) return [];
  const out: Sub[] = [];
  for (let at = 0; ; at += 1000) {
    let q = db().from('push_subscriptions').select('endpoint, p256dh, auth, user_id');
    if (filter.users) q = q.in('user_id', filter.users);
    if (filter.news) q = q.eq('news', true);
    const { data, error } = await q.order('endpoint').range(at, at + 999);
    if (error) throw new Error(error.message);
    out.push(...(data as Sub[]));
    if (data.length < 1000) return out;
  }
}

async function send(to: Sub[], m: PushMessage): Promise<number> {
  if (!to.length) return 0;
  const k = await keys();
  const gone: string[] = [];
  let sent = 0;
  for (let i = 0; i < to.length; i += 50) {
    const batch = to.slice(i, i + 50);
    const results = await Promise.all(batch.map((s) => deliver(s, JSON.stringify(m), k, SITE)));
    results.forEach((r, n) => (r === 'sent' ? sent++ : r === 'gone' && gone.push(batch[n].endpoint)));
  }
  // Addresses are long, so a few at a time.
  for (let i = 0; i < gone.length; i += 20) await db().from('push_subscriptions').delete().in('endpoint', gone.slice(i, i + 20));
  return sent;
}

const quietly = async (work: () => Promise<unknown>) => {
  if (!supabaseConfigured()) return;
  await work().catch((e) => console.error('notification not sent:', (e as Error).message));
};

export const notifyUser = (userId: string | null | undefined, m: PushMessage) => quietly(async () => userId && send(await subs({ users: [userId] }), m));

export const notifyAdmins = (m: PushMessage) => quietly(async () => send(await subs({ users: (await listOperators()).map((o) => o.id) }), m));

/** Tells the player what happened to their deposit or withdrawal. */
export const notifyPayment = (paymentId: string, what: 'deposit.confirm' | 'deposit.reject' | 'withdrawal.approve' | 'withdrawal.reject') =>
  quietly(async () => {
    const { data: p } = await db().from('payments').select('user_id, amount_cents').eq('id', paymentId).maybeSingle();
    if (!p) return;
    const amount = usd(p.amount_cents);
    const m = {
      'deposit.confirm': { title: 'Deposit confirmed', body: `${amount} is in your balance and ready to play.` },
      'deposit.reject': { title: 'Deposit not accepted', body: `We couldn’t accept your ${amount} deposit. Message support if you have questions.` },
      'withdrawal.approve': { title: 'Withdrawal approved', body: `Your ${amount} withdrawal is on its way.` },
      'withdrawal.reject': { title: 'Withdrawal not approved', body: `${amount} is back in your balance. Message support if you have questions.` },
    }[what];
    await send(await subs({ users: [p.user_id as string] }), { ...m, url: '/account' });
  });

/** Tells players about lineups that just finished. Safe to call often: each lineup is announced once. */
export const notifySettled = (now = Date.now()) =>
  quietly(async () => {
    const { data, error } = await db()
      .from('entries')
      .select('id, user_id, status, payout_cents')
      .neq('status', 'open')
      .gte('settled_at', new Date(now - 2 * 3600_000).toISOString())
      .limit(500);
    if (error) throw new Error(error.message);
    const done = (data ?? []) as { id: string; user_id: string; status: string; payout_cents: number }[];
    if (!done.length) return;
    const { data: fresh, error: ce } = await db()
      .from('push_sent')
      .upsert(done.map((e) => ({ key: `entry:${e.id}` })), { onConflict: 'key', ignoreDuplicates: true })
      .select('key');
    if (ce) throw new Error(ce.message);
    const mine = new Set((fresh ?? []).map((r) => r.key as string));
    const news = done.filter((e) => mine.has(`entry:${e.id}`));
    const phones = await subs({ users: [...new Set(news.map((e) => e.user_id))] });
    await Promise.all(
      news.map((e) =>
        send(
          phones.filter((s) => s.user_id === e.user_id),
          e.status === 'won'
            ? { title: `You won ${usd(e.payout_cents)}`, body: 'Your lineup hit. The money is in your balance.', url: '/lineups' }
            : e.status === 'refunded'
              ? { title: 'Lineup refunded', body: `${usd(e.payout_cents)} is back in your balance.`, url: '/lineups' }
              : { title: 'Your lineup is final', body: 'It didn’t hit this time. See how each pick finished.', url: '/lineups' },
        ),
      ),
    );
  });

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

/** Players who can be sent news: opted in, and not blocked, on a break or self-excluded. */
async function audience(): Promise<Sub[]> {
  const all = await subs({ news: true });
  const ids = [...new Set(all.map((s) => s.user_id))];
  const skip = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db().from('profiles').select('id, self_exclusion_until, flags').in('id', ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const p of data ?? []) {
      const until = p.self_exclusion_until as string | null;
      if ((until && (until === 'infinity' || Date.parse(until) > Date.now())) || (p.flags as Record<string, unknown> | null)?.blocked) skip.add(p.id as string);
    }
  }
  return all.filter((s) => !skip.has(s.user_id));
}

export async function pushView() {
  const to = await audience().catch(() => null);
  if (!to) return { ready: false, players: 0, recent: [] };
  const { data } = await db().from('audit_log').select('id, at, actor, details').eq('action', 'operator.pushSent').order('id', { ascending: false }).limit(20);
  return { ready: true, players: new Set(to.map((s) => s.user_id)).size, recent: data ?? [] };
}

/** Sends a message to everyone who opted in, or with `test` only to the admin's own phones. */
export async function broadcast(b: Record<string, unknown>, by: string): Promise<{ sent: number; message: PushMessage }> {
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const message: PushMessage = { title: text(b.title), body: text(b.body), url: text(b.url) };
  if (!message.title || message.title.length > PUSH_TITLE_MAX) throw new PushError(`Write a title of up to ${PUSH_TITLE_MAX} characters.`);
  if (!message.body || message.body.length > PUSH_BODY_MAX) throw new PushError(`Write a message of up to ${PUSH_BODY_MAX} characters.`);
  if (!PUSH_LINKS.some((l) => l.url === message.url)) throw new PushError('Choose the page it opens.');
  if (b.test === true) {
    const me = (await listOperators()).find((o) => o.email === by);
    const to = await subs({ users: me ? [me.id] : [] });
    if (!to.length) throw new PushError('Turn on notifications on this device first, then send yourself a test.');
    const sent = await send(to, message);
    if (!sent) throw new PushError('The test didn’t go through. Turn notifications off and on again, then retry.');
    return { sent, message };
  }
  if (await rateLimit('push-broadcast', 5, 3600)) throw new PushError('That’s 5 messages in an hour. Wait a while, so players don’t switch notifications off.');
  return { sent: await send(await audience(), message), message };
}
