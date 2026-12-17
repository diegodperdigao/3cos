-- ══════════════════════════════════════════════════════════
-- 014 · Ordem das marcas
-- ══════════════════════════════════════════════════════════
-- crm.products.position define a ordem das marcas no menu, no Início e nas
-- abas (menor primeiro). Ocultar uma marca continua sendo status = 'inactive'.
-- Idempotente; não apaga nada.
-- ══════════════════════════════════════════════════════════
ALTER TABLE crm.products ADD COLUMN IF NOT EXISTS position integer;
