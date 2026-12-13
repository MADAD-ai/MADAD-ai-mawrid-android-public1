-- =====================================================================
-- مَوْرِد — فحص المرحلة 0 (قراءة فقط)
-- هذا الملف لا يغيّر أي شيء في قاعدة البيانات. يقرأ فقط.
-- شغّله في Supabase: SQL Editor ← New query ← الصق ← Run
-- النتيجة صف واحد (عشان حد الـ 100 صف في محرر الموبايل).
-- صدّرها CSV (Export ← CSV) وأرسل الملف.
-- =====================================================================
with internal_fns as (
  select p.oid, p.proname
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in (
      '_account_deletion_blockers',
      '_affiliate_release_due',
      '_factory_enter',
      '_gps_validate_input',
      '_madad_sync_supplier_response_stage',
      '_order_has_open_dispute',
      '_order_notif_emit',
      '_payout_separation_required',
      '_rfq_match_suppliers',
      '_rfq_notify',
      '_section_delivered_at',
      '_supplier_section_dues',
      '_v2_auto_approve_settlement',
      '_v2_calc_settlement',
      '_v2_close_section',
      'account_deletion_execute',
      'madad_chat_sync_conversations',
      'madad_expire_supplier_invoices',
      'madad_expire_supplier_responses',
      'madad_v2_advance_sections',
      'madad_v2_expire_prep_extension_requests',
      'madad_v2_expire_rfq_offers',
      'madad_v2_expire_unpaid_sections',
      'madad_v2_notify_payout_overdue',
      'madad_v2_process_workflow_deadlines',
      '_admin_audit'
  )
)
, checks as (
-- 1) هل يستطيع الزائر (anon) أو أي مستخدم مسجّل (authenticated) تشغيل الدوال الداخلية؟
select '1_fn_execute' as check_name,
       proname as item,
       'anon=' || has_function_privilege('anon', oid, 'execute')
       || ' authenticated=' || has_function_privilege('authenticated', oid, 'execute') as result
from internal_fns

union all
-- 2) هل سياسات madad_active_only مقيِّدة (RESTRICTIVE) أم مُتساهلة (PERMISSIVE)؟
select '2_policy_mode', tablename || '.' || policyname, permissive
from pg_policies
where schemaname = 'public' and policyname like 'madad\_active\_only\_%'

union all
-- 3) نوع madad_public_business_ids (جدول أم view) وإعداداته
select '3_object_kind', c.relname,
       'relkind=' || c.relkind::text || ' rls=' || c.relrowsecurity::text
       || ' options=' || coalesce(array_to_string(c.reloptions, ','), '-')
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'madad_public_business_ids'

union all
-- 4) أي جدول في public بدون RLS
select '4_table_no_rls', c.relname, 'rls=off'
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity

union all
-- 5) كل الـ views في public وهل تحترم RLS (security_invoker)
select '5_view', c.relname, coalesce(array_to_string(c.reloptions, ','), 'security_invoker not set')
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('v', 'm')

union all
-- 6) سياسات التخزين (Storage)
select '6_storage_policy', tablename || '.' || policyname,
       cmd || ' ' || permissive || ' to ' || array_to_string(roles, ',')
       || ' using: ' || coalesce(qual, '-') || ' check: ' || coalesce(with_check, '-')
from pg_policies
where schemaname = 'storage'

union all
-- 7) دوال المخطط private (ما ظهرت في النسخة المرسلة)
select '7_private_fn', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
       case when p.prosecdef then 'security definer' else 'security invoker' end
       || ' anon=' || has_function_privilege('anon', p.oid, 'execute')
       || ' authenticated=' || has_function_privilege('authenticated', p.oid, 'execute')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'private'
)
select string_agg(check_name || ' | ' || item || ' | ' || result, E'\n' order by check_name, item) as phase0_result
from checks;
