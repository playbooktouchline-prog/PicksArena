-- =====================================================================
-- Admin-confirmed deposits.
--
-- A verified "deposit.succeeded" event no longer credits the player. The money has been taken,
-- so the deposit waits as 'confirming' until an operator decides:
--   created --(processor: paid)--> confirming --operator confirms--> succeeded [+cash]
--                                             --operator rejects---> rejected  (refund owed)
--   rejected --(refund sent at the processor)--> refunded
--   confirming --(processor: reversed)--> reversed  (never credited, so nothing to claw back)
-- review_deposit locks the row, so two operators confirming at once credit it exactly once;
-- the ledger key 'deposit:<id>' is a second guard.
-- =====================================================================

alter table public.payments add column paid_at timestamptz;

alter table public.payments drop constraint payments_check;
alter table public.payments add constraint payments_check check (
  (direction = 'deposit' and status in ('created', 'confirming', 'succeeded', 'failed', 'reversed', 'rejected', 'refunded')) or
  (direction = 'withdrawal' and status in ('requested', 'approved', 'paid', 'rejected', 'failed', 'cancelled'))
);
create index payments_deposit_review on public.payments (paid_at) where direction = 'deposit' and status in ('confirming', 'rejected');

-- ---------- operator decision ------------------------------------------------
create function public.review_deposit(p_payment uuid, p_decision text, p_reason text, p_by text) returns public.payments
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_pay public.payments;
begin
  if p_decision not in ('confirm', 'reject', 'refunded') then raise exception 'invalid_decision' using errcode = 'P0001'; end if;
  if p_by is null or length(trim(p_by)) = 0 then raise exception 'reviewer required' using errcode = 'P0001'; end if;
  select * into v_pay from public.payments where id = p_payment and direction = 'deposit' for update;
  if not found then raise exception 'payment_not_found' using errcode = 'P0001'; end if;

  if p_decision = 'refunded' then
    if v_pay.status <> 'rejected' then raise exception 'deposit_not_rejected' using errcode = 'P0001'; end if;
    update public.payments set status = 'refunded', reviewed_by = p_by, updated_at = now() where id = v_pay.id returning * into v_pay;
    return v_pay;
  end if;

  if v_pay.status <> 'confirming' then raise exception 'deposit_already_reviewed' using errcode = 'P0001'; end if;
  if p_decision = 'reject' then
    if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'reason required' using errcode = 'P0001'; end if;
    update public.payments set status = 'rejected', failure_reason = p_reason, reviewed_by = p_by, reviewed_at = now(), updated_at = now()
      where id = v_pay.id returning * into v_pay;
    return v_pay;
  end if;

  if exists (select 1 from public.profiles where id = v_pay.user_id and coalesce((flags ->> 'blocked')::boolean, false)) then
    raise exception 'account_blocked' using errcode = 'P0001';
  end if;
  perform public.credit_deposit(v_pay.user_id, v_pay.amount_cents, v_pay.provider_ref, 'deposit:' || v_pay.id);
  update public.payments set status = 'succeeded', reviewed_by = p_by, reviewed_at = now(), updated_at = now()
    where id = v_pay.id returning * into v_pay;
  return v_pay;
end $$;

