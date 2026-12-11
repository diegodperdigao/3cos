-- ══════════════════════════════════════════════════════════
-- 013 · Canal "tráfego pago" no resultado diário
-- ══════════════════════════════════════════════════════════
-- crm.partner_daily.channel passa a aceitar 'trafego': resultado vindo de
-- anúncios com a UTM do parceiro, separado do orgânico (link) e do cupom.
-- Idempotente.
-- ══════════════════════════════════════════════════════════
ALTER TABLE crm.partner_daily DROP CONSTRAINT IF EXISTS partner_daily_channel_check;
ALTER TABLE crm.partner_daily ADD CONSTRAINT partner_daily_channel_check CHECK (channel IN ('link', 'cupom', 'trafego'));
