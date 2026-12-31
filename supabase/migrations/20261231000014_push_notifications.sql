-- =====================================================================
-- Phone notifications (web push). All three tables are server-only: the app
-- reads and writes them through /api. Nothing here moves money.
-- =====================================================================

-- One row per phone or browser that turned notifications on.
create table public.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%' and length(endpoint) <= 1000),
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  -- false: only results, payments and support replies, never news about picks.
  news boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);

-- What was already announced (e.g. 'entry:<id>'), so nobody gets the same alert twice.
create table public.push_sent (
  key text primary key,
  at timestamptz not null default now()
);

-- The site's own signing key for notifications. The server makes it the first time it's needed.
create table public.push_keys (
  id boolean primary key default true check (id),
  public_key text not null,
  private_jwk jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
alter table public.push_sent enable row level security;
alter table public.push_keys enable row level security;
revoke all on public.push_subscriptions, public.push_sent, public.push_keys from anon, authenticated;
grant all on public.push_subscriptions, public.push_sent, public.push_keys to service_role;
