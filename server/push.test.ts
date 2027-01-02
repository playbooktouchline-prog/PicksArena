import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let user: { id: string } | null = null;
let limited = false;
const PK: Record<string, string> = { push_subscriptions: 'endpoint', push_sent: 'key', push_keys: 'id' };

function from(table: string) {
  let rows = tables[table] ?? [];
  let act = (): Row[] | void => undefined;
  const run = () => ({ data: act() ?? rows, error: null as null | { code: string } });
  const keep = (f: (r: Row) => boolean) => ((rows = rows.filter(f)), q);
  const q = {
    select: () => q,
    order: () => q,
    limit: () => q,
    range: (a: number, b: number) => ((rows = rows.slice(a, b + 1)), q),
    eq: (k: string, v: unknown) => keep((r) => r[k] === v),
    neq: (k: string, v: unknown) => keep((r) => r[k] !== v),
    gte: (k: string, v: string) => keep((r) => String(r[k]) >= v),
    in: (k: string, v: unknown[]) => keep((r) => v.includes(r[k])),
    delete: () => ((act = () => void (tables[table] = tables[table].filter((r) => !rows.includes(r)))), q),
    insert: (r: Row) => (tables[table].push({ id: true, ...r }), q),
    upsert: (r: Row | Row[], o: { ignoreDuplicates?: boolean }) => {
      rows = [r].flat().flatMap((x) => {
        const old = tables[table].find((y) => y[PK[table]] === x[PK[table]]);
        if (old) return o.ignoreDuplicates ? [] : [Object.assign(old, x)];
        const row = { news: true, ...x };
        tables[table].push(row);
        return [row];
      });
      return q;
    },
    single: async () => ({ data: run().data[0], error: null }),
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
  };
  return q;
}
vi.mock('./supabase.js', () => ({
  db: () => ({ from, auth: { admin: { listUsers: async () => ({ data: { users: [{ id: 'boss', email: 'boss@x.test', app_metadata: { role: 'superadmin' } }, { id: 'ann', email: 'ann@x.test', app_metadata: {} }] }, error: null }) } } }),
  supabaseConfigured: () => true,
  rateLimit: async () => (limited ? new Response('', { status: 429 }) : null),
  playerFrom: async () => user,
  audit: async () => undefined,
}));

import { nextPromptAt } from '../src/shared/push';
import { broadcast, notifyAdmins, notifySettled, notifyUser, pushGET, pushPOST, pushView } from './push';
import { authorization, encrypt, makeKeys, validTarget } from './webpush';

const b64 = (s: string) => Buffer.from(s, 'base64url');

/** A pretend phone that can read what it's sent. */
function phone(name: string) {
  const ec = createECDH('prime256v1');
  ec.generateKeys();
  const auth = Buffer.alloc(16, name);
  return {
    sub: { endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, p256dh: ec.getPublicKey('base64url'), auth: auth.toString('base64url') },
    read(body: Uint8Array) {
      const m = Buffer.from(body);
      const [salt, theirs, data] = [m.subarray(0, 16), m.subarray(21, 86), m.subarray(86)];
      const h = (k: Buffer, s: Buffer, i: Buffer | string, n: number) => Buffer.from(hkdfSync('sha256', k, s, i, n));
      const ikm = h(ec.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), ec.getPublicKey(), theirs]), 32);
      const d = createDecipheriv('aes-128-gcm', h(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), h(ikm, salt, 'Content-Encoding: nonce\0', 12));
      d.setAuthTag(data.subarray(-16));
      return JSON.parse(Buffer.concat([d.update(data.subarray(0, -16)), d.final()]).subarray(0, -1).toString());
    },
  };
}

let sent: { url: string; init: RequestInit }[] = [];
let answer = (_url: string) => 201;
const post = (body: unknown) => pushPOST(new Request('http://x/api/board?view=push', { method: 'POST', body: JSON.stringify(body) }));
const add = (name: string, user_id: string, extra: Row = {}) => {
  const p = phone(name);
  tables.push_subscriptions.push({ ...p.sub, user_id, news: true, ...extra });
  return p;
};
const got = (p: ReturnType<typeof phone>) => sent.filter((s) => s.url === p.sub.endpoint).map((s) => p.read(s.init.body as Uint8Array));

beforeEach(() => {
  tables = { push_subscriptions: [], push_sent: [], push_keys: [], entries: [], profiles: [], payments: [], audit_log: [] };
  user = null;
  limited = false;
  sent = [];
  answer = () => 201;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => (sent.push({ url, init }), new Response(null, { status: answer(url) })));
});
afterEach(() => vi.unstubAllGlobals());

