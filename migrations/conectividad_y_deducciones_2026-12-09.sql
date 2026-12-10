-- ═══════════════════════════════════════════════════════════════════════════════
-- BETANGAR — Conectividad integral, Calibración JAC 582 L y Deducciones de Nómina
-- Fecha: 2026-12-09
--
-- 1. Calibración exacta del tanque JAC 1131 a 582,00 L (medida confirmada por gerencia).
-- 2. Columnas de validación en salidas_tanque y costeo en trasvases_unidad.
-- 3. Catálogo y asignación de Deducciones y Débitos Configurables de Nómina
--    (nomina_conceptos_deduccion + nomina_deducciones) con RLS espejo de prestamos.
-- 4. RPC avanzar_nomina de 4 parámetros (atómico para nómina + préstamos + multas + deducciones).
-- 5. Sincronización de empleados.sueldo desde empleado_sueldos vigente.
-- 6. Vista v_cobro_facturas incluyendo cobros_factura (otros bancos como Banca Amiga).
-- 7. RPCs btg_donde_esta_utilidad (sin cifras hardcodeadas), btg_resumen_socios (con guardia
--    financiero) y deuda_abonar (descuento idempotente en btg_fondo_divisas).
-- ═══════════════════════════════════════════════════════════════════════════════

-- ── 1. CALIBRACIÓN EXACTA JAC 1131 = 582,00 L (ancho 60 × alto 52,5 × largo 199, r = 16,2034) ──
update public.combustible_tanques_config
   set capacidad_litros = 582,
       radio_cm         = 16.2034,
       tabla_cubicacion = '{"1":6.99,"2":15.17,"3":24.1,"4":33.59,"5":43.54,"6":53.87,"7":64.52,"8":75.45,"9":86.61,"10":97.98,"11":109.5,"12":121.16,"13":132.93,"14":144.78,"15":156.68,"16":168.62,"17":180.56,"18":192.5,"19":204.44,"20":216.38,"21":228.32,"22":240.26,"23":252.2,"24":264.14,"25":276.08,"26":288.02,"27":299.96,"28":311.9,"29":323.84,"30":335.78,"31":347.72,"32":359.66,"33":371.6,"34":383.54,"35":395.48,"36":407.42,"37":419.35,"38":431.27,"39":443.15,"40":454.97,"41":466.68,"42":478.28,"43":489.73,"44":500.99,"45":512.05,"46":522.84,"47":533.34,"48":543.49,"49":553.22,"50":562.44,"51":571.03,"52":578.72,"53":585.28}'::jsonb,
       tabla_desde      = now()
 where id = 'tanque-jac';

update public.unidad_config
   set capacidad_tanque_l = 582,
       capacidad_fuente   = 'Medido con cinta (60x52,5x199, r=16,2034) = 582 L exactos (calibración confirmada por gerencia 2026-12-09).'
 where cam like 'JAC-B%'
   and (modelo = 'HFC-1131KR1' or capacidad_tanque_l = 600);

-- ── 2. COMBUSTIBLE: validación en salidas_tanque y costeo en trasvases_unidad ──
alter table public.salidas_tanque
  add column if not exists validado_estado text default 'pendiente',
  add column if not exists validado_por    text,
  add column if not exists validado_at     timestamptz,
  add column if not exists validado_nota   text;

alter table public.surtidas
  add column if not exists validado_estado text default 'pendiente',
  add column if not exists validado_por    text,
  add column if not exists validado_at     timestamptz,
  add column if not exists validado_nota   text;

alter table public.devoluciones_tanque
  add column if not exists validado_estado text default 'pendiente',
  add column if not exists validado_por    text,
  add column if not exists validado_at     timestamptz,
  add column if not exists validado_nota   text;

alter table public.trasvases_unidad
  add column if not exists validado_estado text default 'pendiente',
  add column if not exists validado_por    text,
  add column if not exists validado_at     timestamptz,
  add column if not exists validado_nota   text,
  add column if not exists costo_litro_usd numeric,
  add column if not exists costo_usd       numeric;