-- ---------- provider events ---------------------------------------------------
-- Same function as migration 4 except for deposits: paid means 'confirming', not credited.
create or replace function public.process_payment_event(
  p_provider text, p_event_id text, p_type text, p_ref text, p_amount_cents bigint, p_payload jsonb,
  p_method_token text default null, p_method_kind text default null, p_method_label text default null,
  p_holder_hash text default null, p_reason text default null
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_pay public.payments;
  v_result text;
  v_method uuid;
  v_available bigint;
  v_claw bigint;
begin
  if exists (select 1 from public.payment_events where provider = p_provider and event_id = p_event_id) then
    return 'duplicate';
  end if;

  select * into v_pay from public.payments where provider = p_provider and provider_ref = p_ref for update;
  if not found then
    v_result := 'unknown_payment';
  elsif p_type = 'deposit.succeeded' then
    if v_pay.direction <> 'deposit' then v_result := 'wrong_direction';
    elsif v_pay.status in ('confirming', 'succeeded') then v_result := 'already_applied';
    elsif v_pay.status <> 'created' then v_result := 'invalid_state:' || v_pay.status;
    elsif p_amount_cents is distinct from v_pay.amount_cents then
      update public.payments set status = 'failed', failure_reason = format('amount_mismatch: expected %s, provider reported %s', v_pay.amount_cents, p_amount_cents), updated_at = now()
        where id = v_pay.id;
      v_result := 'amount_mismatch';
    else
      if p_method_token is not null then
        insert into public.payment_methods (user_id, provider, provider_token, kind, label, holder_name_hash)
          values (v_pay.user_id, p_provider, p_method_token, coalesce(p_method_kind, 'card'), coalesce(p_method_label, 'Payment method'), p_holder_hash)
        on conflict (provider, provider_token) do update set label = excluded.label
        returning id into v_method;
        if (select user_id from public.payment_methods where id = v_method) <> v_pay.user_id then
          raise exception 'payment_method_belongs_to_another_account' using errcode = 'P0001';
        end if;
      end if;
      update public.payments set status = 'confirming', paid_at = now(), method_id = coalesce(v_method, method_id), updated_at = now() where id = v_pay.id;
      v_result := 'awaiting_confirmation';
    end if;
  elsif p_type = 'deposit.failed' then
    -- Also after 'paid': a bank payment can still bounce while it waits for confirmation.
    if v_pay.direction = 'deposit' and v_pay.status in ('created', 'confirming') then
      update public.payments set status = 'failed', failure_reason = coalesce(p_reason, 'declined'), updated_at = now() where id = v_pay.id;
      v_result := 'failed';
    else v_result := 'ignored:' || v_pay.status; end if;
  elsif p_type = 'deposit.reversed' then
    if v_pay.status = 'rejected' and v_pay.direction = 'deposit' then
      -- The refund we owed has gone out.
      update public.payments set status = 'refunded', updated_at = now() where id = v_pay.id;
      v_result := 'refunded';
    elsif v_pay.status not in ('confirming', 'succeeded') then v_result := 'ignored:' || v_pay.status;
    else
      -- Chargeback: freeze the account and claw back whatever of this deposit is unspent.
      if v_pay.status = 'succeeded' then
        select coalesce(b.balance_cents, 0) into v_available
          from public.ledger_accounts a left join public.ledger_balances b on b.account_id = a.id
         where a.user_id = v_pay.user_id and a.kind = 'user_cash';
        v_claw := least(coalesce(v_available, 0), v_pay.amount_cents);
        if v_claw > 0 then
          perform public.ledger_post('chargeback', 'chargeback:' || v_pay.id, jsonb_build_array(
              jsonb_build_object('account', public.ledger_account('user_cash', v_pay.user_id), 'amount', -v_claw),
              jsonb_build_object('account', public.ledger_account('house_payment_clearing'), 'amount', v_claw)),
            v_pay.user_id, null, p_ref, 'chargeback claw-back');
        end if;
      end if;
      update public.payments set status = 'reversed',
          failure_reason = case when v_pay.status = 'confirming' then 'chargeback before confirmation: never credited'
            else format('chargeback: clawed back %s of %s cents; shortfall %s', v_claw, v_pay.amount_cents, v_pay.amount_cents - v_claw) end,
          updated_at = now() where id = v_pay.id;
      update public.profiles set flags = flags || jsonb_build_object('blocked', true, 'chargeback', true) where id = v_pay.user_id;
      update public.payment_methods set status = 'blocked' where id = v_pay.method_id;
      v_result := 'reversed';
    end if;
  elsif p_type = 'payout.paid' then
    if v_pay.direction <> 'withdrawal' then v_result := 'wrong_direction';
    elsif v_pay.status = 'paid' then v_result := 'already_applied';
    elsif v_pay.status <> 'approved' then v_result := 'invalid_state:' || v_pay.status;
    elsif p_amount_cents is distinct from v_pay.amount_cents then v_result := 'amount_mismatch';
    else
      perform public.ledger_post('withdrawal_paid', 'withdrawal:paid:' || v_pay.id, jsonb_build_array(
          jsonb_build_object('account', public.ledger_account('user_withdrawal_hold', v_pay.user_id), 'amount', -v_pay.amount_cents),
          jsonb_build_object('account', public.ledger_account('house_payment_clearing'), 'amount', v_pay.amount_cents)),
        v_pay.user_id, null, p_ref, 'withdrawal paid out');
      update public.payments set status = 'paid', updated_at = now() where id = v_pay.id;
      v_result := 'paid';
    end if;
  elsif p_type = 'payout.failed' then
    if v_pay.status = 'approved' then
      perform public.release_withdrawal(v_pay, 'failed', coalesce(p_reason, 'payout failed'), null);
      v_result := 'released';
    else v_result := 'ignored:' || v_pay.status; end if;
  else
    v_result := 'unsupported_type';
  end if;

  insert into public.payment_events (provider, event_id, type, provider_ref, amount_cents, payload, result)
    values (p_provider, p_event_id, p_type, p_ref, p_amount_cents, p_payload, v_result);
  return v_result;
end $$;

-- ---------- deposit limits ------------------------------------------------------
-- Paid deposits waiting for confirmation count, so waiting can't be used to go over a limit.
create or replace function public.limit_usage(p_user uuid, p_kind text, p_since timestamptz) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select case p_kind
    when 'deposit' then (select coalesce(sum(amount_cents), 0) from public.payments
                          where user_id = p_user and direction = 'deposit' and created_at >= p_since
                            and (status in ('confirming', 'succeeded', 'reversed') or (status = 'created' and created_at > now() - interval '1 hour')))
    when 'stake' then (select coalesce(sum(stake_cents), 0) from public.entries where user_id = p_user and created_at >= p_since)
    else greatest(0,
           (select coalesce(sum(stake_cents), 0) from public.entries where user_id = p_user and created_at >= p_since)
         - (select coalesce(sum(payout_cents), 0) from public.entries where user_id = p_user and settled_at >= p_since))
  end::bigint
$$;

-- ---------- reconciliation --------------------------------------------------------
-- Same as migration 4, except: deposits waiting for a decision or a refund have their own queues,
-- and a deposit charged back before it was confirmed never had a ledger transaction.
create or replace function public.reconcile_payments()
returns table (issue text, payment_id uuid, provider text, provider_ref text, ours_cents bigint, theirs_cents bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select 'missing_internally', p.id, s.provider, s.provider_ref, p.amount_cents, s.amount_cents
    from public.provider_settlements s
    left join public.payments p on p.provider = s.provider and p.provider_ref = s.provider_ref and p.direction = s.direction
   where p.id is null or not (p.status in ('succeeded', 'paid', 'reversed')
                              or (p.direction = 'deposit' and p.status in ('confirming', 'rejected', 'refunded')))
  union all
  select 'amount_mismatch', p.id, s.provider, s.provider_ref, p.amount_cents, s.amount_cents
    from public.provider_settlements s
    join public.payments p on p.provider = s.provider and p.provider_ref = s.provider_ref and p.direction = s.direction
   where p.amount_cents <> s.amount_cents
  union all
  select 'missing_at_provider', p.id, p.provider, p.provider_ref, p.amount_cents, null
    from public.payments p
   where p.status in ('succeeded', 'paid')
     and exists (select 1 from public.provider_settlements s0 where s0.provider = p.provider)
     and not exists (select 1 from public.provider_settlements s where s.provider = p.provider and s.provider_ref = p.provider_ref and s.direction = p.direction)
  union all
  select 'ledger_missing', p.id, p.provider, p.provider_ref, p.amount_cents, null
    from public.payments p
   where (p.direction = 'deposit'
          and (p.status = 'succeeded' or (p.status = 'reversed' and (p.paid_at is null or p.reviewed_at is not null)))
          and not exists (select 1 from public.ledger_transactions t where t.idempotency_key = 'deposit:' || p.id))
      or (p.direction = 'withdrawal' and p.status = 'paid'
          and not exists (select 1 from public.ledger_transactions t where t.idempotency_key = 'withdrawal:paid:' || p.id))
$$;

-- create or replace keeps the existing grants; only the new function needs its own.
revoke execute on function public.review_deposit(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.review_deposit(uuid, text, text, text) to service_role;
