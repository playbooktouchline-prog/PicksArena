import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { MEDIA, MESSAGE_MAX, PAY_TYPES, QUOTE_MAX, mediaError, type MediaKind, type PayType, type PayTypeRow, type SupportMessage, type SupportThread, type SupportView, type Testimonial } from '../src/shared/community.js';
import { clientIp } from './geo.js';
import { notifyAdmins, notifyUser } from './push.js';
import { db, playerFrom, rateLimit, supabaseConfigured } from './supabase.js';

/** Support chat, testimonials and payment type switches (migration …000011). */

export class CommunityError extends Error {}

const json = (body: unknown, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });

// ---------------------------------------------------------------------------
// Support: player side
// ---------------------------------------------------------------------------

interface ThreadRow {
  id: string;
  user_id: string | null;
  guest_email: string | null;
  guest_secret_hash: string | null;
  status: 'open' | 'closed';
  player_unread: boolean;
  operator_unread: boolean;
  updated_at: string;
}

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const UUID = /^[0-9a-f-]{36}$/i;

/** A signed-in player's own thread, or a visitor's thread when their secret matches. */
async function findThread(req: Request, userId: string | null): Promise<ThreadRow | null> {
  if (userId) {
    const { data, error } = await db().from('support_threads').select('*').eq('user_id', userId).maybeSingle();
    if (error) throw new Error(error.message);
    return data as ThreadRow | null;
  }
  const [id, secret] = (req.headers.get('x-support-token') ?? '').split('.');
  if (!UUID.test(id ?? '') || !secret) return null;
  const { data, error } = await db().from('support_threads').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  const t = data as ThreadRow | null;
  if (!t?.guest_secret_hash) return null;
  return timingSafeEqual(Buffer.from(hash(secret)), Buffer.from(t.guest_secret_hash)) ? t : null;
}

async function messagesOf(threadId: string): Promise<SupportMessage[]> {
  const { data, error } = await db().from('support_messages').select('id, from_operator, body, created_at').eq('thread_id', threadId).order('id', { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return ((data ?? []) as SupportMessage[]).reverse();
}

async function addMessage(threadId: string, body: string, operator: string | null) {
  const { error } = await db().from('support_messages').insert({ thread_id: threadId, from_operator: !!operator, author: operator, body });
  if (error) throw new Error(error.message);
  const flags = operator ? { player_unread: true, operator_unread: false } : { operator_unread: true };
  const { error: ue } = await db().from('support_threads').update({ ...flags, status: 'open', updated_at: new Date().toISOString() }).eq('id', threadId);
  if (ue) throw new Error(ue.message);
}

const cleanMessage = (v: unknown): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) throw new CommunityError('Write a message first.');
  if (s.length > MESSAGE_MAX) throw new CommunityError(`Keep your message under ${MESSAGE_MAX.toLocaleString('en-US')} characters.`);
  return s;
};

const UNAVAILABLE = 'Support chat isn’t available right now. Try again soon.';

/** GET /api/board?view=support[&seen=1] — the caller's own conversation. */
export async function supportGET(req: Request): Promise<Response> {
  if (!supabaseConfigured()) return json({ error: UNAVAILABLE }, 503);
  try {
    const user = await playerFrom(req);
    const t = await findThread(req, user?.id ?? null);
    if (!t) return json({ status: null, unread: false, messages: [] } satisfies SupportView);
    const messages = await messagesOf(t.id);
    if (t.player_unread && new URL(req.url).searchParams.get('seen')) await db().from('support_threads').update({ player_unread: false }).eq('id', t.id);
    return json({ status: t.status, unread: t.player_unread, messages } satisfies SupportView);
  } catch {
    return json({ error: UNAVAILABLE }, 503);
  }
}