-- ── 3. PRÉSTAMOS + DEDUCCIONES Y DÉBITOS CONFIGURABLES DE NÓMINA ──
alter table public.prestamos
  add column if not exists origen_desembolso text default 'interno',
  add column if not exists ref_pago          text;

create table if not exists public.nomina_conceptos_deduccion (
  id              text primary key,
  nombre          text not null,
  modo_default    text not null default 'cuotas'
                  check (modo_default in ('cuotas','unico','fijo_semanal','porcentaje')),
  valor_default   numeric default 0,
  semanas_default integer default 1,
  activo          boolean default true,
  created_at      timestamptz default now()
);

create table if not exists public.nomina_deducciones (
  id                text primary key,
  emp_id            text not null,
  emp_nombre        text,
  concepto_id       text references public.nomina_conceptos_deduccion(id) on delete set null,
  concepto_nombre   text not null,
  modo              text not null default 'cuotas'
                    check (modo in ('cuotas','unico','fijo_semanal','porcentaje')),
  monto_total_usd   numeric default 0,
  semanas           integer default 1,
  cuota_usd         numeric default 0,
  porcentaje        numeric default 0,
  pagado_usd        numeric default 0,
  semanas_pagadas   integer default 0,
  fecha             date default current_date,
  origen_desembolso text default 'cargo_interno',
  motivo            text,
  estado            text default 'activo'
                    check (estado in ('activo','pausado','pagado','anulado')),
  creado_por        text,
  created_at        timestamptz default now()
);

create index if not exists idx_nomina_deducciones_emp_estado
  on public.nomina_deducciones (emp_id, estado);

alter table public.nomina_conceptos_deduccion enable row level security;
alter table public.nomina_deducciones enable row level security;

drop policy if exists btg_rol_lectura on public.nomina_conceptos_deduccion;
create policy btg_rol_lectura on public.nomina_conceptos_deduccion for select to authenticated
  using (app_rol() = any (array['superadmin','revisor','auditor','admin','operador','rrhh','visualizador','directivo','demo_admin','demo_operador','demo_rrhh']));

drop policy if exists btg_rol_ins on public.nomina_conceptos_deduccion;
create policy btg_rol_ins on public.nomina_conceptos_deduccion for insert to authenticated
  with check (app_rol() = any (array['superadmin','revisor','admin','operador','rrhh','directivo','demo_admin','demo_operador','demo_rrhh']) and not app_solo_lectura());

drop policy if exists btg_rol_upd on public.nomina_conceptos_deduccion;
create policy btg_rol_upd on public.nomina_conceptos_deduccion for update to authenticated
  using (app_rol() = any (array['superadmin','revisor','admin','operador','rrhh','directivo','demo_admin','demo_operador','demo_rrhh']) and not app_solo_lectura())
  with check (app_rol() = any (array['superadmin','revisor','admin','operador','rrhh','directivo','demo_admin','demo_operador','demo_rrhh']) and not app_solo_lectura());

drop policy if exists btg_del_superadmin on public.nomina_conceptos_deduccion;
create policy btg_del_superadmin on public.nomina_conceptos_deduccion for delete to authenticated
  using (app_puede_borrar() and not app_solo_lectura());

drop policy if exists btg_rol_lectura on public.nomina_deducciones;
create policy btg_rol_lectura on public.nomina_deducciones for select to authenticated
  using (app_rol() = any (array['superadmin','revisor','auditor','admin','operador','rrhh','visualizador','directivo','demo_admin','demo_operador','demo_rrhh']));

drop policy if exists btg_rol_ins on public.nomina_deducciones;
create policy btg_rol_ins on public.nomina_deducciones for insert to authenticated
  with check (app_rol() = any (array['superadmin','revisor','admin','operador','rrhh','directivo','demo_admin','demo_operador','demo_rrhh']) and not app_solo_lectura());

