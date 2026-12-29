-- ════════════════════════════════════════════════════════════════════════════════════════════
-- RESUMEN DE SOCIOS ESTÁNDAR CFO / AUDITORÍA — CORTE FIJO LUNES A DOMINGO + ADUANA PRE-CIERRE
-- Fecha: 2026-12-29 · Autorizado por Máximo Betancourt
-- Versión blindada (6 cierres de auditoría externa):
--   1. Período fijo e invariable Lunes a Domingo (7 días exactos, alineado con Planillas y Nómina).
--   2. Aduana de Pre-Cierre los lunes (motivo = 'precierre_lunes') auditando VES + Divisas USD +
--      Proveedores + Facturas Alcaldía + Integridad de sincronización BNC.
--   3. Conciliación bancaria exacta por cuenta con verificación matemática real (`descuadre_bs`):
--      · Cuenta Operativa BNC (01910031682131012653): Inicio + Entradas - Salidas + Efecto Cambiario = Final.
--      · Cuenta Divisas BNC (01910040522340021897): Inicio + Abonos - Retiros = Final real en banco.
--      · Cuenta Fiscal Retenciones/SENIAT (01910040502140088290): Inicio + Traspasos - Pagos SENIAT = Final.
--      · Libro extracontable Fondo Divisas (`btg_fondo_divisas`) estrictamente cortado a `<= p_hasta`.
--   4. Cero fugas de «viaje en el tiempo» al consultar semanas pasadas: `hechos_posteriores` acotado a
--      `(p_hasta + 1 .. least(hoy_ve, p_hasta + 7))`, `btg_fondo_divisas <= p_hasta`, `fiel_falta <= p_hasta`,
--      `facturas_neto_pendiente <= p_hasta`, y `cxp_pend` por saldo insoluto real a `<= p_hasta`.
--   5. Posición patrimonial completa al domingo: viajes producidos, facturas Alcaldía 90% pendientes,
--      Fiel 10% por cobrar, deuda 12 camiones JAC (Auto Unión: abonado semana, acumulado y saldo restante),
--      CxP abiertas y retenciones SENIAT pendientes.
--   6. Amarre exacto `salio_no_gasto.total_bs = cta_op.out_nogasto_bs` incluso en semanas con Intervención BCV.
-- ════════════════════════════════════════════════════════════════════════════════════════════

begin;

-- 1. Ventana Lunes–Domingo cerrada y regla de salida (Lunes = pre-cierre, Martes+ = envío socios)
create or replace function public.btg_ciclo_alcaldia_listo(p_hoy date default null)
returns table(listo boolean, desde date, hasta date, dias integer, cobros integer, motivo text)
language sql stable security definer set search_path = public as $fn$
  with ctx as (
    select coalesce(p_hoy, (now() at time zone 'America/Caracas')::date) as hoy
  ),
  sem as (
    select (ctx.hoy - extract(isodow from ctx.hoy)::int)::date as d_fin,
           ((ctx.hoy - extract(isodow from ctx.hoy)::int) - 6)::date as d_ini,
           extract(isodow from ctx.hoy)::int as dow,
           ctx.hoy
      from ctx
  ),
  ya as (
    select exists (
      select 1 from public.btg_resumen_socios_corridas c, sem
       where c.hasta >= sem.d_fin
    ) as enviada
  )
  select
    (not ya.enviada and sem.dow >= 2) as listo,
    sem.d_ini as desde,
    sem.d_fin as hasta,
    7 as dias,
    (select count(*)::int from public.bnc_movimientos m
      where m.categoria = 'cobro_alcaldia' and m.tipo = 'credito'
        and not public.btg_es_espejo(m.id)
        and m.fecha::date between sem.d_ini and sem.d_fin) as cobros,
    case
      when ya.enviada then 'semana_ya_enviada'
      when sem.dow = 1 then 'precierre_lunes'
      else 'semana_cerrada'
    end as motivo
  from sem, ya;
$fn$;

-- 2. Ventana por defecto para la pantalla de Finanzas -> Resumen Socios en la app
create or replace function public.btg_ciclo_alcaldia(p_hasta date default null)
returns table(desde date, hasta date, dias integer, cobros integer, arranque text)
language sql stable security definer set search_path = public as $fn$
  with pend as (
    select * from public.btg_ciclo_alcaldia_listo(p_hasta)
  )
  select
    pend.desde,
    pend.hasta,
    pend.dias,
    pend.cobros,
    pend.motivo as arranque
  from pend;
$fn$;

