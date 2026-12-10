-- score_novo na view leads_consolidados (aditivo, sem DROP).
-- Função nova (o tipo de retorno muda, e CREATE OR REPLACE não troca tipo de retorno);
-- a view é recriada com CREATE OR REPLACE, que só aceita colunas NOVAS NO FIM e
-- mantém o ACL. A get_all_leads() antiga fica intacta, para o rollback.
-- Não espera atrás de leitura longa segurando a fila de leitores da view.
SET lock_timeout = '3s';
CREATE OR REPLACE FUNCTION public.get_all_leads_v2()
 RETURNS TABLE(id bigint, response_id text, form_id text, form_name text, status text, submitted_at timestamp with time zone, started_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, time_to_complete numeric, email text, whatsapp text, nome text, instagram text, score integer, fbp text, utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text, geolocation jsonb, device jsonb, ip_address text, calendly_url text, calendly_event_id text, calendly_invitee_id text, answers jsonb, submit_history jsonb, db_created_at timestamp with time zone, db_updated_at timestamp with time zone, score_novo numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_parts text[];
  v_sql   text;
BEGIN
  -- tabela yay_* criada pelo sync sem score_novo entra com NULL, em vez de
  -- derrubar o union inteiro (e a dash junto)
  SELECT array_agg(format($q$
    SELECT
      t.id, t.response_id, t.form_id, fn.name_form AS form_name,
      t.status, t.submitted_at, t.started_at, t.created_at, t.updated_at,
      t.time_to_complete, t.email, t.whatsapp, t.nome, t.instagram, t.score,
      t.fbp, t.utm_source, t.utm_medium, t.utm_campaign, t.utm_content, t.utm_term,
      t.geolocation, t.device, t.ip_address,
      t.calendly_url, t.calendly_event_id, t.calendly_invitee_id,
      t.answers, t.submit_history,
      t.db_created_at, t.db_updated_at,
      %s AS score_novo
    FROM public.%I t
    LEFT JOIN public.forms_names fn ON fn.id_form = t.form_id
  $q$,
    CASE WHEN EXISTS (
      SELECT 1 FROM information_schema.columns ic
      WHERE ic.table_schema = 'public' AND ic.table_name = c.table_name
        AND ic.column_name = 'score_novo'
    ) THEN 't.score_novo::numeric' ELSE 'NULL::numeric' END,
    c.table_name))
  INTO v_parts
  FROM information_schema.tables c
  WHERE c.table_schema = 'public'
    AND c.table_name LIKE 'yay\_%'
    AND c.table_type = 'BASE TABLE';

  IF v_parts IS NULL OR array_length(v_parts, 1) = 0 THEN
    RETURN;
  END IF;

  v_sql := array_to_string(v_parts, E'\nUNION ALL\n');
  RETURN QUERY EXECUTE v_sql;
END;
$function$;

-- espelha o ACL da get_all_leads() (=X para PUBLIC já é o default de função;
-- explícito para não depender disso)
GRANT EXECUTE ON FUNCTION public.get_all_leads_v2() TO PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE VIEW public.leads_consolidados AS
 SELECT id, response_id, form_id, form_name, status, submitted_at, started_at, created_at,
    updated_at, time_to_complete, email, whatsapp, nome, instagram, score, fbp, utm_source,
    utm_medium, utm_campaign, utm_content, utm_term, geolocation, device, ip_address,
    calendly_url, calendly_event_id, calendly_invitee_id, answers, submit_history,
    db_created_at, db_updated_at, score_novo
   FROM get_all_leads_v2() get_all_leads(id, response_id, form_id, form_name, status, submitted_at, started_at, created_at, updated_at, time_to_complete, email, whatsapp, nome, instagram, score, fbp, utm_source, utm_medium, utm_campaign, utm_content, utm_term, geolocation, device, ip_address, calendly_url, calendly_event_id, calendly_invitee_id, answers, submit_history, db_created_at, db_updated_at, score_novo);

-- PostgREST passa a enxergar a coluna nova sem esperar o watcher de DDL
NOTIFY pgrst, 'reload schema';