/** POST /api/board?view=support {message} — sends a message, starting the conversation if needed. */
export async function supportPOST(req: Request): Promise<Response> {
  if (!supabaseConfigured()) return json({ error: UNAVAILABLE }, 503);
  let b: { message?: unknown };
  try {
    b = await req.json();
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }
  try {
    const user = await playerFrom(req);
    const who = user?.id ?? clientIp(req) ?? 'unknown';
    const limited = await rateLimit(`support:${who}`, 10, 60);
    if (limited) return limited;
    const message = cleanMessage(b.message);

    let t = await findThread(req, user?.id ?? null);
    let token: string | undefined;
    // One alert per unread conversation, not one per message.
    const alert = !t?.operator_unread;
    if (!t) {
      let row: Record<string, unknown>;
      if (user) row = { user_id: user.id };
      else {
        const flood = await rateLimit(`support-new:${who}`, 5, 3600);
        if (flood) return flood;
        const secret = randomBytes(24).toString('base64url');
        row = { id: randomUUID(), guest_secret_hash: hash(secret) };
        token = `${row.id}.${secret}`;
      }
      const { data, error } = await db().from('support_threads').insert(row).select('*').single();
      // Two tabs can start a player's conversation at once; the second one uses the first's.
      if (error?.code === '23505' && user) t = await findThread(req, user.id);
      else if (error) throw new Error(error.message);
      else t = data as ThreadRow;
    }
    await addMessage(t!.id, message, null);
    if (alert) await notifyAdmins({ title: 'New support message', body: `A ${user ? 'player' : 'visitor'} needs help.`, url: '/admin?tab=support' });
    return json({ status: 'open', unread: false, messages: await messagesOf(t!.id), token } satisfies SupportView);
  } catch (e) {
    return e instanceof CommunityError ? json({ error: e.message }, 422) : json({ error: UNAVAILABLE }, 503);
  }
}

// ---------------------------------------------------------------------------
// Support: operator side
// ---------------------------------------------------------------------------

