-- ============================================================================
-- Betangar · Mejoras operativas solicitadas por Alejandra (31/12/2026)
--   1. RPC atómico `chofer_corregir_turno_checklist`: permite mover un
--      checklist de salida abierto en el turno equivocado al turno correcto
--      (junto con viajes_chofer y surtidas de ese tramo), sin dejar turnos
--      fantasmas abiertos ni obligar a llenar todo de nuevo.
--   2. Alerta diaria 7:50 PM VE (`19:50 VE` = `23:50 UTC`, dentro de la
--      ventana 08:00-20:00 VE) si quedan personas abiertas en Portería
--      (`porteria.ciclo_abierto = true`), con llave idempotente diaria.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.chofer_corregir_turno_checklist(
  p_checklist_id bigint,
  p_turno_destino text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row       record;
  v_dest      text;
  v_orig      text;
  v_existe    bigint;
  v_vj_mov    integer := 0;
  v_sur_mov   integer := 0;
BEGIN
  v_dest := lower(trim(coalesce(p_turno_destino, '')));
  IF v_dest NOT IN ('diurno', 'nocturno') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Turno destino inválido (use diurno o nocturno).');
  END IF;

  SELECT id, fecha, cam, conductor, turno, hora_salida, hora_entrada
    INTO v_row
    FROM public.checklist
   WHERE id = p_checklist_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'No se encontró el checklist abierto.');
  END IF;

  IF v_row.hora_entrada IS NOT NULL AND trim(v_row.hora_entrada) <> '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Este checklist ya tiene hora de llegada registrada y no puede cambiarse de turno.');
  END IF;

  v_orig := lower(trim(coalesce(v_row.turno, 'diurno')));
  IF v_orig = v_dest THEN
    RETURN jsonb_build_object('ok', true, 'sin_cambio', true, 'turno', v_dest);
  END IF;

  SELECT id INTO v_existe
    FROM public.checklist
   WHERE fecha = v_row.fecha
     AND cam = v_row.cam
     AND lower(coalesce(turno, 'diurno')) = v_dest
     AND id <> v_row.id
   LIMIT 1;

  IF v_existe IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ya existe un checklist registrado en el turno ' || v_dest || ' para esta unidad en esa fecha.');
  END IF;

  -- 1) Mover el checklist
  UPDATE public.checklist
     SET turno = v_dest
   WHERE id = v_row.id;

  -- 2) Mover viajes_chofer del mismo tramo (si alcanzó a marcar alguno)
  UPDATE public.viajes_chofer
     SET turno = v_dest
   WHERE fecha = v_row.fecha
     AND cam = v_row.cam
     AND lower(coalesce(turno, 'diurno')) = v_orig;
  GET DIAGNOSTICS v_vj_mov = ROW_COUNT;

  -- 3) Mover surtidas del mismo tramo (si alcanzó a registrar alguna)
  UPDATE public.surtidas
     SET turno = v_dest
   WHERE fecha = v_row.fecha
     AND cam = v_row.cam
     AND lower(coalesce(turno, 'diurno')) = v_orig;
  GET DIAGNOSTICS v_sur_mov = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'cam', v_row.cam,
    'fecha', v_row.fecha,
    'turno_origen', v_orig,
    'turno_destino', v_dest,
    'viajes_movidos', v_vj_mov,
    'surtidas_movidas', v_sur_mov
  );
END;
$$;

