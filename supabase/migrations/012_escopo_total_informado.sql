-- ══════════════════════════════════════════════════════════
-- 012 · Total informado no item do escopo
-- ══════════════════════════════════════════════════════════
-- Para itens que a agência mede por conta própria (ex.: L-Band da KR3W,
-- "concluído" de cada influenciador na planilha de controle), o progresso
-- usa o total informado em vez de contar as entregas registradas.
-- reported_done null → conta as entregas (comportamento de sempre).
-- Só acrescenta colunas. Idempotente.
-- ══════════════════════════════════════════════════════════

ALTER TABLE crm.partner_scope
  ADD COLUMN IF NOT EXISTS reported_done numeric,
  ADD COLUMN IF NOT EXISTS reported_note text,
  ADD COLUMN IF NOT EXISTS reported_at timestamptz;

NOTIFY pgrst, 'reload schema';