-- 3. Descripción viva de cuándo sale el informe
create or replace function public.btg_resumen_socios_cuando()
returns text
language plpgsql stable security definer set search_path = public as $fn$
declare v_sched text; v_activo boolean;
begin
  select schedule, active into v_sched, v_activo from cron.job where jobname = 'resumen-socios-semanal';
  if v_sched is null then return 'no está programado'; end if;
  if not v_activo then return 'está programado pero APAGADO'; end if;
  return 'martes a las 09:00 — semana fija lunes a domingo (con pre-cierre de conciliación los lunes a las 09:00)';
end;
$fn$;

-- 4. Motor financiero único del Resumen de Socios (CFO / Auditoría Externa)
create or replace function public.btg_resumen_socios(p_desde date, p_hasta date)
returns jsonb
language sql stable security definer set search_path = public as $fn$
with guard as (
  select case
    when coalesce(auth.role(), '') = 'service_role' then true
    else public.btg_ve_financiero_o_falla()
  end as ok
),
ctx as (
  select (now() at time zone 'America/Caracas')::date as hoy_ve
),
tasas_ext as (
  select public.btg_tasa_de(p_desde) as t_ini,
         public.btg_tasa_de(p_hasta) as t_fin
),
par_divisas as (
  select c.id credito_id, d.id debito_id, c.monto usd, c.fecha::date f,
         c.tasa_real tasa
    from public.bnc_movimientos c
    join lateral (
      select dd.id, dd.monto
        from public.bnc_movimientos dd
       where dd.tipo = 'debito'
         and dd.cuenta = '01910031682131012653'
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
    from public.bnc_movimientos c
   where c.tipo = 'credito'
     and c.categoria = 'divisas_recibidas'
     and c.fecha::date between p_desde and p_hasta
     and not exists (select 1 from par_divisas p where p.credito_id = c.id)
),
compradas as (
  select coalesce(sum(p.usd), 0) usd, count(*) n,
         coalesce(sum(d.monto), 0) bs
    from par_divisas p
    left join public.bnc_movimientos d on d.id = p.debito_id
   where p.f between p_desde and p_hasta
),
ves_post as (
  select coalesce(sum(case when m.tipo = 'credito' then m.monto else -m.monto end), 0) as neto_bs
    from public.bnc_movimientos m
   where m.fecha::date > p_hasta
     and upper(coalesce(m.moneda, 'VES')) = 'VES'
     and not public.btg_es_espejo(m.id)
),
-- ── LIBRO BANCARIO EXACTO POR CUENTA (Operativa ...2653, Fiscal SENIAT ...8290 y Divisas ...1897) ──
libro_bnc as (
  select m.id, m.cuenta, m.fecha::date as f, m.control_number::bigint as cn, m.tipo, m.monto,
         m.categoria, m.es_gasto, m.saldo_anterior,
         (m.saldo_anterior + case when m.tipo='credito' then m.monto else -m.monto end) as saldo_despues
    from public.bnc_movimientos m
   where m.cuenta in ('01910031682131012653', '01910040502140088290', '01910040522340021897')
     and not public.btg_es_espejo(m.id)
     and coalesce(m.categoria,'') <> 'duplicado'
     and m.saldo_anterior is not null
     and m.control_number ~ '^[0-9]+$'
),
cta_op as (
  select
    coalesce(
      (select l.saldo_anterior from libro_bnc l where l.cuenta='01910031682131012653' and l.f between p_desde and p_hasta order by l.f asc, l.cn asc limit 1),
      (select l.saldo_despues  from libro_bnc l where l.cuenta='01910031682131012653' and l.f < p_desde order by l.f desc, l.cn desc limit 1),
      0
    ) as ini_bs,
    coalesce(
      (select l.saldo_despues  from libro_bnc l where l.cuenta='01910031682131012653' and l.f <= p_hasta order by l.f desc, l.cn desc limit 1),
      0
    ) as fin_bs,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910031682131012653' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='credito' and m.categoria='cobro_alcaldia'), 0) as in_alc_bs,
    coalesce((select sum(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria)) from public.bnc_movimientos m where m.cuenta='01910031682131012653' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='credito' and m.categoria='cobro_alcaldia'), 0) as in_alc_usd,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910031682131012653' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='credito' and coalesce(m.categoria,'') not in ('cobro_alcaldia','traspaso_interno')), 0) as in_otros_bs,
    coalesce((select sum(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria)) from public.bnc_movimientos m where m.cuenta='01910031682131012653' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='credito' and coalesce(m.categoria,'') not in ('cobro_alcaldia','traspaso_interno')), 0) as in_otros_usd,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910031682131012653' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and coalesce(m.es_gasto, true) and coalesce(m.categoria,'') <> 'traspaso_interno'), 0) as out_gasto_bs,
    coalesce((select sum(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria)) from public.bnc_movimientos m where m.cuenta='01910031682131012653' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and coalesce(m.es_gasto, true) and coalesce(m.categoria,'') <> 'traspaso_interno'), 0) as out_gasto_usd,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910031682131012653' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and not coalesce(m.es_gasto, true) and coalesce(m.categoria,'') <> 'traspaso_interno'), 0) as out_nogasto_bs,
    coalesce((select sum(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria)) from public.bnc_movimientos m where m.cuenta='01910031682131012653' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and not coalesce(m.es_gasto, true) and coalesce(m.categoria,'') <> 'traspaso_interno'), 0) as out_nogasto_usd,
    coalesce((select sum(case when m.tipo='debito' then m.monto else -m.monto end) from public.bnc_movimientos m where m.cuenta='01910031682131012653' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.categoria='traspaso_interno'), 0) as traspaso_a_fiscal_neto_bs,
    coalesce((select sum(case when m.tipo='debito' then public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria) else -public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria) end) from public.bnc_movimientos m where m.cuenta='01910031682131012653' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.categoria='traspaso_interno'), 0) as traspaso_a_fiscal_neto_usd
),
cta_op_calc as (
  select op.*,
         round((op.ini_bs + op.in_alc_bs + op.in_otros_bs - op.out_gasto_bs - op.out_nogasto_bs - op.traspaso_a_fiscal_neto_bs) - op.fin_bs, 2) as descuadre_bs
    from cta_op op
),
cta_fisc as (
  select
    coalesce(
      (select l.saldo_anterior from libro_bnc l where l.cuenta='01910040502140088290' and l.f between p_desde and p_hasta order by l.f asc, l.cn asc limit 1),
      (select l.saldo_despues  from libro_bnc l where l.cuenta='01910040502140088290' and l.f < p_desde order by l.f desc, l.cn desc limit 1),
      0
    ) as ini_bs,
    coalesce(
      (select l.saldo_despues  from libro_bnc l where l.cuenta='01910040502140088290' and l.f <= p_hasta order by l.f desc, l.cn desc limit 1),
      0
    ) as fin_bs,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='credito' and m.categoria='traspaso_interno'), 0) as in_traspasos_bs,
    coalesce((select sum(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria)) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='credito' and m.categoria='traspaso_interno'), 0) as in_traspasos_usd,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='credito' and coalesce(m.categoria,'') <> 'traspaso_interno'), 0) as in_otros_bs,
    coalesce((select sum(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria)) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='credito' and coalesce(m.categoria,'') <> 'traspaso_interno'), 0) as in_otros_usd,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and m.categoria='impuestos'), 0) as out_impuestos_bs,
    coalesce((select sum(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria)) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and m.categoria='impuestos'), 0) as out_impuestos_usd,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and m.categoria='compra_divisas'), 0) as out_divisas_bs,
    coalesce((select sum(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria)) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and m.categoria='compra_divisas'), 0) as out_divisas_usd,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and m.categoria='traspaso_interno'), 0) as out_traspasos_bs,
    coalesce((select sum(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria)) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and m.categoria='traspaso_interno'), 0) as out_traspasos_usd,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and coalesce(m.categoria,'') not in ('impuestos','compra_divisas','traspaso_interno')), 0) as out_otros_bs,
    coalesce((select sum(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria)) from public.bnc_movimientos m where m.cuenta='01910040502140088290' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and coalesce(m.categoria,'') <> 'duplicado' and m.tipo='debito' and coalesce(m.categoria,'') not in ('impuestos','compra_divisas','traspaso_interno')), 0) as out_otros_usd
),
cta_fisc_calc as (
  select fi.*,
         (fi.in_traspasos_bs - fi.out_traspasos_bs) as traspasos_neto_bs,
         (fi.out_impuestos_bs + fi.out_otros_bs + fi.out_divisas_bs) as pagos_seniat_bs,
         round((fi.ini_bs + fi.in_traspasos_bs + fi.in_otros_bs - fi.out_impuestos_bs - fi.out_divisas_bs - fi.out_traspasos_bs - fi.out_otros_bs) - fi.fin_bs, 2) as descuadre_bs
    from cta_fisc fi
),
mov_cta2 as (
  select m.fecha::date as f, m.tipo, coalesce(m.categoria, 'otro') as categoria,
         round(m.monto, 2) as bs,
         round(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria), 2) as usd,
         case
           when m.tipo = 'credito' and m.categoria = 'traspaso_interno' then 'Traspaso recibido desde Cuenta 1 (apartado retenciones)'
           when m.tipo = 'debito' and m.categoria = 'traspaso_interno' then 'Traspaso enviado hacia Cuenta 1'
           when m.tipo = 'debito' and m.categoria = 'impuestos' then 'Pago de impuestos / SENIAT'
           when m.tipo = 'debito' and m.categoria = 'comision_banco' then 'Comisión bancaria BNC'
           else left(trim(regexp_replace(coalesce(m.descripcion,'') || ' ' || coalesce(m.concepto_banco,''), '[[:cntrl:]]+', ' ', 'g')), 62)
         end as concepto
    from public.bnc_movimientos m
   where m.cuenta = '01910040502140088290'
     and m.fecha::date between p_desde and p_hasta
     and not public.btg_es_espejo(m.id)
     and coalesce(m.categoria,'') <> 'duplicado'
   order by m.fecha::date asc, (case when m.control_number ~ '^[0-9]+$' then m.control_number::bigint else 0 end) asc, m.id asc
),
cta_usd as (
  select
    coalesce(
      (select l.saldo_anterior from libro_bnc l where l.cuenta='01910040522340021897' and l.f between p_desde and p_hasta order by l.f asc, l.cn asc limit 1),
      (select l.saldo_despues  from libro_bnc l where l.cuenta='01910040522340021897' and l.f < p_desde order by l.f desc, l.cn desc limit 1),
      0
    ) as ini_usd,
    coalesce(
      (select l.saldo_despues  from libro_bnc l where l.cuenta='01910040522340021897' and l.f <= p_hasta order by l.f desc, l.cn desc limit 1),
      0
    ) as fin_usd,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910040522340021897' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and m.tipo='credito'), 0) as entradas_usd,
    coalesce((select sum(monto) from public.bnc_movimientos m where m.cuenta='01910040522340021897' and m.fecha::date between p_desde and p_hasta and not public.btg_es_espejo(m.id) and m.tipo='debito'), 0) as salidas_usd
),
mov as (
  -- ⛔ SOLO CUENTA OPERATIVA EN BOLÍVARES (01910031682131012653).
  -- Incluye TODOS los débitos operativos y no-gasto (incluidas intervenciones BCV) para que
  -- `salio_gasto.total_bs = cta_op.out_gasto_bs` y `salio_no_gasto.total_bs = cta_op.out_nogasto_bs` siempre.
  select m.id, m.fecha::date f, m.tipo, m.monto, m.categoria, coalesce(m.es_gasto, true) as es_gasto,
         m.factura, m.pata, m.referencia,
         public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria) usd,
         public.btg_tasa_mov(m.fecha::date, m.tasa_real, m.categoria) tasa,
         trim(regexp_replace(coalesce(m.descripcion,'') || ' ' || coalesce(m.concepto_banco,''),
                             '[[:cntrl:]]+', ' ', 'g')) txt,
         exists (select 1 from par_divisas pd where pd.debito_id = m.id) as es_intervencion_bcv
    from public.bnc_movimientos m
   where m.cuenta = '01910031682131012653'
     and m.fecha::date between p_desde and p_hasta
     and not public.btg_es_espejo(m.id)
     and coalesce(m.categoria,'') not in ('traspaso_interno','duplicado')
),
mov_cta_usd as (
  select m.id, m.fecha::date as f, m.tipo, round(m.monto, 2) as usd, coalesce(m.categoria, 'divisas') as categoria,
         case
           when (coalesce(m.descripcion,'') || ' ' || coalesce(m.concepto_banco,'')) ~* 'reti.*intervenci[oó]n.*bcv'
             then 'Retiro efectivo Intervención BCV'
           when (coalesce(m.descripcion,'') || ' ' || coalesce(m.concepto_banco,'')) ~* 'abono.*intervenci[oó]n'
             then 'Abono Intervención Cambiaria BCV'
           else coalesce(public.btg_proveedor_de(coalesce(m.descripcion,'') || ' ' || coalesce(m.concepto_banco,'')),
                         left(trim(regexp_replace(coalesce(m.descripcion,'') || ' ' || coalesce(m.concepto_banco,''), '[[:cntrl:]]+', ' ', 'g')), 58))
         end as destino
    from public.bnc_movimientos m
   where m.cuenta = '01910040522340021897'
     and m.fecha::date between p_desde and p_hasta
     and not public.btg_es_espejo(m.id)
   order by m.fecha::date asc, m.id asc
),
alc as (select * from mov where tipo='credito' and categoria='cobro_alcaldia'),
otros_in as (select * from mov where tipo='credito' and categoria <> 'cobro_alcaldia'),
gasto as (select * from mov where tipo='debito' and es_gasto),
nogasto as (select * from mov where tipo='debito' and not es_gasto),
camiones as (
  select n.id, n.f, n.monto bs, n.tasa,
         coalesce(a.monto, n.usd) as usd_abono
    from nogasto n
    left join public.deuda_abonos a on a.mov_id = n.id
   where a.mov_id is not null
      or (n.categoria = 'compra_divisas' and n.txt ~* 'auto union|pago camion')
),
divisas_sueltas as (
  select n.* from nogasto n
   where n.categoria = 'compra_divisas'
     and not n.es_intervencion_bcv
     and not exists (select 1 from camiones c where c.id = n.id)
),
pagables as (select * from gasto where categoria not in ('nomina','comision_banco','impuestos','pago_socio')),
prov as (
  select coalesce(public.btg_proveedor_de(txt), '(sin identificar)') nombre,
         public.btg_proveedor_de(txt) is not null ident,
         count(*) n, sum(monto) bs, sum(usd) usd,
         max(left(txt, 60)) muestra
    from pagables group by 1,2),
