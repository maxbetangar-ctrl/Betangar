-- ════════════════════════════════════════════════════════════════════════════════════════════
-- ARREGLO DE RAÍZ EN `bnc_clasificar()` — CERO FALSOS `sin_clasificar` Y SYNC VIVO A `deuda_abonos`
-- Fecha: 2026-12-29 · Autorizado por Máximo Betancourt
--
-- Causas raíz corregidas definitivamente:
--   1. Puente automático `proveedores` -> `bnc_movimientos` por RIF normalizado: todo proveedor
--      registrado por Keily en el módulo Proveedores se clasifica solo desde el primer pago.
--   2. Códigos BNC oficiales agregados al Nivel 1:
--      · `Cobro Aut.ITF` / `COBITF` (IGTF bancario) -> `impuestos` (`es_gasto = true`).
--      · `Reti. Intervención BCV Efect.` (cuenta divisas USD) -> `traspaso_interno` (`es_gasto = false`, `moneda = 'USD'`).
--   3. `pata = 'fiel'` automático en abonos de la Alcaldía cuyo concepto BNC diga `REINTEGRO FIEL CUMPLIMIENTO`.
--   4. Patrones Nivel 5 ampliados: fletes de repuestos (`TEALCA`/`MRW`), `PROGRAMA G` (Galac) y aportes/cestas navideñas.
--   5. Sincronización automática de transferencias Auto Unión (`compra_divisas`, `tasa_real > 0`, `>= 2026-11-01`)
--      hacia `deuda_abonos` (`MaxDeudas`), manteniéndolo al día junto con `btg_fondo_divisas`.
-- ════════════════════════════════════════════════════════════════════════════════════════════

begin;

create or replace function public.bnc_clasificar()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
 set statement_timeout to '45s'
