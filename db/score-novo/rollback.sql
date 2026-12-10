-- Rollback do banco. ANTES: reverter o deploy do app (o app novo pede score_novo).
-- Uma transação: não abre janela sem view. Default privileges re-concedem o ACL;
-- o GRANT explícito garante o ACL de antes (2026-12-09): arwdDxtm para anon,
-- authenticated e service_role; dono postgres.
BEGIN;
SET LOCAL lock_timeout = '3s';
DROP VIEW public.leads_consolidados;
CREATE VIEW public.leads_consolidados AS
 SELECT id, response_id, form_id, form_name, status, submitted_at, started_at, created_at,
    updated_at, time_to_complete, email, whatsapp, nome, instagram, score, fbp, utm_source,
    utm_medium, utm_campaign, utm_content, utm_term, geolocation, device, ip_address,
    calendly_url, calendly_event_id, calendly_invitee_id, answers, submit_history,
    db_created_at, db_updated_at
   FROM get_all_leads() get_all_leads(id, response_id, form_id, form_name, status, submitted_at, started_at, created_at, updated_at, time_to_complete, email, whatsapp, nome, instagram, score, fbp, utm_source, utm_medium, utm_campaign, utm_content, utm_term, geolocation, device, ip_address, calendly_url, calendly_event_id, calendly_invitee_id, answers, submit_history, db_created_at, db_updated_at);
GRANT ALL ON public.leads_consolidados TO anon, authenticated, service_role;
DROP FUNCTION public.get_all_leads_v2();
NOTIFY pgrst, 'reload schema';
COMMIT;
