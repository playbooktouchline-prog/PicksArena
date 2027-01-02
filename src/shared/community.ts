/** Support chat, testimonials and payment types: shapes shared by the API and the app. */

export interface SupportMessage {
  id: number;
  from_operator: boolean;
  body: string;
  /** A link to the photo that works for an hour. null: no photo. '': there is one, but it can't be opened. */
  image: string | null;
  created_at: string;
}

/** What a player or visitor sees of their own conversation. */
export interface SupportView {
  status: 'open' | 'closed' | null;
  unread: boolean;
  messages: SupportMessage[];
  /** Returned once, when a visitor starts a conversation without signing in. */
  token?: string;
}

export interface SupportThread {
  id: string;
  user_id: string | null;
  email: string;
  status: 'open' | 'closed';
  operator_unread: boolean;
  updated_at: string;
}

export interface Testimonial {
  id: string;
  name: string;
  detail: string | null;
  quote: string | null;
  image: string | null;
  video: string | null;
  active: boolean;
}

export const MESSAGE_MAX = 2000;
export const QUOTE_MAX = 500;

/** Browsers all play these. Files go straight to storage, never through the API. */
export const MEDIA = {
  image: { types: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string, string>, maxMb: 5 },
  video: { types: { 'video/mp4': 'mp4', 'video/webm': 'webm' } as Record<string, string>, maxMb: 50 },
};
export type MediaKind = keyof typeof MEDIA;

export function mediaError(kind: MediaKind, type: string, bytes: number): string | null {
  const m = MEDIA[kind];
  if (!m) return 'Choose a photo or a video.';
  if (!m.types[type]) return kind === 'image' ? 'Use a JPG, PNG or WebP photo.' : 'Use an MP4 or WebM video.';
  if (!(bytes > 0) || bytes > m.maxMb * 1024 * 1024) return `Use a ${kind === 'image' ? 'photo' : 'video'} under ${m.maxMb} MB.`;
  return null;
}

export const PAY_TYPES = [
  { id: 'bank', label: 'Bank transfer', hint: 'Direct deposit from a bank account' },
  { id: 'card', label: 'Card', hint: 'Debit or credit card' },
  { id: 'cashapp', label: 'Cash App', hint: 'Cash App must approve your business first' },
  { id: 'crypto', label: 'Crypto', hint: 'Needs a processor that handles crypto' },
] as const;
export type PayType = (typeof PAY_TYPES)[number]['id'];

export interface PayTypeRow {
  id: PayType;
  enabled: boolean;
  /** The connected processor can take it */
  supported: boolean;
}