as $function$
declare n integer;
begin
  -- ═══ NIVEL 1 · LO QUE DICE LA MÁQUINA DEL BANCO (Type/Code) ═══
  update bnc_movimientos
     set categoria='impuestos', es_gasto=true,
         clasificado_por='banco:type_pago_impuestos', clasificado_at=now()
   where tipo='debito'
     and (tipo_banco ilike '%PAGO DE IMPUESTOS%' or tipo_banco ilike '%COBITF%' or tipo_banco ilike '%Cobro Aut.ITF%')
     and coalesce(categoria,'') is distinct from 'impuestos'
     and coalesce(clasificado_por,'') not like 'manual:%';

  update bnc_movimientos
     set categoria='comision_banco', es_gasto=true,
         clasificado_por='banco:type_comision', clasificado_at=now()
   where tipo='debito' and tipo_banco ilike '%Comisi%'
     and coalesce(categoria,'') is distinct from 'comision_banco'
     and coalesce(clasificado_por,'') not like 'manual:%';

  update bnc_movimientos
     set categoria='compra_divisas', es_gasto=false,
         clasificado_por='banco:type_intervencion_cargo', clasificado_at=now()
   where tipo='debito' and tipo_banco ilike '%Intervencion Cambiaria%'
     and coalesce(categoria,'') is distinct from 'compra_divisas'
     and coalesce(clasificado_por,'') not like 'manual:%';

  update bnc_movimientos
     set categoria='traspaso_interno', es_gasto=false, moneda='USD',
         clasificado_por='banco:type_intervencion_retiro', clasificado_at=now()
   where tipo='debito'
     and (tipo_banco ~* 'Reti\.?\s*Intervenci[oó]n.*BCV' or descripcion ~* 'Reti\.?\s*Intervenci[oó]n.*BCV')
     and coalesce(categoria,'') is distinct from 'traspaso_interno'
     and coalesce(clasificado_por,'') not like 'manual:%';

  update bnc_movimientos
     set categoria='divisas_recibidas', es_gasto=false, moneda='USD',
         clasificado_por='banco:type_intervencion_abono', clasificado_at=now()
   where tipo='credito' and tipo_banco ilike '%Intervencion Cambiaria%'
     and coalesce(categoria,'') is distinct from 'divisas_recibidas'
     and coalesce(clasificado_por,'') not like 'manual:%';

  -- ═══ NIVEL 2 · TRASPASO ENTRE CUENTAS PROPIAS ═══
  update bnc_movimientos m
     set categoria='traspaso_interno', es_gasto=false,
         clasificado_por='concepto:traspaso_interno', clasificado_at=now()
    from bnc_cuentas_propias c
   where position(c.cuenta in (coalesce(m.descripcion,'') || ' ' || coalesce(m.concepto_banco,''))) > 0
     and c.cuenta is distinct from m.cuenta
     and coalesce(m.tipo_banco,'') !~* 'IMPUESTOS|Comisi|COBITF'
     and coalesce(m.categoria,'') not in ('traspaso_interno','impuestos','comision_banco','compra_divisas','duplicado')
     and coalesce(m.clasificado_por,'') not like 'manual:%';

  update bnc_movimientos
     set categoria='traspaso_interno', es_gasto=false,
         clasificado_por='concepto:transferencia_entre_cuentas', clasificado_at=now()
   where tipo='debito'
     and (categoria is null or (categoria='sin_clasificar' and clasificado_por='ninguna_regla'))
     and (coalesce(descripcion,'') || ' ' || coalesce(concepto_banco,'')) ~* 'tran\s*ferencia\s+entre\s+cta'
     and coalesce(clasificado_por,'') not like 'manual:%';

  -- ═══ ENTRADAS ═══
  update bnc_movimientos
     set categoria='reverso', es_gasto=false, clasificado_por='concepto:reverso', clasificado_at=now()
   where tipo='credito' and coalesce(categoria,'') is distinct from 'traspaso_interno'
     and (coalesce(descripcion,'')||' '||coalesce(concepto_banco,'')) ~* 'devoluci[oó]n recibida|\yreverso\y|pago duplicado|cliente no corresponde|cuenta cancelada|cta\.?invalida'
     and coalesce(clasificado_por,'') not like 'manual:%';

  update bnc_movimientos
     set categoria='cobro_alcaldia', es_gasto=false, clasificado_por='ident:imau', clasificado_at=now()
   where tipo='credito' and coalesce(categoria,'') not in ('traspaso_interno','reverso')
     and (bnc_norm_ident(coalesce(descripcion,'')||coalesce(concepto_banco,'')) like '%G200060204%'
          or (coalesce(descripcion,'')||' '||coalesce(concepto_banco,'')) ~* 'instituto municipal del aseo|\yimau\y|alcald[ií]a|fc segun factura')
     and coalesce(clasificado_por,'') not like 'manual:%';

  -- Marcar pata='fiel' automáticamente cuando el concepto BNC dice explícitamente REINTEGRO FIEL CUMPLIMIENTO
  update bnc_movimientos
     set pata='fiel'
   where tipo='credito' and categoria='cobro_alcaldia' and pata is null
     and (coalesce(descripcion,'')||' '||coalesce(concepto_banco,'')) ~* 'reintegro fiel cumplimiento|fiel cumpl';

  update bnc_movimientos
     set categoria='otro_ingreso', es_gasto=false, clasificado_por='regla:entrada_sin_identificar', clasificado_at=now()
   where tipo='credito' and coalesce(categoria,'') not in ('traspaso_interno','cobro_alcaldia','reverso','divisas_recibidas')
     and coalesce(clasificado_por,'') not like 'manual:%';

  -- ═══ NIVEL 3 · NUESTRA BASE: quién es quién ═══
  -- (a) entidades por identificador fiscal
  update bnc_movimientos m
     set entidad_id = i.entidad_id
    from bnc_entidad_ident i
   where m.tipo='debito'
     and bnc_norm_ident(coalesce(m.concepto_banco,'')||coalesce(m.descripcion,'')) like '%'||i.ident||'%'
     and length(i.ident) > 5 and m.entidad_id is distinct from i.entidad_id
     and coalesce(m.categoria,'') not in ('traspaso_interno','impuestos','comision_banco')
     and coalesce(m.clasificado_por,'') not like 'manual:%';

  -- ⭐ PAGO A SOCIO TIENE PRIORIDAD sobre la regla de empleado.
  update bnc_movimientos m
     set categoria='pago_socio', es_gasto=true,
         clasificado_por='banco:concepto_pago_socio_prioritario', clasificado_at=now()
   where m.tipo='debito' and (m.categoria is null or (m.categoria='sin_clasificar' and m.clasificado_por='ninguna_regla'))
     and (coalesce(m.descripcion,'')||' '||coalesce(m.concepto_banco,'')) ~* 'pago a socio|pago socio|fiel cumpl.*fact|pago.*fiel cump|7 por ciento|reparto de dividendo'
     and coalesce(m.clasificado_por,'') not like 'manual:%';

  -- (b) ⭐ EL EMPLEADO (excluyendo pagos a socio o compras)
  update bnc_movimientos m
     set categoria='nomina', es_gasto=true,
         clasificado_por='base:empleado_en_padron', clasificado_at=now()
   where m.tipo='debito' and (m.categoria is null or (m.categoria='sin_clasificar' and m.clasificado_por='ninguna_regla'))
     and m.tipo_banco ~* 'Masivo|Cr[eé]dito Inmediato'
     and bnc_es_empleado(m.concepto_banco)
     and (coalesce(m.descripcion,'')||' '||coalesce(m.concepto_banco,'')) !~* 'pago a socio|pago socio|fiel cumpl|reparto de dividendo|7 por ciento|pago prestamo'
     and coalesce(m.clasificado_por,'') not like 'manual:%';

  -- ═══ NIVEL 4 · excepciones dentro de la entidad y catálogo de proveedores ═══
  update bnc_movimientos m
     set categoria='compra_divisas', es_gasto=false, clasificado_por='concepto:autounion_divisas', clasificado_at=now()
    from bnc_entidades e
   where m.tipo='debito' and m.entidad_id=e.id and e.nombre ilike 'AUTO UNION%'
     and (coalesce(m.descripcion,'')||' '||coalesce(m.concepto_banco,'')) ~* 'asignaci|consignaci|cambio de moneda|deuda camion|pago camion'
     and coalesce(m.categoria,'') not in ('traspaso_interno','impuestos','comision_banco','nomina')
     and coalesce(m.clasificado_por,'') not like 'manual:%';

  update bnc_movimientos m
     set categoria='alquiler', es_gasto=true, clasificado_por='concepto:palotal_alquiler', clasificado_at=now()
    from bnc_entidades e
   where m.tipo='debito' and m.entidad_id=e.id and e.nombre ilike '%PAZ JIMENEZ%'
     and (coalesce(m.descripcion,'')||' '||coalesce(m.concepto_banco,'')) ~* 'alquiler|arrendamiento|galp[oó]n'
     and coalesce(m.categoria,'') not in ('traspaso_interno','impuestos','comision_banco','nomina')
     and coalesce(m.clasificado_por,'') not like 'manual:%';

  update bnc_movimientos m
     set categoria='reembolso', es_gasto=true, clasificado_por='concepto:maximo_reembolso', clasificado_at=now()
    from bnc_entidades e
   where m.tipo='debito' and m.entidad_id=e.id and e.nombre='MÁXIMO BETANCOURT'
     and (coalesce(m.descripcion,'')||' '||coalesce(m.concepto_banco,'')) ~* 'reembolso|compras en exterior|devoluci|prestamo|prÉstamo|equipos importados|zoom'
     and coalesce(m.categoria,'') not in ('traspaso_interno','impuestos','comision_banco','nomina')
     and coalesce(m.clasificado_por,'') not like 'manual:%';

  update bnc_movimientos m
     set categoria=e.categoria, es_gasto=e.es_gasto, clasificado_por='entidad', clasificado_at=now()
    from bnc_entidades e
   where m.tipo='debito' and m.entidad_id=e.id
     and (m.categoria is null or (m.categoria='sin_clasificar' and m.clasificado_por='ninguna_regla'))
     and coalesce(m.clasificado_por,'') not like 'manual:%';

  -- (c) PUENTE AUTOMÁTICO `proveedores` -> `bnc_movimientos` por RIF normalizado
  update bnc_movimientos m
     set categoria = case lower(btrim(coalesce(p.categoria,'')))
                       when 'combustible'   then 'combustible'
                       when 'mantenimiento' then 'mantenimiento'
                       when 'seguros'       then 'seguro'
                       when 'seguro'        then 'seguro'
                       when 'servicios'     then 'servicios'
                       when 'servicio'      then 'servicios'
                       when 'alquiler'      then 'alquiler'
                       when 'software'      then 'software'
                       when 'impuestos'     then 'impuestos'
                       when 'dotacion'      then 'dotacion'
                       when 'tramites'      then 'tramites'
                       else 'otro'
                     end,
         es_gasto = true,
         clasificado_por = 'base:proveedor_rif',
         clasificado_at = now()
    from public.proveedores p
   where m.tipo='debito'
     and (m.categoria is null or (m.categoria='sin_clasificar' and m.clasificado_por='ninguna_regla'))
     and coalesce(m.clasificado_por,'') not like 'manual:%'
     and length(bnc_norm_ident(coalesce(p.rif,''))) >= 8
     and bnc_norm_ident(coalesce(m.concepto_banco,'') || coalesce(m.descripcion,'')) like '%' || bnc_norm_ident(p.rif) || '%';

  -- ═══ NIVEL 5 · el TEXTO ═══
  update bnc_movimientos
     set categoria=v.cat, es_gasto=v.gasto, clasificado_por='banco:concepto_'||v.regla, clasificado_at=now()
    from (values
      ('prestamo_empleado', false, 'prestamo',    '(prestamo|préstamo).*(empleado|medicament)|prestamo a empleado'),
      ('pago_socio',        true,  'socio',       'pago a socio|pago socio|fiel cumpl|sociedad betangar|abono 0,5|reparto de dividendo|7 por ciento'),
      ('resp_social',       true,  'resp_social', 'resp\.? *social|responsabilidad social|aporte social'),
      ('impuestos',         true,  'impuestos',   'seniat|\yislr\y|\yiva\y|impuesto|retenc|\ydpp\y|pensionad|\yigtf\y|cobitf'),
      ('nomina',            true,  'nomina',      'n[oó]mina|\ysem ?\d|liquidaci[oó]n'),
      ('combustible',       true,  'combustible', 'gasoil|combustible|gasolina'),
      ('seguro',            true,  'seguro',      'seguro m[eé]dico|salud zulia'),
      ('software',          true,  'software',    'galac|sofware|software|programa g\y'),
      ('tramites',          true,  'tramites',    '\yrnc\y|bombero|arancel|permiso|solvencia'),
      ('dotacion',          true,  'dotacion',    'uniforme|chaleco|dotaci'),
      ('mantenimiento',     true,  'mantto',      'servicio a unidad|mantenimiento|filtro|aceite|repuesto|caucho|goma|llanta|lavado|tornillo|\btealca\b|\bmrw\b|retiro de bomba'),
      ('implantacion_maxware', true, 'alejandra', 'virginia castillo|apoyo administrativo'),
      ('otro',              true,  'navidad_imau','aporte.*imau|cesta nav|obsequio')
    ) as v(cat, gasto, regla, patron)
   where bnc_movimientos.tipo='debito'
     and (bnc_movimientos.categoria is null or (bnc_movimientos.categoria='sin_clasificar' and bnc_movimientos.clasificado_por='ninguna_regla'))
     and coalesce(bnc_movimientos.concepto_banco,'') ~* v.patron
     and coalesce(bnc_movimientos.clasificado_por,'') not like 'manual:%';

  update bnc_movimientos
     set categoria=v.cat, es_gasto=v.gasto, clasificado_por='oficina:concepto_'||v.regla, clasificado_at=now()
    from (values
      ('prestamo_empleado', false, 'prestamo',    '(prestamo|préstamo).*(empleado|medicament)|prestamo a empleado'),
      ('pago_socio',        true,  'socio',       'pago a socio|pago socio|fiel cumpl|sociedad betangar|abono 0,5|reparto de dividendo|7 por ciento'),
      ('resp_social',       true,  'resp_social', 'resp\.? *social|responsabilidad social|aporte social'),
      ('impuestos',         true,  'impuestos',   'seniat|\yislr\y|\yiva\y|impuesto|retenc|\ydpp\y|pensionad|\yigtf\y|cobitf'),
      ('nomina',            true,  'nomina',      'n[oó]mina|\ysem ?\d|liquidaci[oó]n'),
      ('combustible',       true,  'combustible', 'gasoil|combustible|gasolina'),
      ('seguro',            true,  'seguro',      'seguro m[eé]dico|salud zulia'),
      ('software',          true,  'software',    'galac|sofware|software|programa g\y'),
      ('tramites',          true,  'tramites',    '\yrnc\y|bombero|arancel|permiso|solvencia'),
      ('dotacion',          true,  'dotacion',    'uniforme|chaleco|dotaci'),
      ('mantenimiento',     true,  'mantto',      'servicio a unidad|mantenimiento|filtro|aceite|repuesto|caucho|goma|llanta|lavado|tornillo|\btealca\b|\bmrw\b|retiro de bomba'),
      ('implantacion_maxware', true, 'alejandra', 'virginia castillo|apoyo administrativo'),
      ('otro',              true,  'navidad_imau','aporte.*imau|cesta nav|obsequio')
    ) as v(cat, gasto, regla, patron)
   where bnc_movimientos.tipo='debito'
     and (bnc_movimientos.categoria is null or (bnc_movimientos.categoria='sin_clasificar' and bnc_movimientos.clasificado_por='ninguna_regla'))
     and coalesce(bnc_movimientos.descripcion,'') ~* v.patron
     and coalesce(bnc_movimientos.clasificado_por,'') not like 'manual:%';

  -- ═══ NIVEL 6 · lo que nadie reconoció ═══
  update bnc_movimientos
     set categoria='sin_clasificar', es_gasto=true, clasificado_por='ninguna_regla', clasificado_at=now()
   where tipo='debito' and categoria is null
     and coalesce(clasificado_por,'') not like 'manual:%';

  update bnc_movimientos set es_gasto=false where tipo='credito' and es_gasto is not false;

  -- ═══ SINCRONIZACIÓN CONTINUA AL FONDO DE DIVISAS Y A `deuda_abonos` (MaxDeudas) ═══
  insert into btg_fondo_divisas (fecha, tipo, usd, bs, tasa, concepto, mov_id, registrado_por)
  select m.fecha::date, 'compra',
         round((m.monto / m.tasa_real)::numeric, 2), m.monto, m.tasa_real,
         'Compra de dólares — ' || left(regexp_replace(coalesce(m.concepto_banco, m.descripcion,''), '\s+', ' ', 'g'), 60),
         m.id, 'banco'
    from bnc_movimientos m
   where m.categoria = 'compra_divisas' and m.tasa_real > 0
     and not exists (select 1 from btg_fondo_divisas f where f.mov_id = m.id);

  insert into btg_fondo_divisas (fecha, tipo, usd, bs, tasa, concepto, mov_id, registrado_por)
  select m.fecha::date, 'aplicacion_deuda',
         -round((m.monto / m.tasa_real)::numeric, 2), null, null,
         'Aplicado a deuda camiones — ' || left(regexp_replace(coalesce(m.concepto_banco, m.descripcion,''), '\s+', ' ', 'g'), 60),
         null, 'Auto Unión DC'
    from bnc_movimientos m
   where m.categoria = 'compra_divisas' and m.tasa_real > 0
     and (m.descripcion ilike '%auto union%' or m.descripcion ilike '%pago camion%')
     and m.fecha::date >= '2026-11-01'
     and not exists (
       select 1 from btg_fondo_divisas f
        where f.tipo = 'aplicacion_deuda'
          and abs(f.fecha - m.fecha::date) <= 4
          and abs(f.usd - (-round((m.monto / m.tasa_real)::numeric, 2))) <= 0.01
     );

  -- Sincronización viva hacia `deuda_abonos` (desde noviembre 2026 en adelante; abril-octubre ya vino del Excel auditado)
  insert into public.deuda_abonos (deuda_id, fecha, monto, origen, mov_id, nota)
  select 1, m.fecha::date,
         round((m.monto / m.tasa_real)::numeric, 2),
         'compra_divisas',
         m.id,
         'Sincronizado desde Banco BNC (Bs ' || to_char(m.monto, 'FM999,999,999.00') || ' a tasa ' || round(m.tasa_real, 2) || ')'
    from bnc_movimientos m
   where m.cuenta = '01910031682131012653'
     and m.categoria = 'compra_divisas'
     and m.tasa_real > 0
     and not public.btg_es_espejo(m.id)
     and (coalesce(m.descripcion,'') || ' ' || coalesce(m.concepto_banco,'')) ~* 'auto union|pago camion'
     and m.fecha::date >= '2026-11-01'
     and not exists (select 1 from public.deuda_abonos a where a.mov_id = m.id)
     and not exists (
       select 1 from public.deuda_abonos a
        where a.deuda_id = 1
          and a.fecha = m.fecha::date
          and abs(a.monto - round((m.monto / m.tasa_real)::numeric, 2)) <= 0.01
     );

  get diagnostics n = row_count;
  return n;
