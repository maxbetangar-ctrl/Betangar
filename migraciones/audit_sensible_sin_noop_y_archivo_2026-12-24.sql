-- 2026-12-24: Frenar ruido no-op en audit_sensible() y archivar ruido histórico >30 días de sincronizadores.
-- Causa raíz: UPSERTs periódicos (BNC cada 30 min, anomalias_rrhh, combustible_mediciones, km_data)
-- disparaban AFTER UPDATE aunque no cambiara ninguna columna de negocio → 171.580+ filas no-op en auditoria.

CREATE OR REPLACE FUNCTION public.audit_sensible()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_usuario text;
  v_det text;
  v_old jsonb;
  v_new jsonb;
begin
  begin
    if TG_OP = 'UPDATE' then
      v_old := to_jsonb(OLD) - ARRAY['updated_at','sincronizado_at','synced_at','ultima_sync','modificado_at','ultima_actualizacion'];
      v_new := to_jsonb(NEW) - ARRAY['updated_at','sincronizado_at','synced_at','ultima_sync','modificado_at','ultima_actualizacion'];
      if v_old IS NOT DISTINCT FROM v_new then
        return null;
      end if;
    end if;

    select coalesce(usuario, email, auth_user_id::text) into v_usuario
      from btg_usuarios where auth_user_id = auth.uid() limit 1;
    if v_usuario is null then v_usuario := coalesce(auth.uid()::text,'(sin sesion)'); end if;
    v_det := left((case when TG_OP='DELETE' then to_jsonb(OLD) else to_jsonb(NEW) end)::text, 400);
    insert into auditoria(operador, accion, detalle)
      values(v_usuario, 'DB '||TG_TABLE_NAME||' '||TG_OP, v_det);
  exception when others then
    null; -- el log JAMÁS bloquea la operación real
  end;
  return null;
end $function$;

-- Tabla de archivo para ruido histórico de sincronizadores (sin pérdida de datos, cerrada a anon).
CREATE TABLE IF NOT EXISTS public.auditoria_archivo (LIKE public.auditoria INCLUDING DEFAULTS INCLUDING CONSTRAINTS);
ALTER TABLE public.auditoria_archivo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.auditoria_archivo FROM anon, authenticated;

-- Archivar únicamente ruido automático '(sin sesion)' de >30 días en las 4 tablas de sync masivo.
-- Conserva 100% de acciones humanas y 100% de los últimos 30 días en public.auditoria.
WITH movidas AS (
  DELETE FROM public.auditoria
  WHERE operador = '(sin sesion)'
    AND accion IN (
      'DB bnc_movimientos UPDATE',
      'DB anomalias_rrhh UPDATE',
      'DB combustible_mediciones UPDATE',
      'DB km_data UPDATE'
    )
    AND created_at < (NOW() - INTERVAL '30 days')
  RETURNING *
)
INSERT INTO public.auditoria_archivo
SELECT * FROM movidas
ON CONFLICT DO NOTHING;
