-- ══════════════════════════════════════════════════════════
-- 011 · Entregas detalhadas
-- ══════════════════════════════════════════════════════════
-- crm.partner_deliveries.metrics      → métricas próprias de cada formato (jsonb):
--     live:  timing, duration_min, avg_viewers, peak_viewers, hours_watched
--     lband: lband_hours, exhibitions, avg_viewers, peak_viewers, hours_watched
--     story: screens, reach, interactions, replies (impressões ficam em views)
--     vídeo/reel/post: reach, saves
--   views / likes / comments / shares / clicks continuam em colunas (somam no Dashboard).
-- crm.partner_deliveries.proof_url    → comprovante (print, pasta, relatório)
-- crm.partner_deliveries.external_ref → chave de quem importou (ex.: planilha da agência),
--                                       para reimportar sem duplicar
-- crm.partner_deliveries.approved_at / approved_by → quem aprovou e quando
-- crm.partners.agency                 → agência que intermedia o parceiro (ex.: KR3W)
-- Só acrescenta colunas. Idempotente.
-- ══════════════════════════════════════════════════════════

ALTER TABLE crm.partner_deliveries
  ADD COLUMN IF NOT EXISTS metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS proof_url text,
  ADD COLUMN IF NOT EXISTS external_ref text,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS partner_deliveries_ext_uidx
  ON crm.partner_deliveries(partner_id, external_ref) WHERE external_ref IS NOT NULL;

ALTER TABLE crm.partners ADD COLUMN IF NOT EXISTS agency text;

NOTIFY pgrst, 'reload schema';
