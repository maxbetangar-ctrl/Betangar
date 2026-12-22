-- ═══════════════════════════════════════════════════════════════════════════
-- Permite al rol `rrhh` (Gladys) leer `empresa_sello` para imprimir la
-- Relación de Viajes por Unidad (Alcaldía) sellada y firmada por Betangar.
-- 22/12/2026 · Mantiene bloqueados operador, visualizador, chofer, vigilante, etc.
-- ═══════════════════════════════════════════════════════════════════════════

drop policy if exists sello_sel on empresa_sello;
create policy sello_sel on empresa_sello
  for select to authenticated
  using (app_rol() = any (array['superadmin','revisor','admin','rrhh']));