drop policy if exists btg_rol_upd on public.nomina_deducciones;
create policy btg_rol_upd on public.nomina_deducciones for update to authenticated
  using (app_rol() = any (array['superadmin','revisor','admin','operador','rrhh','directivo','demo_admin','demo_operador','demo_rrhh']) and not app_solo_lectura())
  with check (app_rol() = any (array['superadmin','revisor','admin','operador','rrhh','directivo','demo_admin','demo_operador','demo_rrhh']) and not app_solo_lectura());

drop policy if exists btg_del_superadmin on public.nomina_deducciones;
create policy btg_del_superadmin on public.nomina_deducciones for delete to authenticated
  using (app_puede_borrar() and not app_solo_lectura());

insert into public.nomina_conceptos_deduccion (id, nombre, modo_default, valor_default, semanas_default, activo)
values
  ('adelanto',     'Adelanto / Vale de sueldo',               'unico',        0, 1, true),
  ('uniforme',     'Uniformes, botas y dotación',             'cuotas',       0, 4, true),
  ('herramienta',  'Daño o pérdida de herramienta / equipo',  'cuotas',       0, 4, true),
  ('seguro',       'Seguro / Póliza / HCM',                   'fijo_semanal', 0, 1, true),
  ('comedor',      'Comedor / Alimentación',                  'fijo_semanal', 0, 1, true),
  ('aporte',       'Caja de ahorro / Aporte %',               'porcentaje',   5, 1, true),
  ('inasistencia', 'Descuento por falta / inasistencia',      'unico',        0, 1, true),
  ('otro_debito',  'Otro débito configurable',                'cuotas',       0, 2, true)
on conflict (id) do nothing;

-- ── 4. SINCRONIZAR empleados.sueldo desde empleado_sueldos vigente cuando empleados.sueldo = 0 ──
update public.empleados e
   set sueldo = s.monto_usd
  from (
    select distinct on (empleado_id) empleado_id, monto_usd
      from public.empleado_sueldos
     where desde <= current_date
       and monto_usd > 0
     order by empleado_id, desde desc
  ) s
 where e.id = s.empleado_id
   and coalesce(e.sueldo, 0) = 0;

-- ── 5. RPC avanzar_nomina (atómico: historial + préstamos + multas + deducciones) ──
drop function if exists public.avanzar_nomina(jsonb, jsonb, jsonb);