describe('web push protocol', () => {
  it('matches the published example (RFC 8291, appendix A)', () => {
    const out = encrypt(
      'When I grow up, I want to be a watermelon',
      { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
      { salt: b64('DGv6ra1nlYgDCS1FRnbzlw'), privateKey: b64('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw') },
    );
    expect(out.toString('base64url')).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('signs as this site, for that phone company only', () => {
    const keys = makeKeys();
    const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(authorization('https://web.push.apple.com/abc', keys, 'https://site.test'))!;
    const [h, p, s] = jwt.split('.');
    expect(k).toBe(keys.public_key);
    expect(JSON.parse(b64(p).toString())).toMatchObject({ aud: 'https://web.push.apple.com', sub: 'https://site.test' });
    const pub = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: keys.private_jwk.x, y: keys.private_jwk.y }, format: 'jwk' });
    expect(verify('sha256', Buffer.from(`${h}.${p}`), { key: pub, dsaEncoding: 'ieee-p1363' }, b64(s))).toBe(true);
  });

  it('only accepts real phone company addresses', () => {
    const { sub } = phone('a');
    expect(validTarget(sub)).toBe(true);
    for (const endpoint of ['http://fcm.googleapis.com/x', 'https://evil.test/x', 'https://fcm.googleapis.com.evil.test/x', 'https://evilgoogle.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com:8443/x', 'nonsense']) expect(validTarget({ ...sub, endpoint })).toBe(false);
    expect(validTarget({ ...sub, auth: 'short' })).toBe(false);
  });
});

describe('turning notifications on and off', () => {
  it('needs a signed-in player, follows whoever is signed in, and keeps their news choice', async () => {
    const { sub } = phone('a');
    expect((await post({ action: 'on', ...sub })).status).toBe(401);
    user = { id: 'ann' };
    expect(await (await post({ action: 'on', ...sub })).json()).toEqual({ ok: true, news: true });
    await post({ action: 'on', ...sub, news: false });
    expect(await (await post({ action: 'on', ...sub })).json()).toMatchObject({ news: false });
    user = { id: 'bob' };
    await post({ action: 'on', ...sub });
    expect(tables.push_subscriptions).toHaveLength(1);
    expect(tables.push_subscriptions[0].user_id).toBe('bob');
    expect((await post({ action: 'on', ...sub, endpoint: 'https://evil.test/' })).status).toBe(422);
    user = null;
    await post({ action: 'off', endpoint: sub.endpoint });
    expect(tables.push_subscriptions).toEqual([]);
  });

  it('gives out only the public half of the key', async () => {
    const text = await (await pushGET()).text();
    expect(Object.keys(JSON.parse(text))).toEqual(['key']);
    expect(text).not.toContain('private');
  });
});

