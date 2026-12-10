-- Definição da get_all_leads() original (v1), lida do banco em 2026-12-09. Referência para rollback.
CREATE OR REPLACE FUNCTION public.get_all_leads()
 RETURNS TABLE(id bigint, response_id text, form_id text, form_name text, status text, submitted_at timestamp with time zone, started_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, time_to_complete numeric, email text, whatsapp text, nome text, instagram text, score integer, fbp text, utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text, geolocation jsonb, device jsonb, ip_address text, calendly_url text, calendly_event_id text, calendly_invitee_id text, answers jsonb, submit_history jsonb, db_created_at timestamp with time zone, db_updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_parts text[];
  v_sql   text;
BEGIN
  SELECT array_agg(format($q$
    SELECT
      t.id, t.response_id, t.form_id, fn.name_form AS form_name,
      t.status, t.submitted_at, t.started_at, t.created_at, t.updated_at,
      t.time_to_complete, t.email, t.whatsapp, t.nome, t.instagram, t.score,
      t.fbp, t.utm_source, t.utm_medium, t.utm_campaign, t.utm_content, t.utm_term,
      t.geolocation, t.device, t.ip_address,
      t.calendly_url, t.calendly_event_id, t.calendly_invitee_id,
      t.answers, t.submit_history,
      t.db_created_at, t.db_updated_at
    FROM public.%I t
    LEFT JOIN public.forms_names fn ON fn.id_form = t.form_id
  $q$, c.table_name))
  INTO v_parts
  FROM information_schema.tables c
  WHERE c.table_schema = 'public'
    AND c.table_name LIKE 'yay_%'
    AND c.table_type = 'BASE TABLE';

  IF v_parts IS NULL OR array_length(v_parts, 1) = 0 THEN
    RETURN;
  END IF;

  v_sql := array_to_string(v_parts, E'\nUNION ALL\n');
  RETURN QUERY EXECUTE v_sql;
END;
$function$;