create or replace function public.avanzar_nomina(
  p_row         jsonb,
  p_prestamos   jsonb,
  p_multas      jsonb,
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
      update nomina_deducciones set
        semanas_pagadas = coalesce(semanas_pagadas,0)+1,
        pagado_usd = coalesce(pagado_usd,0) + coalesce(nullif(e->>'cuota','')::numeric,0),
        estado = case
          when modo = 'unico' then 'pagado'
          when modo = 'cuotas' and coalesce(semanas_pagadas,0)+1 >= coalesce(semanas,1) then 'pagado'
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

grant execute on function public.avanzar_nomina(jsonb, jsonb, jsonb, jsonb) to authenticated;

-- ── 6. VISTA v_cobro_facturas: incluye cobros_factura (otros bancos como Banca Amiga) ──
create or replace view public.v_cobro_facturas as
select
  a.fact as factura,
  a.f as fecha,
  a.v as viajes,
  a.m as base_usd,
  round(a.m * 0.909, 2) as neto_esperado_usd,
  round(a.m * 0.10, 2) as fiel_esperado_usd,
  (
    exists (select 1 from public.bnc_movimientos m where m.factura = a.fact and m.pata = 'neto')
    or exists (select 1 from public.cobros_factura c where c.fact = a.fact and c.pata = 'neto')
  ) as neto_cobrado,
  (
    exists (select 1 from public.bnc_movimientos m where m.factura = a.fact and m.pata = 'fiel')
    or exists (select 1 from public.cobros_factura c where c.fact = a.fact and c.pata = 'fiel')
  ) as fiel_cobrado,
  coalesce((select sum(m.monto) from public.bnc_movimientos m where m.factura = a.fact), 0::numeric)
  + coalesce((
      select sum(c.monto_bs)
        from public.cobros_factura c
       where c.fact = a.fact
         and not exists (
           select 1 from public.bnc_movimientos m
            where m.factura = c.fact and m.pata = c.pata
         )
    ), 0::numeric) as cobrado_bs,
  coalesce(
    (select min(m.fecha) from public.bnc_movimientos m where m.factura = a.fact and m.pata = 'neto'),
    (select min(c.fecha)::text from public.cobros_factura c where c.fact = a.fact and c.pata = 'neto')
  ) as fecha_neto,
  coalesce(
    (select min(m.fecha) from public.bnc_movimientos m where m.factura = a.fact and m.pata = 'fiel'),
    (select min(c.fecha)::text from public.cobros_factura c where c.fact = a.fact and c.pata = 'fiel')
  ) as fecha_fiel
from public.abonos a;

-- ── 7. btg_donde_esta_utilidad: 100% vivo (sin cifras hardcodeadas) ──
create or replace function public.btg_donde_esta_utilidad(p_desde text, p_hasta text)
returns table(orden integer, concepto text, usd numeric, nota text)
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  with r as (select * from public.btg_resumen_socio(p_desde, p_hasta)),
       deu as (select coalesce(sum(monto), 0)::numeric as pagado_usd from public.deuda_abonos),
       fnd as (select coalesce(saldo_usd, 0)::numeric as saldo_usd from public.v_fondo_divisas limit 1),
       sal as (
         select coalesce(sum(saldo),0) bs from (
           select cuenta, (saldo_anterior + case when tipo='credito' then monto else -monto end) saldo,
                  row_number() over (partition by cuenta order by fecha desc, control_number::bigint desc) rn
             from public.bnc_movimientos
            where saldo_anterior is not null and control_number ~ '^[0-9]+$'
         ) x where rn = 1
       ),
       th as (select public.btg_tasa_de(current_date) t)
  select 1 as orden,
         'Pagado a la deuda de los 12 camiones (Auto Unión)'::text as concepto,
         round((select pagado_usd from deu), 2) as usd,
         'Cuotas de capital e intereses amortizadas a la financiadora Auto Unión DC (vivo desde deuda_abonos).'::text as nota
  union all
  select 2,
         'Dólares en fondo de divisas',
         round((select saldo_usd from fnd), 2),
         'Saldo vivo del fondo de divisas (v_fondo_divisas: compras menos aplicaciones a deuda y ventas).'
  union all
  select 3,
         'Sigue en bolívares, en las cuentas operativas',
         round(((select bs from sal) / nullif((select t from th),0))::numeric, 2),
         'Bs ' || to_char(round((select bs from sal)), 'FM999,999,999') || ' a la tasa de hoy. Saldo líquido disponible.'
  union all
  select 4,
         'Diferencia por tasas y desfase cambiario',
         round((
           (select utilidad_usd from r)
           - (select pagado_usd from deu)
           - (select saldo_usd from fnd)
           - ((select bs from sal) / nullif((select t from th),0))
         )::numeric, 2),
         'Diferencial entre la fecha de cobro de facturas y la fecha de ejecución de pagos bancarios.'
  order by 1;
$function$;

-- ── 8. btg_resumen_socios: restaurar guardia financiero (permitiendo service_role para el cron) ──
create or replace function public.btg_resumen_socios(p_desde date, p_hasta date)
returns jsonb
language sql
stable
as $function$
with guard as (
  select case
    when coalesce(auth.role(), '') = 'service_role' then true
    else public.btg_ve_financiero_o_falla()
  end as ok
),
par_divisas as (
  select c.id credito_id, d.id debito_id, c.monto usd, c.fecha::date f,
         c.tasa_real tasa
    from bnc_movimientos c
    join lateral (
      select dd.id, dd.monto
        from bnc_movimientos dd
       where dd.tipo = 'debito'
         and dd.fecha::date = c.fecha::date
         and abs(dd.monto - c.monto * c.tasa_real) <= 2
       order by abs(dd.monto - c.monto * c.tasa_real)
       limit 1) d on true
   where c.tipo = 'credito'
     and c.categoria = 'divisas_recibidas'
     and c.tasa_real is not null
),
abono_sin_pata as (
  select c.id, c.fecha::date f, c.monto usd,
         trim(regexp_replace(coalesce(c.descripcion,'') || ' ' || coalesce(c.concepto_banco,''),
                             '[[:cntrl:]]+', ' ', 'g')) txt
    from bnc_movimientos c
   where c.tipo = 'credito'
     and c.categoria = 'divisas_recibidas'
     and c.fecha::date between p_desde and p_hasta
     and not exists (select 1 from par_divisas p where p.credito_id = c.id)
),
compradas as (
  select coalesce(sum(p.usd), 0) usd, count(*) n,
         coalesce(sum(d.monto), 0) bs
    from par_divisas p
    left join bnc_movimientos d on d.id = p.debito_id
   where p.f between p_desde and p_hasta
),
ves_post as (
  select coalesce(sum(case when m.tipo = 'credito' then m.monto else -m.monto end), 0) as neto_bs
    from bnc_movimientos m
   where m.fecha::date > p_hasta
     and upper(coalesce(m.moneda, 'VES')) = 'VES'
     and not btg_es_espejo(m.id)
),
mov as (
  select m.id, m.fecha::date f, m.tipo, m.monto, m.categoria, m.es_gasto, m.factura, m.pata,
         m.referencia,
         btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria) usd,
         btg_tasa_mov(m.fecha::date, m.tasa_real, m.categoria) tasa,
         trim(regexp_replace(coalesce(m.descripcion,'') || ' ' || coalesce(m.concepto_banco,''),
                             '[[:cntrl:]]+', ' ', 'g')) txt
    from bnc_movimientos m
   where m.fecha::date between p_desde and p_hasta
     and not btg_es_espejo(m.id)
     and m.categoria is distinct from 'traspaso_interno'
     and m.id not in (select credito_id from par_divisas
                      union all select debito_id from par_divisas)
     and m.id not in (select id from abono_sin_pata)),
