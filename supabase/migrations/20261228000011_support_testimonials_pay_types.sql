-- =====================================================================
-- Customer support chat, customer testimonials and payment type switches.
-- All four tables are server-only: the app reads and writes them through /api,
-- which checks who is asking. Nothing here moves money.
-- =====================================================================

-- One conversation per player. Visitors who can't sign in get one too, opened with a
-- secret kept in their browser (only its hash is stored).
create table public.support_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete cascade,
  guest_email text check (length(guest_email) <= 254),
  guest_secret_hash text,
  status text not null default 'open' check (status in ('open', 'closed')),
  player_unread boolean not null default false,
  operator_unread boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (user_id is not null or (guest_email is not null and guest_secret_hash is not null))
);
create index on public.support_threads (updated_at desc);

create table public.support_messages (
  id bigint generated always as identity primary key,
  thread_id uuid not null references public.support_threads (id) on delete cascade,
  from_operator boolean not null,
  author text,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on public.support_messages (thread_id, id);

create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 60),
  detail text check (length(detail) <= 60),
  quote text check (length(quote) <= 500),
  image_path text,
  video_path text,
  -- The operator confirms a real customer said this and agreed to it being shown.
  consent boolean not null check (consent),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (quote is not null or video_path is not null)
);

create table public.pay_types (
  id text primary key check (id in ('bank', 'card', 'cashapp', 'crypto')),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);
-- Card stays on so deposits behave as they did before this migration.
insert into public.pay_types (id, enabled) values ('bank', false), ('card', true), ('cashapp', false), ('crypto', false);

alter table public.support_threads enable row level security;
alter table public.support_messages enable row level security;
alter table public.testimonials enable row level security;
alter table public.pay_types enable row level security;
revoke all on public.support_threads, public.support_messages, public.testimonials, public.pay_types from anon, authenticated;
grant all on public.support_threads, public.support_messages, public.testimonials, public.pay_types to service_role;
