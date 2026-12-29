-- =====================================================================
-- 1. All of an entry's players may be on the same team. Still one pick per player, 2 to 6 picks.
-- 2. Visitors can open a support chat without giving an email.
-- =====================================================================

-- Same function as migration 8 without the two-team rule. Replacing keeps its grants (none: only place_entry calls it).
create or replace function public.place_entry_unchecked(p_user uuid, p_picks jsonb, p_stake_cents bigint, p_key text)
returns public.entries
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_entry public.entries;
  v_n int;
  v_players int;
  v_bad record;
  v_mult numeric;
  v_excluded timestamptz;
  v_factor numeric;
begin
  -- Idempotent: the same key returns the original entry.
  select * into v_entry from public.entries where user_id = p_user and idempotency_key = p_key;
  if found then return v_entry; end if;

  if p_key is null or length(p_key) < 8 then raise exception 'idempotency key required' using errcode = 'P0001'; end if;
  if p_stake_cents is null or p_stake_cents < 100 then raise exception 'stake_below_minimum' using errcode = 'P0001'; end if;
  if p_stake_cents > 100000 then raise exception 'stake_above_maximum' using errcode = 'P0001'; end if;

  select self_exclusion_until into v_excluded from public.profiles where id = p_user;
  if v_excluded is not null and v_excluded > now() then
    raise exception 'self_excluded' using errcode = 'P0001';
  end if;

  create temporary table if not exists _req (projection_id uuid, direction public.pick_direction) on commit drop;
  truncate _req;
  insert into _req
    select (x ->> 'projection_id')::uuid, (x ->> 'direction')::public.pick_direction
      from jsonb_array_elements(p_picks) x;

  select count(*) into v_n from _req;
  if v_n < 2 or v_n > 6 then raise exception 'pick_count_out_of_range' using errcode = 'P0001'; end if;
  if (select count(distinct projection_id) from _req) <> v_n then
    raise exception 'duplicate_projection' using errcode = 'P0001';
  end if;

  -- Lock the lines so they can't change or be pulled mid-placement.
  perform 1 from public.projections p join _req r on r.projection_id = p.id for share of p;

  if (select count(*) from public.projections p join _req r on r.projection_id = p.id) <> v_n then
    raise exception 'projection_not_found' using errcode = 'P0001';
  end if;

  -- Lock at start: server-side, per player's game.
  select p.id, g.starts_at, g.status as gstatus, p.status as pstatus into v_bad
    from public.projections p join _req r on r.projection_id = p.id join public.games g on g.id = p.game_id
   where p.status <> 'open' or g.status <> 'scheduled' or g.starts_at <= now()
   limit 1;
  if found then
    if v_bad.starts_at <= now() or v_bad.gstatus <> 'scheduled' then
      raise exception 'game_started' using errcode = 'P0001';
    end if;
    raise exception 'projection_unavailable' using errcode = 'P0001';
  end if;

  select count(distinct p.player_id) into v_players
    from public.projections p join _req r on r.projection_id = p.id;
  if v_players <> v_n then raise exception 'one_pick_per_player' using errcode = 'P0001'; end if;

  -- Venom/Shield lines are More-only; their payout factors multiply the entry's multiplier.
  if exists (select 1 from public.projections p join _req r on r.projection_id = p.id
              where p.tier <> 'standard' and r.direction <> 'more') then
    raise exception 'tiered_more_only' using errcode = 'P0001';
  end if;
  select coalesce(exp(sum(ln(p.payout_factor))), 1) into v_factor
    from public.projections p join _req r on r.projection_id = p.id;
  v_mult := public.entry_multiplier(v_n, v_factor);

  insert into public.entries (user_id, idempotency_key, stake_cents, pick_count, multiplier, potential_payout_cents)
    values (p_user, p_key, p_stake_cents, v_n, v_mult, round(p_stake_cents * v_mult)::bigint)
    returning * into v_entry;

  insert into public.entry_picks (entry_id, projection_id, player_id, team, direction, line, payout_factor)
    select v_entry.id, p.id, p.player_id, p.team, r.direction, p.line, p.payout_factor
      from public.projections p join _req r on r.projection_id = p.id;

  -- Move the stake from the player's cash into escrow. Fails (and rolls
  -- everything back) if the player can't cover it.
  perform public.ledger_post('stake', 'stake:' || v_entry.id, jsonb_build_array(
      jsonb_build_object('account', public.ledger_account('user_cash', p_user), 'amount', -p_stake_cents),
      jsonb_build_object('account', public.ledger_account('house_entry_escrow'), 'amount', p_stake_cents)),
    p_user, v_entry.id, null, 'entry stake');

  return v_entry;
end $$;

alter table public.support_threads drop constraint support_threads_check;
alter table public.support_threads add constraint support_threads_check check (user_id is not null or guest_secret_hash is not null);