alc as (select * from mov where tipo='credito' and categoria='cobro_alcaldia'),
otros_in as (select * from mov where tipo='credito' and categoria <> 'cobro_alcaldia'),
gasto as (select * from mov where tipo='debito' and es_gasto),
nogasto as (select * from mov where tipo='debito' and not es_gasto),
camiones as (
  select n.f, n.monto bs, n.tasa, a.monto usd_abono
    from nogasto n join deuda_abonos a on a.mov_id = n.id),
divisas_sueltas as (
  select n.* from nogasto n
   where n.categoria='compra_divisas'
     and not exists (select 1 from deuda_abonos a where a.mov_id = n.id)),
pagables as (select * from gasto where categoria not in ('nomina','comision_banco','impuestos')),
prov as (
  select coalesce(btg_proveedor_de(txt), '(sin identificar)') nombre,
         btg_proveedor_de(txt) is not null ident,
         count(*) n, sum(monto) bs, sum(usd) usd,
         max(left(txt, 60)) muestra
    from pagables group by 1,2),
fiel_falta as (
  select m.factura, min(m.fecha::date) desde_f, sum(m.monto) neto_bs,
         (p_hasta - min(m.fecha::date)) dias,
         sum(m.monto) / 0.909 * 0.10 fiel_estimada_bs,
         (p_hasta - min(m.fecha::date)) <= 8 en_plazo
    from bnc_movimientos m
   where m.categoria='cobro_alcaldia' and m.pata='neto' and not btg_es_espejo(m.id)
     and m.fecha::date <= p_hasta and m.fecha::date >= p_hasta - 120
     and not exists (select 1 from bnc_movimientos g
                      where g.factura = m.factura and g.pata='fiel' and not btg_es_espejo(g.id))
     and not exists (select 1 from cobros_factura c
                      where c.fact = m.factura and c.pata = 'fiel')
   group by m.factura),
