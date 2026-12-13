-- =====================================================================
-- مَوْرِد — إصلاح المرحلة 0 (مقترح، ينتظر الموافقة)
--
-- آخر تحديث: 13 ديسمبر 2026، بعد نتيجة phase0-verify.sql من قاعدة البيانات الحية.
-- الفحص الحي أكّد أن الدوال الداخلية مقفولة وأن سياسات madad_active_only_*
-- من نوع RESTRICTIVE، فحُذف الجزءان (أ) و(ب) من هذا الملف لأنهما غير لازمين.
-- بقي إصلاح واحد فقط: list_rfq_suppliers.
--
-- قبل التشغيل: تأكد من وجود نسخة احتياطية (Database ← Backups).
-- الملف داخل transaction واحدة: لو فشل أي سطر لا يتغيّر شيء. وتشغيله مرتين آمن.
-- create or replace يحافظ على صلاحيات الدالة كما هي.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- list_rfq_suppliers: استبعاد الحسابات غير النشطة (المحذوفة والموقوفة)
-- التغيير الوحيد: السطر "and p.status = 'active'".
-- بعده يمكن حذف الفلتر المؤقت من mawrid-clar.v1.js (حسابات التجربة تبقى
-- تحتاج علامة واضحة في الخادم، انظر docs/DB-AUDIT.md).
-- ---------------------------------------------------------------------
create or replace function public.list_rfq_suppliers(p_query text default null::text)
 returns table(supplier_id uuid, display_name text, business_type text, city text, matches boolean)
 language sql
 stable security definer
 set search_path to ''
as $function$
  select p.id,
         coalesce(b.business_name, nullif(trim(p.full_name),''), 'مورد'),
         b.business_type, b.city,
         (nullif(trim(coalesce(p_query,'')),'') is not null and exists (
            select 1 from public.products pr where pr.supplier_id = p.id and pr.is_active
              and (position(lower(trim(p_query)) in lower(pr.name)) > 0 or position(lower(pr.name) in lower(trim(p_query))) > 0)))
  from public.profiles p
  left join lateral (select * from public.businesses b2 where b2.owner_id = p.id order by b2.created_at limit 1) b on true
  where auth.uid() is not null and p.account_type = 'supplier' and p.id <> auth.uid()
    and p.status = 'active'
    and (b.id is null or private.madad_business_publicly_visible(b.id))
  order by 5 desc, 2
  limit 200;
$function$;

commit;
