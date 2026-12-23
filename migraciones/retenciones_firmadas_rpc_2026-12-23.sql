-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRACIÓN 2026-12-23:
--   Actualiza `retencion_firmada_corregir` para que, si cambia el N° de factura
--   (dígitos normalizados distintos a la versión anterior), NO arrastre el
--   `cxp_factura_id` viejo de la factura equivocada (lo deja en NULL para que
--   se re-enlace con la factura correcta).
-- ═══════════════════════════════════════════════════════════════════════════════

create or replace function public.retencion_firmada_corregir(
  p_old_id text,
  p_proveedor text,
  p_rif text,
  p_factura text,
  p_control text,
  p_monto_bs numeric,
  p_imagen_path text,
  p_motivo text,
  p_creado_por text default 'oficina'
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_rol text := app_rol();
  v_old public.retenciones_firmadas%rowtype;
  v_new_ver int;
  v_new_id text;
  v_cerrada text;
  v_new_fact text;
  v_old_core text;
  v_new_core text;
  v_cxp_id text;
begin
  if v_rol is null or not (v_rol = any(array['superadmin','revisor','admin','operador','directivo'])) or app_solo_lectura() then
    raise exception 'no autorizado para corregir retenciones firmadas' using errcode = '42501';
  end if;

  if coalesce(btrim(p_motivo),'') = '' then
    raise exception 'el motivo de la corrección es obligatorio';
  end if;

  select * into v_old from public.retenciones_firmadas where id = p_old_id for update;
  if not found then
    raise exception 'retención no encontrada: %', p_old_id;
  end if;
  if v_old.estado <> 'vigente' then
    raise exception 'solo se puede corregir una versión vigente (estado actual: %)', v_old.estado;
  end if;

  -- Candado post-declaración SENIAT (solo superadmin puede reabrir)
  if v_old.periodo is not null then
    select estado into v_cerrada from public.seniat_retenciones
     where periodo = v_old.periodo and estado in ('declarada','pagada') limit 1;
    if v_cerrada is not null and v_rol <> 'superadmin' then
      raise exception 'la quincena % ya figura como % ante el SENIAT', v_old.periodo, v_cerrada;
    end if;
  end if;

  select coalesce(max(version), v_old.version) + 1 into v_new_ver
    from public.retenciones_firmadas
   where tipo = v_old.tipo and numero = v_old.numero;

  v_new_id := v_old.tipo || '-' || v_old.numero || '-v' || v_new_ver;
  v_new_fact := coalesce(nullif(btrim(p_factura),''), v_old.factura);
  v_old_core := regexp_replace(regexp_replace(coalesce(v_old.factura,''), '[^0-9]', '', 'g'), '^0+', '');
  v_new_core := regexp_replace(regexp_replace(coalesce(v_new_fact,''), '[^0-9]', '', 'g'), '^0+', '');
  -- Si cambió la factura, desvincular el cxp_factura_id viejo para no quedar atado a la factura equivocada
  v_cxp_id := case when v_old_core <> v_new_core then null else v_old.cxp_factura_id end;

  update public.retenciones_firmadas
     set estado = 'reemplazada',
         motivo_cambio = 'Reemplazada por v' || v_new_ver || ': ' || btrim(p_motivo)
   where id = v_old.id;

  insert into public.retenciones_firmadas (
    id, tipo, numero, correlativo_num, periodo, fecha_emision, proveedor, rif, factura, control,
    monto_bs, origen, version, estado, motivo_cambio, enviado_por, cxp_factura_id,
    imagen_path, archivo_nombre, huella, creado_por
  ) values (
    v_new_id, v_old.tipo, v_old.numero, v_old.correlativo_num, v_old.periodo, v_old.fecha_emision,
    coalesce(nullif(btrim(p_proveedor),''), v_old.proveedor),
    coalesce(nullif(btrim(p_rif),''), v_old.rif),
    v_new_fact,
    coalesce(nullif(btrim(p_control),''), v_old.control),
    coalesce(p_monto_bs, v_old.monto_bs, 0),
    v_old.origen, v_new_ver, 'vigente', btrim(p_motivo), v_old.enviado_por, v_cxp_id,
    coalesce(nullif(btrim(p_imagen_path),''), v_old.imagen_path),
    v_old.archivo_nombre, null, coalesce(nullif(btrim(p_creado_por),''), 'oficina')
  );

  return jsonb_build_object('ok', true, 'id', v_new_id, 'version', v_new_ver);
end $function$;

grant execute on function public.retencion_firmada_corregir(text,text,text,text,text,numeric,text,text,text) to authenticated;