sin_tasa as (select count(*) n from mov where usd is null),
sin_clas as (select count(*) n, sum(monto) bs, sum(usd) usd from gasto where categoria='sin_clasificar')

select jsonb_build_object(
 'periodo', jsonb_build_object('desde', p_desde, 'hasta', p_hasta, 'dias', (p_hasta - p_desde) + 1),
 'ves_posterior_neto_bs', round((select neto_bs from ves_post), 2),
 'entro', jsonb_build_object(
    'alcaldia', coalesce((select jsonb_agg(jsonb_build_object(
          'fecha', a.f, 'factura', coalesce(a.factura,'(sin número)'), 'pata', coalesce(a.pata,'?'),
          'detalle', (select jsonb_build_object('pata', min(c.pata), 'n', count(*),
                             'desde', min(c.fact), 'hasta', max(c.fact))
                        from cobros_factura c
                       where a.factura is null
                         and nullif(btrim(coalesce(a.referencia,'')),'') is not null
                         and c.referencia = a.referencia
                      having count(*) > 0),
          'bs', round(a.monto,2), 'usd', round(a.usd,2)) order by a.f) from alc a), '[]'::jsonb),
    'alcaldia_bs',  coalesce((select round(sum(monto),2) from alc), 0),
    'alcaldia_usd', coalesce((select round(sum(usd),2)   from alc), 0),
    'otros', coalesce((select jsonb_agg(jsonb_build_object(
          'fecha', f, 'categoria', categoria, 'bs', round(monto,2), 'usd', round(usd,2),
          'texto', left(txt,60)) order by f) from otros_in), '[]'::jsonb),
    'otros_bs',  coalesce((select round(sum(monto),2) from otros_in), 0),
    'otros_usd', coalesce((select round(sum(usd),2)   from otros_in), 0),
    'total_usd', coalesce((select round(sum(usd),2) from mov where tipo='credito'), 0)),
 'salio_gasto', jsonb_build_object(
    'por_categoria', coalesce((select jsonb_agg(x order by (x->>'usd')::numeric desc) from (
        select jsonb_build_object('categoria', categoria, 'n', count(*),
               'bs', round(sum(monto),2), 'usd', round(sum(usd),2)) x
          from gasto group by categoria) s), '[]'::jsonb),
    'total_bs',  coalesce((select round(sum(monto),2) from gasto), 0),
    'total_usd', coalesce((select round(sum(usd),2)   from gasto), 0)),
 'salio_no_gasto', jsonb_build_object(
    'camiones', coalesce((select jsonb_agg(jsonb_build_object(
          'fecha', f, 'bs', round(bs,2), 'tasa', round(tasa,4), 'usd', round(usd_abono,2)) order by f)
        from camiones), '[]'::jsonb),
    'camiones_usd', coalesce((select round(sum(usd_abono),2) from camiones), 0),
    'camiones_bs',  coalesce((select round(sum(bs),2) from camiones), 0),
    'divisas_sin_destino', coalesce((select jsonb_agg(jsonb_build_object(
          'fecha', f, 'bs', round(monto,2), 'usd', round(usd,2), 'texto', left(txt,60)) order by f)
        from divisas_sueltas), '[]'::jsonb),
    'total_bs',  coalesce((select round(sum(monto),2) from nogasto), 0),
    'total_usd', coalesce((select round(sum(usd),2)   from nogasto), 0)),
 'proveedores', coalesce((select jsonb_agg(jsonb_build_object(
      'nombre', nombre, 'identificado', ident, 'n', n,
      'bs', round(bs,2), 'usd', round(usd,2), 'muestra', muestra) order by usd desc nulls last)
    from prov), '[]'::jsonb),
 'avisos', jsonb_build_object(
    'fiel_sin_entrar', coalesce((select jsonb_agg(jsonb_build_object(
          'factura', factura, 'desde', desde_f, 'dias', dias, 'en_plazo', en_plazo,
          'neto_bs', round(neto_bs,2), 'fiel_estimada_bs', round(fiel_estimada_bs,2))
          order by desde_f) from fiel_falta), '[]'::jsonb),
    'fiel_atrasadas', (select count(*) from fiel_falta where not en_plazo),
    'fiel_atrasada_bs', coalesce((select round(sum(fiel_estimada_bs),2) from fiel_falta
                                   where not en_plazo), 0),
    'sin_clasificar', (select jsonb_build_object('n', coalesce(n,0),
          'bs', round(coalesce(bs,0),2), 'usd', round(coalesce(usd,0),2)) from sin_clas),
    'movimientos_sin_tasa', (select n from sin_tasa),
    'divisas_sin_pata', coalesce((select jsonb_agg(jsonb_build_object(
          'fecha', f, 'usd', round(usd,2), 'texto', left(txt, 70)) order by f)
       from abono_sin_pata), '[]'::jsonb)),
 'divisas_compradas', (select jsonb_build_object('usd', round(usd,2), 'operaciones', n,
                                                'bs', round(bs,2))
                         from compradas),
 'saldo_usd', round(coalesce((select sum(usd) from mov where tipo='credito'),0)
                  - coalesce((select sum(usd) from mov where tipo='debito'),0), 2))
