-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRACIÓN 2026-12-16:
--   1. Moneda configurable (USD / EUR BCV / VES) en nomina_conceptos_deduccion y nomina_deducciones
--   2. Vínculo determinista ref_egreso_tabla / ref_egreso_id para revertir/actualizar caja_chica o btg_fondo_divisas
--   3. RPC avanzar_nomina: registra pagado_div y pagado_bs congelado a la tasa del pago y soporta semanasAvance
--   4. Columnas ay1, ay2, ay3 en unidad_config para relacionar hasta 3 ayudantes habituales por camión
-- ═══════════════════════════════════════════════════════════════════════════════

alter table public.nomina_conceptos_deduccion
  add column if not exists moneda_default text not null default 'USD';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.nomina_conceptos_deduccion'::regclass
      and conname = 'nomina_conceptos_deduccion_moneda_check'
  ) then
    alter table public.nomina_conceptos_deduccion
      add constraint nomina_conceptos_deduccion_moneda_check
      check (moneda_default in ('USD','EUR','VES'));
  end if;
end $$;

-- Seguro / Póliza / HCM se descuenta a tasa BCV Euro por regla operativa de Betangar
update public.nomina_conceptos_deduccion
   set moneda_default = 'EUR'
 where id = 'seguro' and moneda_default = 'USD';

alter table public.nomina_deducciones
  add column if not exists moneda text not null default 'USD',
  add column if not exists monto_total_div numeric(12,2) not null default 0,
  add column if not exists cuota_div numeric(12,2) not null default 0,
  add column if not exists pagado_div numeric(12,2) not null default 0,
  add column if not exists pagado_bs numeric(14,2) not null default 0,
  add column if not exists ref_egreso_tabla text,
  add column if not exists ref_egreso_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.nomina_deducciones'::regclass
      and conname = 'nomina_deducciones_moneda_check'
  ) then
    alter table public.nomina_deducciones
      add constraint nomina_deducciones_moneda_check
      check (moneda in ('USD','EUR','VES'));
  end if;
end $$;

-- Backfill de filas existentes en USD donde *_div esté en 0
update public.nomina_deducciones
   set monto_total_div = coalesce(monto_total_usd, 0),
       cuota_div = coalesce(cuota_usd, 0),
       pagado_div = coalesce(pagado_usd, 0)
 where monto_total_div = 0 and cuota_div = 0 and (coalesce(monto_total_usd,0) > 0 or coalesce(cuota_usd,0) > 0);

-- Hasta 4 ayudantes por planilla y en la ficha de cada unidad
alter table public.planillas
  add column if not exists ay3 text,
  add column if not exists ay4 text;

alter table public.unidad_config
  add column if not exists ay1 text,
  add column if not exists ay2 text,
  add column if not exists ay3 text,
  add column if not exists ay4 text;

-- Actualizar RPC avanzar_nomina preservando firma exacta de 4 parámetros
create or replace function public.avanzar_nomina(
  p_row jsonb,
  p_prestamos jsonb,
  p_multas jsonb,
  p_deducciones jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id text := p_row->>'id';
  v_ya boolean;
  v_sem_av int;
  e jsonb;
begin
  if app_rol() is null then
    raise exception 'no autorizado (se requiere usuario de oficina)' using errcode = '42501';
  end if;
  select exists(select 1 from nomina_historial where id = v_id) into v_ya;

  insert into nomina_historial(id,semana,periodo,fecha_desde,fecha_hasta,total_usd,total_bs,op_usd,adm_usd,imau_bs,tasa,detalle,fuente)
  values(
    v_id, p_row->>'semana', p_row->>'periodo',
    nullif(p_row->>'fecha_desde','')::date, nullif(p_row->>'fecha_hasta','')::date,
    nullif(p_row->>'total_usd','')::numeric, nullif(p_row->>'total_bs','')::numeric,
    nullif(p_row->>'op_usd','')::numeric, nullif(p_row->>'adm_usd','')::numeric,
    nullif(p_row->>'imau_bs','')::numeric, nullif(p_row->>'tasa','')::numeric,
    p_row->'detalle', p_row->>'fuente'
  )
  on conflict(id) do update set
    semana=excluded.semana, periodo=excluded.periodo, fecha_desde=excluded.fecha_desde,
    fecha_hasta=excluded.fecha_hasta, total_usd=excluded.total_usd, total_bs=excluded.total_bs,
    op_usd=excluded.op_usd, adm_usd=excluded.adm_usd, imau_bs=excluded.imau_bs,
    tasa=excluded.tasa, detalle=excluded.detalle, fuente=excluded.fuente;

  if not v_ya then
    for e in select value from jsonb_array_elements(coalesce(p_prestamos,'[]'::jsonb)) loop
      update prestamos set
        semanas_pagadas = coalesce(semanas_pagadas,0)+1,
        pagado = coalesce(pagado,0) + coalesce(nullif(e->>'cuota','')::numeric,0),
        estado = case when coalesce(semanas_pagadas,0)+1 >= semanas then 'pagado' else estado end
      where id = (e->>'id') and estado='activo' and coalesce(semanas_pagadas,0) < semanas;
    end loop;

    for e in select value from jsonb_array_elements(coalesce(p_multas,'[]'::jsonb)) loop
      update multas set
        cuotas_pagas = coalesce(cuotas_pagas,0)+1,
        pagado_bs = coalesce(pagado_bs,0) + coalesce(nullif(e->>'cuotaBs','')::numeric,0),
        pagado_div = coalesce(pagado_div,0) + coalesce(nullif(e->>'cuotaDiv','')::numeric,0),
        estado = case when coalesce(cuotas_pagas,0)+1 >= cuotas then 'pagado' else estado end
      where id = (e->>'id') and estado='activo' and coalesce(cuotas_pagas,0) < cuotas;
    end loop;

    for e in select value from jsonb_array_elements(coalesce(p_deducciones,'[]'::jsonb)) loop
      v_sem_av := greatest(1, coalesce(nullif(e->>'semanasAvance','')::int, 1));
      update nomina_deducciones set
        semanas_pagadas = coalesce(semanas_pagadas,0) + v_sem_av,
        pagado_usd = coalesce(pagado_usd,0) + coalesce(nullif(e->>'cuota','')::numeric,0),
        pagado_div = coalesce(pagado_div,0) + coalesce(nullif(e->>'cuotaDiv','')::numeric, coalesce(nullif(e->>'cuota','')::numeric,0)),
        pagado_bs  = coalesce(pagado_bs,0)  + coalesce(nullif(e->>'cuotaBs','')::numeric,0),
        estado = case
          when modo = 'unico' then 'pagado'
          when modo = 'cuotas' and coalesce(semanas_pagadas,0) + v_sem_av >= coalesce(semanas,1) then 'pagado'
          else estado
        end
      where id = (e->>'id')
        and estado = 'activo'
        and (modo in ('fijo_semanal','porcentaje')
             or (modo = 'unico' and coalesce(semanas_pagadas,0) < 1)
             or (modo = 'cuotas' and coalesce(semanas_pagadas,0) < coalesce(semanas,1)));
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'ya_existia', v_ya);
end $function$;
