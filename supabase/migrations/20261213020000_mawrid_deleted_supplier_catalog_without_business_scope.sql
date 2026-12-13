-- Align deleted-user UUID checks with the authenticated public RFQ supplier catalog.
-- list_rfq_suppliers includes supplier profiles without a businesses row; allow
-- those same public-catalog UUIDs to be checked without widening profiles RLS.

create or replace function public.mawrid_deleted_user_ids(p_user_ids uuid[])
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;

  if p_user_ids is null then return; end if;

  select count(distinct x) into v_count
  from unnest(p_user_ids) as x
  where x is not null;

  if v_count = 0 then return; end if;
  if v_count > 100 then
    raise exception 'too many user ids (maximum 100)' using errcode = '22023';
  end if;

  v_is_admin := coalesce(public.is_admin(), false);

  return query
  with requested as (
    select distinct x as id from unnest(p_user_ids) as x where x is not null
  ),
  permitted as (
    select r.id from requested r
    where v_is_admin
       or r.id = v_uid
       or exists (
         select 1 from public.orders o
         join public.order_suppliers os on os.order_id=o.id
         where (o.buyer_id=v_uid and os.supplier_id=r.id)
            or (os.supplier_id=v_uid and o.buyer_id=r.id)
       )
       or exists (
         select 1 from public.chat_conversations c
         where (c.buyer_id=v_uid and c.supplier_id=r.id)
            or (c.supplier_id=v_uid and c.buyer_id=r.id)
       )
       or exists (
         select 1 from public.rfq_requests q
         where q.requester_id=v_uid and (
           exists(select 1 from public.rfq_recipients rr where rr.rfq_id=q.id and rr.supplier_id=r.id)
           or exists(select 1 from public.rfq_offers ro where ro.rfq_id=q.id and ro.supplier_id=r.id)
         )
       )
       or exists (
         select 1 from public.rfq_recipients rr
         join public.rfq_requests q on q.id=rr.rfq_id
         where rr.supplier_id=v_uid and q.requester_id=r.id
       )
       or exists (
         select 1 from public.rfq_offers ro
         join public.rfq_requests q on q.id=ro.rfq_id
         where ro.supplier_id=v_uid and q.requester_id=r.id
       )
       or exists (
         select 1 from public.businesses b
         where b.owner_id=r.id and private.madad_business_publicly_visible(b.id)
       )
       or exists (
         select 1 from public.profiles p
         where p.id=r.id
           and p.account_type='supplier'
           and not exists (select 1 from public.businesses b where b.owner_id=p.id)
       )
  )
  select p.id from permitted p
  join public.profiles pr on pr.id=p.id
  where pr.status='deleted';
end;
$function$;