from guard where guard.ok;
$function$;

-- ── 9. deuda_abonar: reflejar salida idempotente en btg_fondo_divisas cuando viene del fondo/divisas ──
create or replace function public.deuda_abonar(
  p_deuda  bigint,
  p_fecha  date,
  p_monto  numeric,
  p_origen text default 'sin_declarar'::text,
  p_mov_id text default null::text,
  p_nota   text default null::text,
  p_forzar boolean default false
)
returns bigint
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_id      bigint;
  v_acre    text;
  v_saldo   numeric;
  v_libre   numeric;
  v_usd     numeric;
  v_quien   text;
  v_hoy     date := (now() at time zone 'America/Caracas')::date;
  v_oper    text;
  v_mov     text := nullif(btrim(coalesce(p_mov_id,'')), '');
begin
  if not public.deuda_puede_cargar() then
    raise exception 'Su usuario no puede registrar abonos en la deuda. Lo habilita quien administre los accesos.'
      using errcode = '42501';
  end if;

  select f.acreedor into v_acre from public.deuda_financiamientos f where f.id = p_deuda;
  if v_acre is null then
    raise exception 'No existe el financiamiento %.', p_deuda using errcode = '23503';
  end if;

  if p_fecha is null then
    raise exception 'Falta la fecha del abono.' using errcode = '23514';
  end if;
  if p_fecha > v_hoy then
    raise exception 'La fecha del abono (%) todavía no llegó. Hoy en Venezuela es %.',
      to_char(p_fecha,'DD/MM/YYYY'), to_char(v_hoy,'DD/MM/YYYY') using errcode = '23514';
  end if;

  if p_monto is null or p_monto <= 0 then
    raise exception 'El monto del abono tiene que ser mayor que cero.' using errcode = '23514';
  end if;

  if p_origen is null or not exists (select 1 from public.deuda_origenes() o where o.valor = p_origen) then
    raise exception 'Origen no válido: «%».', coalesce(p_origen,'(vacío)') using errcode = '23514';
  end if;

  if p_origen = 'compra_divisas' then
    if v_mov is null then
      raise exception 'Falta decir de cuál compra de dólares salió este abono.' using errcode = '23514';
    end if;
    select c.usd, c.usd_libre, c.quien into v_usd, v_libre, v_quien
      from public.deuda_compras_disponibles() c where c.mov_id = v_mov;
    if v_quien is null then
      raise exception 'Ese movimiento no existe o no está marcado como compra de dólares.' using errcode = '23503';
    end if;
    if v_usd is null then
      raise exception 'A esa compra (% del banco) le falta la tasa: sin eso no se sabe cuántos dólares son.', v_quien
        using errcode = '23514';
    end if;
    if p_monto > v_libre + 0.01 then
      raise exception 'Está aplicando US$ % a la compra a % (US$ % en total), y de esa compra solo quedan US$ % sin aplicar.',
        public.deuda_usd(p_monto), v_quien,
        public.deuda_usd(v_usd), public.deuda_usd(greatest(v_libre,0))
        using errcode = '23514';
    end if;
  elsif v_mov is not null then
    raise exception 'Solo un abono con origen «compra de dólares» puede apuntar a un movimiento del banco. Este dice «%».', p_origen
      using errcode = '23514';
  end if;

  select e.saldo_pendiente into v_saldo from public.deuda_estado(p_deuda) e;
  if v_saldo is not null and p_monto > v_saldo + 0.01 then
    raise exception 'El abono (US$ %) es mayor que lo que queda por pagar de la deuda con % (US$ %).',
      public.deuda_usd(p_monto), v_acre, public.deuda_usd(v_saldo)
      using errcode = '23514';
  end if;

  if not p_forzar and exists (
       select 1 from public.deuda_abonos a
       where a.deuda_id = p_deuda and a.fecha = p_fecha and a.monto = p_monto) then
    raise exception 'Ya hay un abono de US$ % con fecha % en esta deuda. Si de verdad son dos pagos distintos, confirme para cargarlo igual.',
      public.deuda_usd(p_monto), to_char(p_fecha,'DD/MM/YYYY') using errcode = '23505';
  end if;

  insert into public.deuda_abonos (deuda_id, fecha, monto, origen, mov_id, nota)
  values (p_deuda, p_fecha, p_monto, p_origen, v_mov, nullif(btrim(coalesce(p_nota,'')),''))
  returning id into v_id;

  select u.usuario into v_oper from public.btg_usuarios u where u.auth_user_id = auth.uid() limit 1;

  -- Si el abono salió de divisas/fondo, registrar salida idempotente en btg_fondo_divisas.
  if p_origen in ('compra_divisas','fondo_divisas') then
    if not exists (
      select 1 from public.btg_fondo_divisas
       where tipo = 'aplicacion_deuda'
         and fecha = p_fecha
         and abs(abs(usd) - p_monto) <= 0.01
    ) then
      insert into public.btg_fondo_divisas (fecha, tipo, usd, concepto, registrado_por)
      values (
        p_fecha,
        'aplicacion_deuda',
        -abs(p_monto),
        'Abono deuda ' || v_acre || coalesce(' — ' || nullif(btrim(coalesce(p_nota,'')),''), ''),
        coalesce(v_oper, coalesce(public.app_rol(),'sistema'))
      );
    end if;
  end if;

  insert into public.auditoria (operador, accion, detalle)
  values (coalesce(v_oper, coalesce(public.app_rol(),'?')),
          'DEUDA: abono registrado',
          format('US$ %s el %s a %s · origen %s%s%s',
                 public.deuda_usd(p_monto), to_char(p_fecha,'DD/MM/YYYY'), v_acre, p_origen,
                 case when v_mov is not null then ' · mov '||v_mov else '' end,
                 case when p_forzar then ' · CONFIRMADO pese a duplicado' else '' end));

  return v_id;
end;
$function$;
