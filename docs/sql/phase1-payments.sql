-- =====================================================================
-- مَوْرِد — المرحلة 1: تثبيت الدفع الحالي (رمز الدفع + منع تكرار التحويل)
--
-- ماذا يضيف:
--   (أ) عمود payment_code في order_payments_v2: رمز قصير فريد لكل دفعة
--       (مثل MW7K3QXA) يكتبه المشتري في ملاحظة التحويل في بنكك.
--       يُولَّد تلقائيًا لكل دفعة جديدة، ويُملأ للدفعات الموجودة.
--   (ب) منع استخدام نفس رقم العملية أو نفس صورة الإيصال لدفعتين مختلفتين.
--       المحاولة المرفوضة من الإدارة لا تُحسب، فالمشتري يقدر يعيد الإرسال.
--   (ج) دالة للمشتري تعرض رمز دفعته فقط.
--   (د) دالة للإدارة تعرض رمز الدفع وهل رقم العملية أو الإيصال مستخدم في دفعة أخرى.
--
-- لا يغيّر: دوال الدفع الحالية، ولا الدفتر المالي، ولا أي مبلغ أو حالة.
-- كله داخل transaction واحدة، وتشغيله مرتين آمن.
-- قبل التشغيل: تأكد من وجود نسخة احتياطية (Database ← Backups).
-- =====================================================================
begin;

-- (أ) رمز الدفع ------------------------------------------------------
alter table public.order_payments_v2 add column if not exists payment_code text;

create or replace function public._mawrid_new_payment_code()
 returns text
 language plpgsql
 volatile
 set search_path to ''
as $function$
declare
  -- بدون 0 و O و 1 و I و L و S و 5 و 2 و Z و B و 8 و G و 6، لتقليل أخطاء الكتابة
  v_abc constant text := 'ACDEFHJKMNPQRTUVWXY3479';
  v_code text;
  i int;
begin
  loop
    v_code := 'MW';
    for i in 1..6 loop
      v_code := v_code || substr(v_abc, 1 + floor(random() * length(v_abc))::int, 1);
    end loop;
    exit when not exists (select 1 from public.order_payments_v2 p where p.payment_code = v_code);
  end loop;
  return v_code;
end
$function$;

create or replace function public._mawrid_payment_code_fill()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if new.payment_code is null then
    new.payment_code := public._mawrid_new_payment_code();
  end if;
  return new;
end
$function$;

drop trigger if exists trg_mawrid_payment_code on public.order_payments_v2;
create trigger trg_mawrid_payment_code
  before insert on public.order_payments_v2
  for each row execute function public._mawrid_payment_code_fill();

do $$
declare r record;
begin
  for r in select id from public.order_payments_v2 where payment_code is null loop
    update public.order_payments_v2 set payment_code = public._mawrid_new_payment_code() where id = r.id;
  end loop;
end $$;

create unique index if not exists order_payments_v2_payment_code_key
  on public.order_payments_v2 (payment_code);

-- (ب) منع تكرار رقم العملية أو صورة الإيصال ---------------------------
create index if not exists order_payment_attempts_v2_ref_norm_idx
  on public.order_payment_attempts_v2 (upper(regexp_replace(transfer_reference, '\s', '', 'g')));
create index if not exists order_payment_attempts_v2_proof_sha_idx
  on public.order_payment_attempts_v2 (lower(proof_sha256));

create or replace function public._mawrid_payment_dup_guard()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  v_ref text := upper(regexp_replace(coalesce(new.transfer_reference, ''), '\s', '', 'g'));
  v_sha text := lower(coalesce(new.proof_sha256, ''));
begin
  -- قفل قصير على رقم العملية والإيصال حتى لا تمر محاولتان متزامنتان
  perform pg_advisory_xact_lock(hashtextextended('mawrid_payref:' || v_ref, 0));
  perform pg_advisory_xact_lock(hashtextextended('mawrid_paysha:' || v_sha, 0));

  if v_ref <> '' and exists (
    select 1 from public.order_payment_attempts_v2 a
    where upper(regexp_replace(a.transfer_reference, '\s', '', 'g')) = v_ref
      and a.status in ('submitted', 'accepted')
      and (a.payment_id <> new.payment_id or a.status = 'accepted')
  ) then
    raise exception 'رقم العملية مستخدم في إثبات دفع آخر. تأكد من الرقم، أو تواصل مع الدعم إن كان هذا خطأ.'
      using errcode = '23505';
  end if;

  if v_sha <> '' and exists (
    select 1 from public.order_payment_attempts_v2 a
    where lower(a.proof_sha256) = v_sha
      and a.status in ('submitted', 'accepted')
      and (a.payment_id <> new.payment_id or a.status = 'accepted')
  ) then
    raise exception 'صورة الإيصال مستخدمة في إثبات دفع آخر. أرفق إيصال هذا التحويل.'
      using errcode = '23505';
  end if;

  return new;
end
$function$;

drop trigger if exists trg_mawrid_payment_dup_guard on public.order_payment_attempts_v2;
create trigger trg_mawrid_payment_dup_guard
  before insert on public.order_payment_attempts_v2
  for each row execute function public._mawrid_payment_dup_guard();

-- (ج) رمز الدفع للمشتري ---------------------------------------------
create or replace function public.buyer_get_payment_code_v2(p_order_supplier_id uuid)
 returns text
 language sql
 stable security definer
 set search_path to ''
as $function$
  select p.payment_code
  from public.order_payments_v2 p
  where auth.uid() is not null
    and p.order_supplier_id = p_order_supplier_id
    and p.buyer_id = auth.uid()
  limit 1;
$function$;

-- (د) فحص المطابقة للإدارة -------------------------------------------
create or replace function public.admin_payment_checks_v2(p_attempt_ids uuid[])
 returns table(attempt_id uuid, payment_code text, ref_used_elsewhere integer, proof_used_elsewhere integer)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if auth.uid() is null or not public.admin_has_perm('finance.view') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_attempt_ids is null or cardinality(p_attempt_ids) > 100 then
    raise exception 'pass 1 to 100 attempt ids' using errcode = '22023';
  end if;
  return query
  select a.id, p.payment_code,
    (select count(*)::int from public.order_payment_attempts_v2 b
      where b.id <> a.id and b.payment_id <> a.payment_id and b.status <> 'rejected'
        and upper(regexp_replace(b.transfer_reference, '\s', '', 'g'))
          = upper(regexp_replace(a.transfer_reference, '\s', '', 'g'))),
    (select count(*)::int from public.order_payment_attempts_v2 b
      where b.id <> a.id and b.payment_id <> a.payment_id and b.status <> 'rejected'
        and lower(b.proof_sha256) = lower(a.proof_sha256))
  from public.order_payment_attempts_v2 a
  join public.order_payments_v2 p on p.id = a.payment_id
  where a.id = any (p_attempt_ids);
end
$function$;

-- الصلاحيات ----------------------------------------------------------
revoke execute on function public._mawrid_new_payment_code() from public, anon, authenticated;
revoke execute on function public._mawrid_payment_code_fill() from public, anon, authenticated;
revoke execute on function public._mawrid_payment_dup_guard() from public, anon, authenticated;
revoke execute on function public.buyer_get_payment_code_v2(uuid) from public, anon;
grant  execute on function public.buyer_get_payment_code_v2(uuid) to authenticated;
revoke execute on function public.admin_payment_checks_v2(uuid[]) from public, anon;
grant  execute on function public.admin_payment_checks_v2(uuid[]) to authenticated;

commit;
