/** Notifications: rules shared by the app, the dashboard and the server. */

export interface PushMessage {
  title: string;
  body: string;
  /** Page to open, always on this site. */
  url: string;
  /** A newer notification with the same tag replaces the older one instead of piling up. */
  tag?: string;
}

export const PUSH_TITLE_MAX = 60;
export const PUSH_BODY_MAX = 160;

/** Where a notification sent from the dashboard may lead. */
export const PUSH_LINKS = [
  { url: '/', label: 'Home' },
  { url: '/board', label: 'Board' },
  { url: '/lineups', label: 'Lineups' },
] as const;

const HOUR = 3600_000;
/** Shortest and longest wait, in hours, after the 1st, 2nd, 3rd… time a pop-up was shown. The last one repeats. */
const GAPS = [
  [4, 12],
  [20, 48],
  [72, 144],
  [168, 336],
  [500, 900],
] as const;

/** Scattered on purpose: a random moment in a window that gets wider each time, so it never feels like a nag. */
export function nextPromptAt(timesShown: number, now: number, random = Math.random()): number {
  const [min, max] = GAPS[Math.min(Math.max(timesShown, 1), GAPS.length) - 1];
  return now + (min + (max - min) * random) * HOUR;
}