describe('sending', () => {
  it('reaches all of one person’s phones, nobody else’s, and forgets removed ones', async () => {
    const [a1, a2, b] = [add('a1', 'ann'), add('a2', 'ann'), add('b', 'bob')];
    answer = (url) => (url.endsWith('a2') ? 410 : 201);
    await notifyUser('ann', { title: 'Hi', body: 'There', url: '/' });
    expect(got(a1)).toEqual([{ title: 'Hi', body: 'There', url: '/' }]);
    expect(got(b)).toEqual([]);
    expect(tables.push_subscriptions.map((s) => s.endpoint)).toEqual([a1.sub.endpoint, b.sub.endpoint]);
    await notifyUser(null, { title: 'x', body: 'x', url: '/' });
    expect(a2).toBeTruthy();
    expect(sent).toHaveLength(2);
  });

  it('admin alerts go to admins only', async () => {
    const [ann, boss] = [add('ann', 'ann'), add('boss', 'boss')];
    await notifyAdmins({ title: 'Deposit', body: 'Waiting', url: '/admin' });
    expect(got(ann)).toEqual([]);
    expect(got(boss)).toHaveLength(1);
  });

  it('never throws when a phone company is down', async () => {
    add('ann', 'ann');
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('down')));
    await expect(notifyUser('ann', { title: 'x', body: 'x', url: '/' })).resolves.toBeUndefined();
    expect(tables.push_subscriptions).toHaveLength(1);
  });

  it('announces each finished lineup once, to its owner', async () => {
    const [ann, bob] = [add('ann', 'ann'), add('bob', 'bob')];
    const at = new Date().toISOString();
    tables.entries = [
      { id: '1', user_id: 'ann', status: 'won', payout_cents: 3000, settled_at: at },
      { id: '2', user_id: 'bob', status: 'lost', payout_cents: 0, settled_at: at },
      { id: '3', user_id: 'bob', status: 'open', settled_at: null },
      { id: '4', user_id: 'bob', status: 'won', payout_cents: 1, settled_at: '2020-01-01T00:00:00Z' },
    ];
    await notifySettled();
    await notifySettled();
    expect(got(ann).map((m) => m.title)).toEqual(['You won $30.00']);
    expect(got(bob).map((m) => m.title)).toEqual(['Your lineup is final']);
  });

  it('news skips people who opted out, are blocked, or are on a break', async () => {
    const [ann, bob, cat, dan, eve] = [add('ann', 'ann'), add('bob', 'bob', { news: false }), add('cat', 'cat'), add('dan', 'dan'), add('eve', 'eve')];
    tables.profiles = [
      { id: 'ann', self_exclusion_until: '2020-01-01T00:00:00Z', flags: {} },
      { id: 'cat', self_exclusion_until: 'infinity', flags: {} },
      { id: 'dan', self_exclusion_until: null, flags: { blocked: true } },
      { id: 'eve', self_exclusion_until: new Date(Date.now() + 864e5).toISOString(), flags: {} },
    ];
    expect((await pushView()).players).toBe(1);
    expect((await broadcast({ title: 'New picks', body: 'Tonight', url: '/board' }, 'boss@x.test')).sent).toBe(1);
    expect(got(ann)).toHaveLength(1);
    for (const p of [bob, cat, dan, eve]) expect(got(p)).toEqual([]);
  });

  it('checks a dashboard message, keeps tests to the admin, and slows down floods', async () => {
    const [ann, boss] = [add('ann', 'ann'), add('boss', 'boss')];
    const ok = { title: 'T', body: 'B', url: '/' };
    for (const bad of [{ title: ' ' }, { title: 'x'.repeat(61) }, { body: '' }, { body: 'x'.repeat(161) }, { url: 'https://evil.test' }]) await expect(broadcast({ ...ok, ...bad }, 'boss@x.test')).rejects.toThrow();
    await broadcast({ ...ok, test: true }, 'boss@x.test');
    expect(got(ann)).toEqual([]);
    expect(got(boss)).toHaveLength(1);
    limited = true;
    await expect(broadcast(ok, 'boss@x.test')).rejects.toThrow('5 messages');
    expect(sent).toHaveLength(1);
  });
});

describe('on the phone', () => {
  const load = (pages: unknown[]) => {
    const on: Record<string, (e: unknown) => void> = {};
    const self = {
      addEventListener: (n: string, f: (e: unknown) => void) => (on[n] = f),
      location: { origin: 'https://site.test' },
      registration: { showNotification: vi.fn(async () => undefined) },
      clients: { matchAll: async () => pages, openWindow: vi.fn(async () => undefined) },
    };
    runInNewContext(readFileSync('public/push-sw.js', 'utf8'), { self, URL });
    const fire = async (name: string, e: Row) => {
      let work: unknown;
      on[name]({ ...e, waitUntil: (p: unknown) => (work = p) });
      await work;
    };
    return { self, fire };
  };

  it('shows the message, even an unreadable one', async () => {
    const { self, fire } = load([]);
    await fire('push', { data: { json: () => ({ title: 'You won', body: 'Nice', url: '/lineups' }) } });
    expect(self.registration.showNotification).toHaveBeenLastCalledWith('You won', expect.objectContaining({ body: 'Nice', data: { url: '/lineups' } }));
    await fire('push', { data: null });
    expect(self.registration.showNotification).toHaveBeenLastCalledWith('ClutchBoard', expect.anything());
  });

  it('opens the right page when tapped, and never another site', async () => {
    const tap = (url: string) => ({ notification: { close: () => undefined, data: { url } } });
    const closed = load([]);
    await closed.fire('notificationclick', tap('/lineups'));
    expect(closed.self.clients.openWindow).toHaveBeenLastCalledWith('https://site.test/lineups');
    await closed.fire('notificationclick', tap('https://evil.test/'));
    expect(closed.self.clients.openWindow).toHaveBeenLastCalledWith('https://site.test/');
    const page: Row = { navigate: vi.fn(async () => ({})) };
    page.focus = async () => page;
    const open = load([page]);
    await open.fire('notificationclick', tap('/account'));
    expect(page.navigate).toHaveBeenCalledWith('https://site.test/account');
    expect(open.self.clients.openWindow).not.toHaveBeenCalled();
  });
});

it('spaces the pop-ups out at random, wider each time', () => {
  const h = 3600_000;
  const range = (n: number) => [nextPromptAt(n, 0, 0) / h, nextPromptAt(n, 0, 1) / h];
  expect([1, 2, 3, 4, 5, 50].map(range)).toEqual([[4, 12], [20, 48], [72, 144], [168, 336], [500, 900], [500, 900]]);
});