-- ── CUENTAS POR COBRAR ALCALDÍA ESTRICTAMENTE AL CORTE `<= p_hasta` (CERO VIAJE EN EL TIEMPO) ──
fiel_falta as (
  select m.factura, min(m.fecha::date) desde_f, sum(m.monto) neto_bs,
         (p_hasta - min(m.fecha::date)) dias,
         sum(m.monto) / 0.909 * 0.10 fiel_estimada_bs,
         (p_hasta - min(m.fecha::date)) <= 8 en_plazo
    from public.bnc_movimientos m
   where m.categoria='cobro_alcaldia' and m.pata='neto' and not public.btg_es_espejo(m.id)
     and m.fecha::date <= p_hasta and m.fecha::date >= p_hasta - 120
     and not exists (select 1 from public.bnc_movimientos g
                      where g.factura = m.factura and g.pata='fiel'
                        and g.fecha::date <= p_hasta
                        and not public.btg_es_espejo(g.id))
     and not exists (select 1 from public.cobros_factura c
                      where c.fact = m.factura and c.pata = 'fiel'
                        and c.fecha::date <= p_hasta)
   group by m.factura),
facturas_neto_pend as (
  select count(*)::int as n,
         coalesce(round(sum(a.m * 0.909), 2), 0) as usd
    from public.abonos a
   where nullif(btrim(coalesce(a.f::text, '')), '')::date <= p_hasta
     and nullif(btrim(coalesce(a.f::text, '')), '')::date >= p_hasta - 180
     and not exists (select 1 from public.bnc_movimientos m
                      where m.factura = a.fact and m.pata = 'neto'
                        and m.fecha::date <= p_hasta
                        and not public.btg_es_espejo(m.id))
     and not exists (select 1 from public.cobros_factura c
                      where c.fact = a.fact and c.pata = 'neto'
                        and c.fecha::date <= p_hasta)
),
sin_tasa as (select count(*) n from mov where usd is null),
sin_clas as (select count(*) n, sum(monto) bs, sum(usd) usd from gasto where categoria='sin_clasificar'),
usd_sin_clas as (
  select count(*)::int as n, coalesce(round(sum(usd), 2), 0) as usd
    from mov_cta_usd
   where categoria = 'sin_clasificar'
),
-- ── POSICIÓN Y PATRIMONIO AL CIERRE DEL DOMINGO `<= p_hasta` ──
viajes_sem as (
  select coalesce(sum(coalesce(p.t, 0)), 0)::int as viajes,
         count(distinct p.f)::int as dias_operados,
         coalesce(public.btg_tarifa_viaje(p_hasta), 261.20) as tarifa_usd
    from public.planillas p
   where p.f::date between p_desde and p_hasta
),
cxp_pend as (
  with saldos as (
    select c.id,
           greatest(0, coalesce(c.neto_pagar, c.total_usd, 0)
             - coalesce((select sum(pg.monto_usd) from public.cxp_pagos pg
                          where pg.cxp_id = c.id
                            and nullif(btrim(coalesce(pg.fecha::text, '')), '')::date <= p_hasta), 0)) as saldo_usd
      from public.cxp c
     where coalesce(c.estado,'') not in ('anulada','anulado')
       and coalesce(nullif(btrim(coalesce(c.fecha::text, '')), '')::date, p_hasta) <= p_hasta
       -- Si fue marcada pagada sin filas en cxp_pagos en o antes del corte, excluirla
       and not (coalesce(c.estado,'') in ('pagada','pagado')
                and coalesce(nullif(btrim(coalesce(c.fecha_pago::text, '')), '')::date,
                             nullif(btrim(coalesce(c.fecha::text, '')), '')::date,
                             p_hasta) <= p_hasta)
  )
  select count(*)::int as n, coalesce(round(sum(saldo_usd), 2), 0) as usd
    from saldos where saldo_usd > 0.01
),
seniat_pend as (
  select count(*)::int as n,
         coalesce(sum(s.total_bs), 0) as bs
    from public.seniat_retenciones s
   where coalesce(s.estado,'') <> 'pagada'
     and coalesce(s.hasta::date, p_hasta) <= p_hasta + 7
),
fondo_div as (
  select
    coalesce(round(sum(usd) filter (where fecha::date < p_desde), 2), 0) as ini_usd,
    coalesce(round(sum(usd) filter (where fecha::date between p_desde and p_hasta and tipo in ('compra','apertura')), 2), 0) as compras_sem_usd,
    coalesce(round(-sum(usd) filter (where fecha::date between p_desde and p_hasta and tipo = 'aplicacion_deuda'), 2), 0) as deuda_sem_usd,
    coalesce(round(sum(usd) filter (where fecha::date between p_desde and p_hasta and tipo not in ('compra','apertura','aplicacion_deuda')), 2), 0) as otros_sem_usd,
    coalesce(round(sum(usd) filter (where fecha::date <= p_hasta), 2), 0) as saldo_usd
    from public.btg_fondo_divisas
),
mov_fondo_div as (
  select fecha::date as f, tipo, round(usd, 2) as usd, round(tasa, 2) as tasa,
         left(trim(regexp_replace(coalesce(concepto, tipo), '[[:cntrl:]]+', ' ', 'g')), 62) as concepto
    from public.btg_fondo_divisas
   where fecha::date between p_desde and p_hasta
   order by fecha::date asc, id asc
),
deuda_cam as (
  with tot as (
    select coalesce(sum(cuota), 0) as total_contrato_usd
      from public.deuda_amortizacion(1)
  ),
  fin as (
    select coalesce(monto_financiado, 0) as capital_financiado_usd
      from public.deuda_financiamientos where id = 1
  ),
  ab as (
    select coalesce(sum(monto), 0) as formalizado_usd,
           coalesce(max(fecha::date), '2026-01-01'::date) as max_f_ab
      from public.deuda_abonos
     where deuda_id = 1 and fecha::date <= p_hasta
  ),
  pend_au as (
    select coalesce(round(sum(m.monto / nullif(m.tasa_real, 0)), 2), 0) as por_aplicar_usd
      from public.bnc_movimientos m, ab
     where m.cuenta = '01910031682131012653'
       and m.categoria = 'compra_divisas'
       and m.tasa_real > 0
       and not public.btg_es_espejo(m.id)
       and (coalesce(m.descripcion,'') || ' ' || coalesce(m.concepto_banco,'')) ~* 'auto union|pago camion'
       and m.fecha::date > ab.max_f_ab
       and m.fecha::date <= p_hasta
       and not exists (select 1 from public.deuda_abonos da where da.mov_id = m.id)
  )
  select
    round(tot.total_contrato_usd, 2) as total_contrato_usd,
    round(fin.capital_financiado_usd, 2) as capital_financiado_usd,
    coalesce((select round(sum(usd_abono), 2) from camiones), 0) as abonado_semana_usd,
    round(ab.formalizado_usd, 2) as abonado_formalizado_usd,
    round(pend_au.por_aplicar_usd, 2) as transferido_por_aplicar_usd,
    round(ab.formalizado_usd + pend_au.por_aplicar_usd, 2) as abonado_total_usd,
    round(greatest(0, tot.total_contrato_usd - (ab.formalizado_usd + pend_au.por_aplicar_usd)), 2) as saldo_restante_usd
  from tot, fin, ab, pend_au
),
-- ── HECHOS POSTERIORES ACOTADOS ESTRICTAMENTE A LA SEMANA INMEDIATAMENTE POSTERIOR (p_hasta+1 .. +7) ──
post_alc as (
  select m.fecha::date as f,
         coalesce(m.factura, '(pendiente de asignar factura)') as factura,
         coalesce(m.pata, 'cobro') as pata,
         round(m.monto, 2) as bs,
         round(public.btg_usd_mov(m.monto, m.moneda, m.fecha::date, m.tasa_real, m.categoria), 2) as usd
    from public.bnc_movimientos m, ctx
   where m.categoria = 'cobro_alcaldia'
     and m.tipo = 'credito'
     and not public.btg_es_espejo(m.id)
     and m.fecha::date > p_hasta
     and m.fecha::date <= least(ctx.hoy_ve, p_hasta + 7)
   order by m.fecha::date asc, m.id asc
)