export async function supportThreads(emailOf: (id: string) => Promise<string>): Promise<SupportThread[]> {
  const { data, error } = await db().from('support_threads').select('*').order('updated_at', { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  return Promise.all(
    ((data ?? []) as ThreadRow[]).map(async (t) => ({
      id: t.id,
      user_id: t.user_id,
      email: t.user_id ? await emailOf(t.user_id) : t.guest_email ?? `Visitor ${t.id.slice(0, 4)} (not signed in)`,
      status: t.status,
      operator_unread: t.operator_unread,
      updated_at: t.updated_at,
    })),
  );
}

export async function supportThread(id: string): Promise<{ messages: SupportMessage[] }> {
  if (!UUID.test(id)) throw new CommunityError('Conversation not found.');
  const messages = await messagesOf(id);
  await db().from('support_threads').update({ operator_unread: false }).eq('id', id);
  return { messages };
}

export async function supportAction(b: { action: string; threadId?: unknown; message?: unknown; status?: unknown }, by: string) {
  const id = String(b.threadId ?? '');
  if (!UUID.test(id)) throw new CommunityError('Conversation not found.');
  if (b.action === 'supportReply') {
    await addMessage(id, cleanMessage(b.message), by);
    const { data } = await db().from('support_threads').select('user_id').eq('id', id).maybeSingle();
    return notifyUser(data?.user_id as string | null, { title: 'Support replied', body: 'Open the app to read the message.', url: '/account?support=1' });
  }
  if (b.status !== 'open' && b.status !== 'closed') throw new CommunityError('Choose open or closed.');
  const { error } = await db().from('support_threads').update({ status: b.status, operator_unread: false }).eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------------------
// Testimonials
// ---------------------------------------------------------------------------

const BUCKET = 'testimonials';
interface TestimonialRow {
  id: string;
  name: string;
  detail: string | null;
  quote: string | null;
  image_path: string | null;
  video_path: string | null;
  active: boolean;
}

export async function listTestimonials(all: boolean): Promise<Testimonial[]> {
  let q = db().from('testimonials').select('id, name, detail, quote, image_path, video_path, active').order('created_at', { ascending: false }).limit(50);
  if (!all) q = q.eq('active', true);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const url = (path: string | null) => (path ? db().storage.from(BUCKET).getPublicUrl(path).data.publicUrl : null);
  return ((data ?? []) as TestimonialRow[]).map((t) => ({ id: t.id, name: t.name, detail: t.detail, quote: t.quote, image: url(t.image_path), video: url(t.video_path), active: t.active }));
}

/** GET /api/board?view=testimonials — the home page must load even if these can't. */
export async function testimonialsGET(): Promise<Response> {
  if (!supabaseConfigured()) return json({ testimonials: [] });
  try {
    return json({ testimonials: await listTestimonials(false) }, 200, 'public, max-age=0, s-maxage=30, stale-while-revalidate=60');
  } catch {
    return json({ testimonials: [] });
  }
}

/** Lets the operator's browser upload one file straight to storage. */
export async function testimonialUpload(b: Record<string, unknown>): Promise<{ path: string; token: string }> {
  const kind = b.kind as MediaKind;
  const type = String(b.type ?? '');
  const problem = mediaError(kind, type, Number(b.bytes));
  if (problem) throw new CommunityError(problem);
  const { error: be } = await db().storage.createBucket(BUCKET, {
    public: true,
    fileSizeLimit: MEDIA.video.maxMb * 1024 * 1024,
    allowedMimeTypes: [...Object.keys(MEDIA.image.types), ...Object.keys(MEDIA.video.types)],
  });
  if (be && !/exist/i.test(be.message)) throw new Error(be.message);
  const { data, error } = await db().storage.from(BUCKET).createSignedUploadUrl(`${kind}/${randomUUID()}.${MEDIA[kind].types[type]}`);
  if (error) throw new Error(error.message);
  return { path: data.path, token: data.token };
}

const mediaPath = (kind: MediaKind, v: unknown): string | null => {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !new RegExp(`^${kind}/[0-9a-f-]{36}\\.(${Object.values(MEDIA[kind].types).join('|')})$`).test(v)) throw new CommunityError('Upload that file again.');
  return v;
};

export async function testimonialAction(b: Record<string, unknown>) {
  if (b.action === 'createTestimonial') {
    const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const [name, detail, quote] = [text(b.name), text(b.detail), text(b.quote)];
    const [image_path, video_path] = [mediaPath('image', b.image), mediaPath('video', b.video)];
    if (name.length < 2 || name.length > 60) throw new CommunityError('Enter the customer’s name.');
    if (detail.length > 60) throw new CommunityError('Keep the line under the name to 60 characters.');
    if (quote.length > QUOTE_MAX) throw new CommunityError(`Keep the quote to ${QUOTE_MAX} characters.`);
    if (!quote && !video_path) throw new CommunityError('Add what they said, a video, or both.');
    if (b.consent !== true) throw new CommunityError('Confirm this is a real customer who agreed to be shown.');
    const { error } = await db().from('testimonials').insert({ name, detail: detail || null, quote: quote || null, image_path, video_path, consent: true });
    if (error) throw new Error(error.message);
    return;
  }
  const id = String(b.id ?? '');
  if (!UUID.test(id)) throw new CommunityError('Testimonial not found.');
  if (b.action === 'updateTestimonial') {
    const { error } = await db().from('testimonials').update({ active: b.active === true }).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  const { data, error } = await db().from('testimonials').delete().eq('id', id).select('image_path, video_path');
  if (error) throw new Error(error.message);
  const files = (data ?? []).flatMap((t) => [t.image_path, t.video_path]).filter((p): p is string => !!p);
  if (files.length) await db().storage.from(BUCKET).remove(files);
}

// ---------------------------------------------------------------------------
// Payment types
// ---------------------------------------------------------------------------

/** The switches, or null before the migration has run (deposits then work as they did before). */
export async function payTypes(supported: readonly PayType[]): Promise<PayTypeRow[] | null> {
  const { data, error } = await db().from('pay_types').select('id, enabled');
  if (error) return null;
  const on = new Set((data ?? []).filter((r) => r.enabled).map((r) => r.id as string));
  return PAY_TYPES.map((t) => ({ id: t.id, enabled: on.has(t.id), supported: supported.includes(t.id) }));
}

/** The type to charge, or a message for the player. `undefined` means the switches aren't set up. */
export function choosePayType(rows: PayTypeRow[] | null, wanted: unknown): { type?: PayType } | { error: string } {
  if (!rows) return {};
  const open = rows.filter((r) => r.enabled && r.supported);
  if (!open.length) return { error: 'Deposits aren’t open yet.' };
  if (wanted === undefined && open.length === 1) return { type: open[0].id };
  const hit = open.find((r) => r.id === wanted);
  return hit ? { type: hit.id } : { error: 'Choose how you want to pay.' };
}

export async function setPayType(id: unknown, enabled: unknown, by: string) {
  if (!PAY_TYPES.some((t) => t.id === id)) throw new CommunityError('Unknown payment type.');
  const { error } = await db().from('pay_types').update({ enabled: enabled === true, updated_at: new Date().toISOString(), updated_by: by }).eq('id', id as string);
  if (error) throw new Error(error.message);
}
