-- مَوْرِد — فحص المرحلة 1 (قراءة فقط، لا يغيّر شيئًا). النتيجة صف واحد.
select concat_ws(' | ',
  'codes=' || (select count(*) from public.order_payments_v2 where payment_code is not null)
           || '/' || (select count(*) from public.order_payments_v2),
  'code_trigger=' || exists(select 1 from pg_trigger where tgname = 'trg_mawrid_payment_code'),
  'dup_trigger=' || exists(select 1 from pg_trigger where tgname = 'trg_mawrid_payment_dup_guard'),
  'buyer_fn=' || has_function_privilege('authenticated', 'public.buyer_get_payment_code_v2(uuid)', 'execute'),
  'admin_fn=' || has_function_privilege('authenticated', 'public.admin_payment_checks_v2(uuid[])', 'execute'),
  'anon_blocked=' || not has_function_privilege('anon', 'public.buyer_get_payment_code_v2(uuid)', 'execute'),
  'old_duplicate_refs=' || (
    select count(*) from (
      select upper(regexp_replace(transfer_reference, '\s', '', 'g'))
      from public.order_payment_attempts_v2
      where status <> 'rejected'
      group by 1 having count(distinct payment_id) > 1) d)
) as phase1_result;
