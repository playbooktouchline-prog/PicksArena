import { afterEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';

const u = (over: Partial<User>): User => ({ id: 'x', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '', ...over }) as User;

const users = [
  u({ id: 'boss', email: 'boss@example.com', app_metadata: { role: 'superadmin' } }),
  u({ id: 'op', email: 'op@example.com', app_metadata: { role: 'operator' } }),
  u({ id: 'player', email: 'player@example.com' }),
];
vi.mock('./supabase.js', () => ({
  audit: async () => undefined,
  db: () => ({
    auth: {
      admin: {
        listUsers: async () => ({ data: { users }, error: null }),
        // Like Supabase: app_metadata is merged, not replaced.
        updateUserById: async (id: string, p: Partial<User>) => (Object.assign(users.find((x) => x.id === id)!.app_metadata, p.app_metadata), { error: null }),
      },
    },
  }),
}));

import { isOperatorUser, isSuperAdmin, setOperator } from './console';

describe('operator access', () => {
  afterEach(() => {
    delete process.env.OPERATOR_EMAILS;
  });
  it('grants by server-set role', () => {
    expect(isOperatorUser(u({ app_metadata: { role: 'operator' } }))).toBe(true);
    expect(isOperatorUser(u({ app_metadata: { role: 'superadmin' } }))).toBe(true);
    expect(isOperatorUser(u({ user_metadata: { role: 'operator' } }))).toBe(false); // players can edit user_metadata
    expect(isSuperAdmin(u({ user_metadata: { role: 'superadmin' } }))).toBe(false);
    expect(isSuperAdmin(u({ app_metadata: { role: 'operator' } }))).toBe(false);
  });
  it('grants listed emails only once the email is confirmed', () => {
    process.env.OPERATOR_EMAILS = 'Owner@Example.com, ops@example.com';
    expect(isOperatorUser(u({ email: 'owner@example.com', email_confirmed_at: '2026-01-01' }))).toBe(true);
    expect(isOperatorUser(u({ email: 'owner@example.com' }))).toBe(false);
    expect(isOperatorUser(u({ email: 'someone@example.com', email_confirmed_at: '2026-01-01' }))).toBe(false);
    expect(isOperatorUser(u({ email: 'owner@example.com', email_confirmed_at: '2026-01-01', app_metadata: { role: 'removed' } }))).toBe(false);
    expect(isOperatorUser(null)).toBe(false);
  });
  it('lets only the super admin choose admins, and nobody change the super admin', async () => {
    const as = (by: string, email: string, grant: boolean) => setOperator(email, grant, `operator:${by}`, by);
    await expect(as('op@example.com', 'player@example.com', true)).rejects.toThrow(/Only the super admin/);
    await expect(as('admin-password', 'player@example.com', true)).rejects.toThrow(/Only the super admin/);
    await expect(as('op@example.com', 'boss@example.com', false)).rejects.toThrow(/Only the super admin/);
    await expect(as('boss@example.com', 'boss@example.com', true)).rejects.toThrow(/is the super admin/);
    await as('boss@example.com', 'Player@example.com', true);
    expect(isOperatorUser(users[2])).toBe(true);
    await as('boss@example.com', 'player@example.com', false);
    expect(isOperatorUser(users[2])).toBe(false);
    expect(isSuperAdmin(users[0])).toBe(true);
  });
});
