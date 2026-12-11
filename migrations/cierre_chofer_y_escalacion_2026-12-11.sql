-- ============================================================================
-- Betangar — Escalación real a Administración + Operaciones ante bloqueo chofer
-- (2026-12-11)
-- ============================================================================
-- 1. Activa el rol `admin` en configuracion.whatsapp (estaba vacante desde la
--    baja de Auredy el 06/08/2026) apuntando a Alejandra Castillo (5219512180813).
-- 2. Actualiza `public.chofer_bloqueo_registrar(p jsonb)` para que cuando un
--    chofer quede trabado (intento 2, 5, 10...), encolé el aviso a TODOS los
--    destinatarios activos: soporte-sla + admin + operativo (deduplicados).
--    Nunca vuelve a avisar a un solo número dejando ciega a Administración.
-- ============================================================================

BEGIN;

-- 1. Activar rol 'admin' en configuracion.whatsapp con Alejandra si está vacante
UPDATE public.configuracion
SET valor = (
  SELECT jsonb_agg(
    CASE
      WHEN (elem->>'rol') = 'admin' AND coalesce(elem->>'num','') = ''
      THEN jsonb_build_object(
        'key', '',
        'num', '5219512180813',
        'rol', 'admin',
        'desc', 'Administración — Alejandra Castillo',
        'activo', true
      )
      ELSE elem
    END
  )::text
  FROM jsonb_array_elements(valor::jsonb) AS elem
)
WHERE clave = 'whatsapp'
  AND valor LIKE '%"rol": "admin"%'
  AND valor LIKE '%"activo": false%';

-- 2. RPC chofer_bloqueo_registrar con escalación real multi-destinatario
CREATE OR REPLACE FUNCTION public.chofer_bloqueo_registrar(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_fecha   text := nullif(btrim(coalesce(p->>'fecha','')), '');
  v_cam     text := nullif(btrim(coalesce(p->>'cam','')), '');
  v_modo    text := lower(nullif(btrim(coalesce(p->>'modo','')), ''));
  v_intento int;
  v_dijo    text := left(nullif(btrim(coalesce(p->>'pantalla_dijo','')), ''), 300);
  v_ocurr   timestamptz;
  v_hoy     text := to_char((now() at time zone 'America/Caracas')::date, 'YYYY-MM-DD');
  v_tel     text;
  v_tels    text[] := ARRAY[]::text[];
  v_guardo  boolean := false;
  v_avisos  int := 0;
  v_msg     text;
  v_ref     text;
begin
  if v_cam is null or v_fecha is null then
    raise exception 'cam y fecha son obligatorios para registrar un bloqueo';
  end if;
  if v_fecha !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'la fecha tiene que venir como AAAA-MM-DD, llego: %', v_fecha;
  end if;
  if v_modo is not null and v_modo not in ('salida','llegada') then
    v_modo := null;
  end if;

  begin
    v_intento := nullif(btrim(coalesce(p->>'intento','')), '')::int;
  exception when others then v_intento := 0;
  end;
  if v_intento is null or v_intento < 0 then v_intento := 0; end if;

  begin
    v_ocurr := (p->>'ocurrido_at')::timestamptz;
  exception when others then v_ocurr := null;
  end;
  if v_ocurr is null or v_ocurr > now() + interval '1 day' then v_ocurr := now(); end if;

  insert into public.chofer_bloqueos
    (fecha, cam, conductor, modo, intento, pantalla_dijo, turno, ocurrido_at)
  values
    (v_fecha, v_cam, nullif(btrim(coalesce(p->>'conductor','')), ''),
     coalesce(v_modo,''), coalesce(v_intento,0), v_dijo,
     nullif(btrim(coalesce(p->>'turno','')), ''), v_ocurr)
  on conflict (cam, fecha, modo, intento) do nothing;

  v_guardo := FOUND;

  if v_guardo and v_fecha = v_hoy and coalesce(v_intento,0) >= 2
     and (v_intento = 2 or v_intento % 5 = 0) then

    -- 1) Destino de soporte-sla en latidos
    begin
      for v_tel in
        select distinct public.tel_para_escribir(destino)
          from public.latidos
         where nombre = 'soporte-sla'
           and public.tel_para_escribir(destino) is not null
      loop
        if not (v_tel = any(v_tels)) then v_tels := array_append(v_tels, v_tel); end if;
      end loop;
    exception when others then null;
    end;

    -- 2) Administración y Operaciones activos en configuracion.whatsapp
    begin
      for v_tel in
        select distinct public.tel_para_escribir(elem->>'num')
          from public.configuracion c,
               lateral jsonb_array_elements(c.valor::jsonb) as elem
         where c.clave = 'whatsapp'
           and coalesce((elem->>'activo')::boolean, false) = true
           and lower(coalesce(elem->>'rol','')) in ('admin', 'operativo')
           and public.tel_para_escribir(elem->>'num') is not null
      loop
        if not (v_tel = any(v_tels)) then v_tels := array_append(v_tels, v_tel); end if;
      end loop;
    exception when others then null;
    end;

    -- 3) Respaldo: wassenger_estado()->>'notificar_a' si no hubo destinatarios
    if array_length(v_tels, 1) is null then
      begin
        select public.tel_para_escribir(public.wassenger_estado()->>'notificar_a') into v_tel;
        if v_tel is not null then v_tels := array_append(v_tels, v_tel); end if;
      exception when others then null;
      end;
    end if;

    v_msg := '🔴 ' || replace(v_cam, 'JAC-', '') || ' · ' ||
      coalesce(nullif(btrim(coalesce(p->>'conductor','')), ''), 'sin chofer') ||
      ' NO PUEDE GUARDAR el checklist (' ||
      upper(coalesce(v_modo, 'sin modo')) || ')' || chr(10) ||
      'Lleva ' || v_intento || ' intentos y no queda registrado.' || chr(10) ||
      'La pantalla le dice: ' ||
      coalesce(v_dijo, 'NADA — se traba sin decir por qué') || chr(10) || chr(10) ||
      'Área de Servicio Técnico — Maxware';

    foreach v_tel in array v_tels loop
      v_ref := 'bloqueo:' || v_cam || ':' || v_fecha || ':' || v_intento || ':' || v_tel;
      insert into public.cola_mensajes (tipo, telefono, mensaje, estado, ref)
      select 'bloqueo', v_tel, v_msg, 'pendiente', v_ref
      where not exists (select 1 from public.cola_mensajes m where m.ref = v_ref);
      if FOUND then v_avisos := v_avisos + 1; end if;
    end loop;
  end if;

  return jsonb_build_object('guardado', v_guardo, 'aviso', (v_avisos > 0), 'destinatarios', v_avisos);
end $function$;

COMMIT;
