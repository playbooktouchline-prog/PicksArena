import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let user: { id: string } | null = null;

function from(table: string) {
  let rows = tables[table];
  let act = () => {};
  let newest = false;
  const run = () => {
    act();
    return { data: newest ? [...rows].reverse() : rows, error: null };
  };
  const q = {
    select: () => q,
    limit: () => q,
    order: (_: string, o?: { ascending: boolean }) => ((newest = o?.ascending === false), q),
    eq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] === v)), q),
    update: (p: Row) => ((act = () => rows.forEach((r) => Object.assign(r, p))), q),
    insert: (r: Row) => {
      const row = { id: table === 'support_messages' ? tables[table].length + 1 : randomUUID(), status: 'open', player_unread: false, created_at: new Date().toISOString(), ...r };
      tables[table].push(row);
      rows = [row];
      return q;
    },
    single: async () => ({ data: run().data[0], error: null }),
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
  };
  return q;
}
vi.mock('./supabase.js', () => ({ db: () => ({ from }), supabaseConfigured: () => true, rateLimit: async () => null, playerFrom: async () => user }));

vi.mock('./push.js', () => ({ notifyAdmins: async () => undefined, notifyUser: async () => undefined }));

import { choosePayType, supportAction, supportGET, supportPOST, testimonialAction, testimonialUpload } from './community';

const URL_ = 'http://x/api/board?view=support';
const get = async (token?: string) => (await supportGET(new Request(URL_, { headers: token ? { 'x-support-token': token } : {} }))).json();
const post = (body: unknown, token?: string) => supportPOST(new Request(URL_, { method: 'POST', body: JSON.stringify(body), headers: token ? { 'x-support-token': token } : {} }));

beforeEach(() => {
  tables = { support_threads: [], support_messages: [], testimonials: [] };
  user = null;
});

describe('support chat', () => {
  it('lets a visitor read their own conversation, and nobody else', async () => {
    expect((await post({ message: 'Help' })).status).toBe(200); // no email needed
    const mine = await (await post({ message: 'I can’t sign in' })).json();
    const other = await (await post({ message: 'Private' })).json();
    expect((await get(mine.token)).messages.map((m: Row) => m.body)).toEqual(['I can’t sign in']);
    const [id] = other.token.split('.');
    for (const bad of [undefined, id, `${id}.`, `${id}.wrong`, `${id}.${mine.token.split('.')[1]}`]) expect((await get(bad)).messages).toEqual([]);
    expect(JSON.stringify(tables)).not.toContain(mine.token.split('.')[1]); // only the hash is kept
  });

  it('keeps one conversation per player and delivers replies', async () => {
    user = { id: 'player-1' };
    await post({ message: 'Where is my withdrawal?' });
    await post({ message: 'Hello?' });
    expect(tables.support_threads).toHaveLength(1);
    await supportAction({ action: 'supportReply', threadId: tables.support_threads[0].id, message: 'On its way' }, 'ops@example.com');
    const v = await get();
    expect(v.unread).toBe(true);
    expect(v.messages.at(-1)).toMatchObject({ from_operator: true, body: 'On its way' });
    user = { id: 'player-2' };
    expect((await get()).messages).toEqual([]);
    // A player's thread can't be opened with a visitor token
    user = null;
    expect((await get(`${tables.support_threads[0].id}.anything`)).messages).toEqual([]);
  });

  it('refuses empty and oversized messages', async () => {
    user = { id: 'player-1' };
    expect((await post({ message: '  ' })).status).toBe(422);
    expect((await post({ message: 'x'.repeat(2001) })).status).toBe(422);
    expect(tables.support_messages).toHaveLength(0);
  });
});

describe('testimonials', () => {
  const base = { action: 'createTestimonial', name: 'Test Person', quote: 'Nice', consent: true };
  it('needs consent and something to show, and only accepts files it issued', async () => {
    await expect(testimonialAction({ ...base, consent: 'yes' })).rejects.toThrow(/real customer/);
    await expect(testimonialAction({ ...base, quote: '' })).rejects.toThrow(/video/);
    await expect(testimonialAction({ ...base, image: 'https://evil.example/x.png' })).rejects.toThrow(/again/);
    await expect(testimonialAction({ ...base, image: `video/${randomUUID()}.mp4` })).rejects.toThrow(/again/);
    await testimonialAction({ ...base, image: `image/${randomUUID()}.png` });
    expect(tables.testimonials).toHaveLength(1);
  });
  it('refuses other file types and large files', async () => {
    await expect(testimonialUpload({ kind: 'image', type: 'image/svg+xml', bytes: 10 })).rejects.toThrow(/JPG/);
    await expect(testimonialUpload({ kind: 'video', type: 'video/mp4', bytes: 51 * 1024 * 1024 })).rejects.toThrow(/50 MB/);
  });
});

describe('payment types', () => {
  const rows = (bank: boolean, card: boolean) => [
    { id: 'bank' as const, enabled: bank, supported: true },
    { id: 'card' as const, enabled: card, supported: true },
    { id: 'crypto' as const, enabled: true, supported: false },
  ];
  it('only allows types that are on and that the processor takes', () => {
    expect(choosePayType(null, undefined)).toEqual({});
    expect(choosePayType(rows(true, false), undefined)).toEqual({ type: 'bank' });
    expect(choosePayType(rows(true, true), 'card')).toEqual({ type: 'card' });
    expect(choosePayType(rows(true, true), undefined)).toHaveProperty('error');
    expect(choosePayType(rows(true, true), 'crypto')).toHaveProperty('error');
    expect(choosePayType(rows(true, false), 'card')).toHaveProperty('error');
    expect(choosePayType(rows(false, false), 'card')).toEqual({ error: 'Deposits aren’t open yet.' });
  });
});