end;
$function$;

notify pgrst, 'reload schema';

-- 2. Eliminar los 2 duplicados exactos de octubre en btg_fondo_divisas (-5.000 el 16/10 y -14.000 el 24/10)
delete from public.btg_fondo_divisas
 where id in (144, 145)
   and tipo = 'aplicacion_deuda'
   and registrado_por = 'Auto Unión DC';

-- 3. Mejorar btg_proveedor_de() para soportar nombres en orden APELLIDO NOMBRE (como manda BNC) y fallback bnc_entidades
create or replace function public.btg_proveedor_de(p_txt text)
 returns text
 language sql
 stable
as $fn$
  with t as (
    select bnc_norm_ident(coalesce(p_txt,'')) as ident,
           btg_nombre_comercial(
             substring(coalesce(p_txt,'') from 'A FAVOR DE:\s*([^|]*?)\s*(PARA LA CUENTA|$)')) as nom
  )
  select coalesce(
    -- 1º RIF exacto en proveedores
    (select p.nombre from public.proveedores p, t
      where p.rif is not null and length(bnc_norm_ident(p.rif)) >= 8
        and t.ident like '%'||bnc_norm_ident(p.rif)||'%' limit 1),
    -- 2º Nombre directo en proveedores (>= 8 chars)
    (select p.nombre from public.proveedores p, t
      where length(t.nom) >= 8 and length(btg_nombre_comercial(p.nombre)) >= 8
        and (t.nom like '%'||btg_nombre_comercial(p.nombre)||'%'
          or btg_nombre_comercial(p.nombre) like '%'||t.nom||'%') limit 1),
    -- 3º Nombre sin importar orden (ej. BNC "PACCINI PAJARO HUMBERTO ANTONIO" vs "HUMBERTO ANTONIO PACCINI PAJARO")
    (select p.nombre from public.proveedores p, t
      where length(t.nom) >= 8 and length(btg_nombre_comercial(p.nombre)) >= 8
        and (
          select count(*) from unnest(regexp_split_to_array(btg_nombre_comercial(p.nombre), '\s+')) w
           where length(w) >= 4
        ) >= 2
        and not exists (
          select 1 from unnest(regexp_split_to_array(btg_nombre_comercial(p.nombre), '\s+')) w
           where length(w) >= 4
             and position(w in t.nom) = 0
        )
      limit 1),
    -- 4º Fallback a bnc_entidades por RIF
    (select e.nombre from public.bnc_entidad_ident i
       join public.bnc_entidades e on e.id = i.entidad_id, t
      where length(i.ident) >= 8 and t.ident like '%'||i.ident||'%'
      limit 1)
  );
$fn$;

-- 4. Marcar las 2 partidas provisionales duplicadas de intereses del 30/11/2026 en BNC (reemplazadas a las 20:30)
update public.bnc_movimientos
   set categoria = 'duplicado', es_gasto = false,
       clasificado_por = 'manual:duplicado_cierre_bnc', clasificado_at = now()
 where id in ('bnc_11235701', 'bnc_11235702')
   and fecha::date = '2026-11-30';

commit;
