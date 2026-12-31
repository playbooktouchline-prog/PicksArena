import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign, type JsonWebKey } from 'node:crypto';

/** The web push protocol: message encryption (RFC 8291) and sender identification (RFC 8292). */

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}
export interface PushKeys {
  public_key: string;
  private_jwk: JsonWebKey;
}

const b64 = (s: string) => Buffer.from(s, 'base64url');
const hkdf = (key: Buffer, salt: Buffer, info: Buffer | string, length: number) => Buffer.from(hkdfSync('sha256', key, salt, info, length));

/** The phone companies' own servers. We only ever send there, never to an address someone made up. */
const HOSTS = [/(^|\.)googleapis\.com$/, /(^|\.)google\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

export function validTarget(t: PushTarget): boolean {
  try {
    const u = new URL(t.endpoint);
    const key = b64(t.p256dh);
    return u.protocol === 'https:' && !u.port && !u.username && t.endpoint.length <= 1000 && HOSTS.some((h) => h.test(u.hostname)) && key.length === 65 && key[0] === 4 && b64(t.auth).length === 16;
  } catch {
    return false;
  }
}

export function makeKeys(): PushKeys {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  return { public_key: Buffer.concat([Buffer.from([4]), b64(jwk.x!), b64(jwk.y!)]).toString('base64url'), private_jwk: jwk };
}

/** `fixed` is only for checking against the published example; real messages use fresh random values. */
export function encrypt(text: string, t: Pick<PushTarget, 'p256dh' | 'auth'>, fixed?: { salt: Buffer; privateKey: Buffer }): Buffer {
  const ours = createECDH('prime256v1');
  if (fixed) ours.setPrivateKey(fixed.privateKey);
  else ours.generateKeys();
  const salt = fixed?.salt ?? randomBytes(16);
  const theirs = b64(t.p256dh);
  const pub = ours.getPublicKey();
  const ikm = hkdf(ours.computeSecret(theirs), b64(t.auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, pub]), 32);
  const cipher = createCipheriv('aes-128-gcm', hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12));
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([pub.length]), pub, cipher.update(text), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
}

export function authorization(endpoint: string, keys: PushKeys, subject: string, now = Date.now()): string {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  const sig = sign('sha256', Buffer.from(head), { key: createPrivateKey({ key: keys.private_jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${sig.toString('base64url')}, k=${keys.public_key}`;
}

/** 'gone' = the person removed the app or turned notifications off, so the address can be forgotten. */
export async function deliver(t: PushTarget, payload: string, keys: PushKeys, subject: string): Promise<'sent' | 'gone' | 'failed'> {
  try {
    const res = await fetch(t.endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: { authorization: authorization(t.endpoint, keys, subject), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high' },
      body: new Uint8Array(encrypt(payload, t)),
    });
    return res.ok ? 'sent' : res.status === 404 || res.status === 410 ? 'gone' : 'failed';
  } catch {
    return 'failed';
  }
}