REVOKE ALL ON FUNCTION public.chofer_corregir_turno_checklist(bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.chofer_corregir_turno_checklist(bigint, text) TO anon, authenticated;

-- ── ALERTA DIARIA 7:50 PM VE DE PERSONAS ABIERTAS EN PORTERÍA ─────────────────
CREATE OR REPLACE FUNCTION public.btg_alerta_porteria_cierre_dia()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hoy_ve    date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_ya        integer;
  v_cnt       integer := 0;
  v_lista     text := '';
  v_msg       text;
  v_rec       record;
  v_dest      record;
  v_enviados  integer := 0;
  v_mins      integer;
  v_dur       text;
  v_f_txt     text;
BEGIN
  -- Candado idempotente diario: máximo 1 aviso por día VE
  SELECT count(*) INTO v_ya
    FROM public.cola_mensajes
   WHERE tipo = 'porteria_cierre_dia'
     AND (created_at AT TIME ZONE 'America/Caracas')::date = v_hoy_ve;
  IF v_ya > 0 THEN
    RETURN 'ya_enviado_hoy';
  END IF;

  FOR v_rec IN
    SELECT id, nombre, empresa_ext, fecha, hora, created_at
      FROM public.porteria
     WHERE ciclo_abierto = true
       AND lower(coalesce(categoria, tipo, '')) IN ('visita', 'contratista', 'cisterna', 'personal', 'entrada')
     ORDER BY created_at ASC
     LIMIT 30
  LOOP
    v_cnt := v_cnt + 1;
    v_mins := GREATEST(0, floor(extract(epoch from (now() - coalesce(v_rec.created_at, now()))) / 60)::integer);
    IF v_mins >= 60 THEN
      v_dur := (v_mins / 60)::text || 'h ' || (v_mins % 60)::text || 'm';
    ELSE
      v_dur := v_mins::text || 'm';
    END IF;
    v_f_txt := CASE
      WHEN v_rec.fecha IS NOT NULL AND v_rec.fecha::text <> v_hoy_ve::text
        THEN to_char(v_rec.fecha::date, 'DD/MM') || ' '
      ELSE ''
    END;
    v_lista := v_lista || E'\n• ' || coalesce(v_rec.nombre, 'Sin nombre')
      || CASE WHEN coalesce(v_rec.empresa_ext, '') <> '' THEN ' (' || v_rec.empresa_ext || ')' ELSE '' END
      || ' — entró ' || v_f_txt || coalesce(v_rec.hora, '') || ' · ' || v_dur;
  END LOOP;

  IF v_cnt = 0 THEN
    RETURN 'sin_abiertos';
  END IF;

  v_msg := '🛡️ *Portería — Cierre del día (8:00 PM)*' || E'\n'
    || 'Todavía figuran *' || v_cnt || ' persona(s) dentro de sede* sin marcar salida:'
    || v_lista || E'\n\n'
    || 'Por favor verificar en el módulo de Portería y registrar la salida correspondiente.';

  -- Enviar SOLO a roles operativos/administrativos/portería activos (nunca socios)
  FOR v_dest IN
    SELECT DISTINCT regexp_replace(coalesce(wa, ''), '[^0-9]', '', 'g') AS tel
      FROM public.btg_usuarios
     WHERE activo = true
       AND lower(coalesce(rol, '')) IN ('superadmin', 'admin', 'operativo', 'porteria')
       AND length(regexp_replace(coalesce(wa, ''), '[^0-9]', '', 'g')) >= 10
  LOOP
    INSERT INTO public.cola_mensajes (telefono, mensaje, tipo)
    VALUES (v_dest.tel, v_msg, 'porteria_cierre_dia');
    v_enviados := v_enviados + 1;
  END LOOP;

  RETURN 'encolados:' || v_enviados || ',abiertos:' || v_cnt;
END;
$$;

REVOKE ALL ON FUNCTION public.btg_alerta_porteria_cierre_dia() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.btg_alerta_porteria_cierre_dia() TO service_role;

-- Programar cron diario 7:50 PM VE (23:50 UTC) para salir antes del corte 8:00 PM VE
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'porteria-abiertos-tarde') THEN
    PERFORM cron.unschedule('porteria-abiertos-tarde');
  END IF;
  PERFORM cron.schedule(
    'porteria-abiertos-tarde',
    '50 23 * * *',
    'SELECT public.btg_alerta_porteria_cierre_dia()'
  );
END $$;

NOTIFY pgrst, 'reload schema';