select jsonb_build_object(
 'periodo', jsonb_build_object('desde', p_desde, 'hasta', p_hasta, 'dias', (p_hasta - p_desde) + 1),
 'ves_posterior_neto_bs', round((select neto_bs from ves_post), 2),
 'tesoreria', (
   select jsonb_build_object(
     'tasa_inicio', round(tx.t_ini, 4),
     'tasa_fin', round(tx.t_fin, 4),
     'operativa', jsonb_build_object(
       'cuenta', '0191-0031-68-2131012653',
       'saldo_inicial_bs', round(op.ini_bs, 2),
       'entradas_alcaldia_bs', round(op.in_alc_bs, 2),
       'entradas_otros_bs', round(op.in_otros_bs, 2),
       'salidas_gasto_bs', round(op.out_gasto_bs, 2),
       'salidas_no_gasto_bs', round(op.out_nogasto_bs, 2),
       'traspaso_a_fiscal_bs', round(op.traspaso_a_fiscal_neto_bs, 2),
       'descuadre_bs', op.descuadre_bs,
       'cuadra_exacto', abs(op.descuadre_bs) < 0.01,
       'saldo_final_bs', round(op.fin_bs, 2),
       'saldo_inicial_usd', round(op.ini_bs / nullif(tx.t_ini, 0), 2),
       'entradas_alcaldia_usd', round(op.in_alc_usd, 2),
       'entradas_otros_usd', round(op.in_otros_usd, 2),
       'salidas_gasto_usd', round(op.out_gasto_usd, 2),
       'salidas_no_gasto_usd', round(op.out_nogasto_usd, 2),
       'traspaso_a_fiscal_usd', round(op.traspaso_a_fiscal_neto_usd, 2),
       'saldo_final_usd', round(op.fin_bs / nullif(tx.t_fin, 0), 2),
       'efecto_cambiario_usd', round(
          round(op.fin_bs / nullif(tx.t_fin, 0), 2)
          - (
              round(op.ini_bs / nullif(tx.t_ini, 0), 2)
              + round(op.in_alc_usd, 2)
              + round(op.in_otros_usd, 2)
              - round(op.out_gasto_usd, 2)
              - round(op.out_nogasto_usd, 2)
              - round(op.traspaso_a_fiscal_neto_usd, 2)
            ), 2)
     ),
     'cuenta_divisas_bnc', jsonb_build_object(
       'cuenta', '0191-0040-52-2340021897',
       'saldo_inicial_usd', round(cu.ini_usd, 2),
       'entradas_usd', round(cu.entradas_usd, 2),
       'salidas_usd', round(cu.salidas_usd, 2),
       'saldo_final_usd', round(cu.fin_usd, 2),
       'descuadre_usd', round((cu.ini_usd + cu.entradas_usd - cu.salidas_usd) - cu.fin_usd, 2)
     ),
     'fiscal_seniat', jsonb_build_object(
       'cuenta', '0191-0040-50-2140088290',
       'saldo_inicial_bs', round(fi.ini_bs, 2),
       'saldo_inicial_usd', round(fi.ini_bs / nullif(tx.t_ini, 0), 2),
       'entradas_traspasos_bs', round(fi.in_traspasos_bs, 2),
       'entradas_traspasos_usd', round(fi.in_traspasos_usd, 2),
       'entradas_otros_bs', round(fi.in_otros_bs, 2),
       'entradas_otros_usd', round(fi.in_otros_usd, 2),
       'salidas_impuestos_bs', round(fi.out_impuestos_bs, 2),
       'salidas_impuestos_usd', round(fi.out_impuestos_usd, 2),
       'salidas_divisas_bs', round(fi.out_divisas_bs, 2),
       'salidas_divisas_usd', round(fi.out_divisas_usd, 2),
       'salidas_traspasos_bs', round(fi.out_traspasos_bs, 2),
       'salidas_traspasos_usd', round(fi.out_traspasos_usd, 2),
       'salidas_otros_bs', round(fi.out_otros_bs, 2),
       'salidas_otros_usd', round(fi.out_otros_usd, 2),
       'traspasos_neto_bs', round(fi.traspasos_neto_bs, 2),
       'pagos_seniat_bs', round(fi.pagos_seniat_bs, 2),
       'descuadre_bs', fi.descuadre_bs,
       'cuadra_exacto', abs(fi.descuadre_bs) < 0.01,
       'saldo_final_bs', round(fi.fin_bs, 2),
       'saldo_final_usd', round(fi.fin_bs / nullif(tx.t_fin, 0), 2),
       'efecto_cambiario_usd', round(
          round(fi.fin_bs / nullif(tx.t_fin, 0), 2)
          - (
              round(fi.ini_bs / nullif(tx.t_ini, 0), 2)
              + round(fi.in_traspasos_usd, 2)
              + round(fi.in_otros_usd, 2)
              - round(fi.out_impuestos_usd, 2)
              - round(fi.out_divisas_usd, 2)
              - round(fi.out_traspasos_usd, 2)
              - round(fi.out_otros_usd, 2)
            ), 2),
       'movimientos', coalesce((select jsonb_agg(jsonb_build_object(
           'fecha', m2.f, 'tipo', m2.tipo, 'categoria', m2.categoria,
           'bs', m2.bs, 'usd', m2.usd, 'concepto', m2.concepto)) from mov_cta2 m2), '[]'::jsonb)
     ),
     'fondo_divisas_usd', round((select saldo_usd from fondo_div), 2),
     'libro_fondo_divisas', (
       select jsonb_build_object(
         'saldo_inicial_usd', fd.ini_usd,
         'compras_semana_usd', fd.compras_sem_usd,
         'aplicado_deuda_semana_usd', fd.deuda_sem_usd,
         'otros_semana_usd', fd.otros_sem_usd,
         'saldo_final_usd', fd.saldo_usd,
         'movimientos', coalesce((select jsonb_agg(jsonb_build_object(
             'fecha', mf.f, 'tipo', mf.tipo, 'usd', mf.usd, 'tasa', mf.tasa, 'concepto', mf.concepto)) from mov_fondo_div mf), '[]'::jsonb)
       ) from fondo_div fd
     ),
     'movimientos_cuenta_usd', coalesce((select jsonb_agg(jsonb_build_object(
         'fecha', u.f, 'tipo', u.tipo, 'usd', u.usd, 'categoria', u.categoria, 'destino', u.destino)) from mov_cta_usd u), '[]'::jsonb)
   )
   from cta_op_calc op, cta_fisc_calc fi, cta_usd cu, tasas_ext tx
 ),
 'posicion_cierre', (
   select jsonb_build_object(
     'viajes_semana', vs.viajes,
     'dias_operados', vs.dias_operados,
     'tarifa_viaje_usd', round(vs.tarifa_usd, 2),
     'facturacion_generada_semana_usd', round(vs.viajes * vs.tarifa_usd, 2),
     'facturas_neto_pendiente_n', fn.n,
     'facturas_neto_pendiente_usd', fn.usd,
     'fiel_pendiente_n', (select count(*)::int from fiel_falta),
     'fiel_pendiente_bs', coalesce((select round(sum(fiel_estimada_bs), 2) from fiel_falta), 0),
     'fiel_pendiente_usd', coalesce((select round(sum(fiel_estimada_bs) / nullif(tx.t_fin, 0), 2) from fiel_falta), 0),
     'deuda_camiones', jsonb_build_object(
       'total_contrato_usd', dc.total_contrato_usd,
       'capital_financiado_usd', dc.capital_financiado_usd,
       'abonado_semana_usd', dc.abonado_semana_usd,
       'abonado_formalizado_usd', dc.abonado_formalizado_usd,
       'transferido_por_aplicar_usd', dc.transferido_por_aplicar_usd,
       'abonado_total_usd', dc.abonado_total_usd,
       'saldo_restante_usd', dc.saldo_restante_usd
     ),
     'cxp_abiertas_n', cx.n,
     'cxp_abiertas_usd', round(cx.usd, 2),
     'seniat_pendiente_n', sp.n,
     'seniat_pendiente_bs', round(sp.bs, 2),
     'seniat_pendiente_usd', round(sp.bs / nullif(tx.t_fin, 0), 2)
   )
   from viajes_sem vs, facturas_neto_pend fn, deuda_cam dc, cxp_pend cx, seniat_pend sp, tasas_ext tx
 ),
 'hechos_posteriores', jsonb_build_object(
   'cobros_alcaldia', coalesce((select jsonb_agg(jsonb_build_object(
       'fecha', p.f, 'factura', p.factura, 'pata', p.pata, 'bs', p.bs, 'usd', p.usd)) from post_alc p), '[]'::jsonb),
   'total_bs', coalesce((select round(sum(bs), 2) from post_alc), 0),
   'total_usd', coalesce((select round(sum(usd), 2) from post_alc), 0)
 ),
 'entro', jsonb_build_object(
    'alcaldia', coalesce((select jsonb_agg(jsonb_build_object(
          'fecha', a.f, 'factura', coalesce(a.factura,'(sin número)'), 'pata', coalesce(a.pata,'?'),
          'detalle', (select jsonb_build_object('pata', min(c.pata), 'n', count(*),
                             'desde', min(c.fact), 'hasta', max(c.fact))
                        from public.cobros_factura c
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
    'usd_sin_clasificar', (select jsonb_build_object('n', coalesce(n,0), 'usd', coalesce(usd,0)) from usd_sin_clas),
    'descuadre_bnc_bs', (select descuadre_bs from cta_op_calc),
    'autounion_por_aplicar_usd', (select transferido_por_aplicar_usd from deuda_cam),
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
$fn$;

notify pgrst, 'reload schema';

commit;
