-- Raise the most a player can deposit at once from $2,500 to $40,000.
-- Same function as migration 5 otherwise: location, age, hold, self-exclusion and the
-- player's own deposit limits are all still checked. Keep MAX_DEPOSIT in src/lib/payouts.ts in step.
create or replace function public.start_deposit(p_user uuid, p_amount_cents bigint, p_provider text, p_key text, p_geo bigint)
returns public.payments
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_pay public.payments;
  v_p public.profiles;
begin
  select * into v_pay from public.payments where user_id = p_user and idempotency_key = p_key;
  if found then return v_pay; end if;
  if p_amount_cents is null or p_amount_cents < 1000 then raise exception 'deposit_below_minimum' using errcode = 'P0001'; end if;
  if p_amount_cents > 4000000 then raise exception 'deposit_above_maximum' using errcode = 'P0001'; end if;
  v_p := public.money_gate(p_user, p_geo, 'deposit');
  if v_p.self_exclusion_until is not null and v_p.self_exclusion_until > now() then
    raise exception 'self_excluded' using errcode = 'P0001';
  end if;
  perform public.enforce_limits(p_user, 'deposit', p_amount_cents);
  insert into public.payments (user_id, direction, amount_cents, status, provider, idempotency_key, geo_check_id)
    values (p_user, 'deposit', p_amount_cents, 'created', p_provider, p_key, p_geo)
    returning * into v_pay;
  return v_pay;
end $$;
