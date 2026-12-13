CREATE OR REPLACE FUNCTION public.mawrid_deleted_user_ids(p_user_ids uuid[])
RETURNS TABLE(user_id uuid)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_ids IS NULL OR cardinality(p_user_ids) = 0 THEN
    RETURN;
  END IF;

  IF cardinality(p_user_ids) > 100 THEN
    RAISE EXCEPTION 'At most 100 user IDs may be checked'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_user_ids) AS requested(user_id)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.profiles AS profile_row
      WHERE profile_row.id = requested.user_id
    )
  ) THEN
    RAISE EXCEPTION 'One or more user IDs could not be verified'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
    SELECT p.id
    FROM public.profiles AS p
    WHERE p.id = ANY (p_user_ids)
      AND p.status = 'deleted';
END;
$function$;

REVOKE ALL ON FUNCTION public.mawrid_deleted_user_ids(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mawrid_deleted_user_ids(uuid[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.mawrid_deleted_user_ids(uuid[]) TO authenticated;

COMMENT ON FUNCTION public.mawrid_deleted_user_ids(uuid[]) IS
  'Returns only deleted profile UUIDs from a bounded set for authenticated display filtering.';
