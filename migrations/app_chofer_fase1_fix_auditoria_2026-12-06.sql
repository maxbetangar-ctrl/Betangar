-- ═══════════════════════════════════════════════════════════════════════════════
-- FASE 1 (AUDITORÍA Y ENDURECIMIENTO CONTRA LA BASE REAL) · 2026-12-06
--
-- Corrige 5 hallazgos reales detectados al cruzar contra `hrkjddehqnzcqwlkklqm`:
--   1. `configuracion.tanques_internos`: agrega `galpon_2` (solo tenía `galpon_1`,
--      dejando las surtidas de Galpón 2 en $0 / sin costear).
--   2. `surtida_ubicar_base` + `surtidas_ubicar_tg()`: cruza `galpon_1`/`galpon_2`
--      contra el polígono activo `tipo='base'` (`PATIO BETANGAR` en `sitios_asistencia`),
--      marcando `en_base` cuando cuadra y `contradice_gps` cuando está lejos del patio,
--      o cuando declara `estacion` estando dentro del patio.
--   3. `chofer_devolucion_registrar`: tope físico por capacidad del tanque de la unidad
--      (default 600 L, no 2.000 L), auditoría GPS contra `PATIO BETANGAR`, y valorización
--      automática (`costo_litro_usd`, `costo_usd`, `costo_origen`) con el promedio
--      ponderado de las últimas 6 semanas (42 días) para que Rentabilidad x Camión
--      acredite los dólares devueltos.
--   4. `chofer_trasvase_registrar`: tope físico por capacidad del tanque de la unidad
--      origen (default 600 L) e índice por `(cam_origen, created_at)` / `(cam_destino, created_at)`.
--   5. `chofer_combustible_hoy(p_cam, p_fecha)`: devuelve la verdad en BD del día
--      (surtidas + devoluciones + trasvases + `tanque_costo` vigente) para no depender
--      solo de `localStorage` ni hardcodear $0.812 en `chofer.html`.
-- ═══════════════════════════════════════════════════════════════════════════════

begin;

-- ── 1. INCLUIR `galpon_2` EN `tanques_internos` ────────────────────────────────
update public.configuracion
   set valor = '["galpon_1","galpon_2"]'
 where clave = 'tanques_internos';

-- ── 2. HELPER DE UBICACIÓN CONTRA BASE/PATIO (`sitios_asistencia.tipo = 'base'`) ─
create or replace function public.surtida_ubicar_base(
  p_lat  double precision,
  p_lng  double precision,
  p_prec double precision
)
returns table(base_nombre text, como text, metros double precision)
language plpgsql
stable
as $function$
declare
  v_margen double precision := least(greatest(coalesce(p_prec, 30), 40), 100);
  r        record;
  d        double precision;
  v_n      text := null;
  v_d      double precision := 1e12;
  v_hay    boolean := false;
begin
  for r in
    select s.nombre, s.poligono
      from public.sitios_asistencia s
     where s.activo and s.tipo = 'base' and s.poligono is not null
  loop
    v_hay := true;
    d := public._dist_a_poligono_m(p_lat, p_lng, r.poligono);
    if d is not null and d < v_d then
      v_d := d;
      v_n := r.nombre;
    end if;
  end loop;

  if not v_hay then
    return query select null::text, 'sin_sitios'::text, null::double precision;
    return;
  end if;
  if p_lat is null or p_lng is null then
    return query select null::text, 'sin_gps'::text, null::double precision;
    return;
  end if;
  if v_n is null then
    return query select null::text, 'fuera'::text, null::double precision;
    return;
  end if;
  if v_d < 0 then
    return query select v_n, 'en_base'::text, -v_d;
    return;
  end if;
  if v_d <= v_margen then
    return query select v_n, 'en_base'::text, v_d;
    return;
  end if;
  return query select null::text, 'fuera_base'::text, v_d;
end;
$function$;

create or replace function public.surtidas_ubicar_tg()
returns trigger
language plpgsql
as $function$
declare
  u record;
  b record;
begin
  if new.ubicacion_como is not distinct from 'manual' then
    return new;
  end if;

  if new.tanque_declarado is null then
    new.tanque_declarado := new.tanque;
  end if;
  if new.estacion_declarada is null then
    new.estacion_declarada := new.estacion_nombre;
  end if;

  select * into u from public.surtida_ubicar(new.lat, new.lng, new.precision_gps);
  select * into b from public.surtida_ubicar_base(new.lat, new.lng, new.precision_gps);

  -- Caso A: declaró tanque interno del galpón (`galpon_1` o `galpon_2`)
  -- Nota crítica medida: PATIO BETANGAR y E/S EL PALOTAL son vecinas (~53 m).
  -- Si está físicamente DENTRO de una estación (`u.como = 'adentro'`) y no dentro del patio, contradice.
  if new.tanque in ('galpon_1', 'galpon_2') then
    if b.como in ('sin_sitios', 'sin_gps') then
      new.ubicacion_como   := b.como;
      new.ubicacion_metros := b.metros;
      return new;
    end if;
    if b.como = 'en_base' and (u.como is distinct from 'adentro') then
      new.ubicacion_como   := 'en_base';
      new.ubicacion_metros := b.metros;
      new.lugar_gps        := b.base_nombre;
    else
      new.ubicacion_como   := 'contradice_gps';
      new.ubicacion_metros := b.metros;
      new.lugar_gps        := u.estacion;
    end if;
    return new;
  end if;

  -- Caso B: declaró estación (u otro)
  new.ubicacion_como   := u.como;
  new.ubicacion_metros := u.metros;

  if u.como in ('sin_sitios', 'sin_gps') then
    return new;
  end if;

  if u.estacion is not null and not (u.como = 'margen' and b.como = 'en_base' and coalesce(b.metros, 999) < coalesce(u.metros, 999)) then
    new.lugar_gps := u.estacion;
  else
    new.lugar_gps := null;
    -- Solo marca contradice_gps si está físicamente en el patio y no dentro de la estación vecina
    if b.como = 'en_base' and (u.como is distinct from 'adentro') then
      new.ubicacion_como   := 'contradice_gps';
      new.ubicacion_metros := b.metros;
      new.lugar_gps        := b.base_nombre;
    end if;
  end if;

  return new;
end;
$function$;

-- ── 3. AUDITORÍA GPS + VALORIZACIÓN EN `devoluciones_tanque` ───────────────────
alter table public.devoluciones_tanque
  add column if not exists ubicacion_como   text,
  add column if not exists ubicacion_metros double precision,
  add column if not exists lugar_gps        text;

create or replace function public.chofer_devolucion_registrar(p jsonb)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id      text    := coalesce(nullif(btrim(p->>'id'), ''), '');
  v_fecha   date    := coalesce(nullif(p->>'fecha', '')::date, (now() at time zone 'America/Caracas')::date);
  v_cam     text    := upper(btrim(coalesce(p->>'cam', '')));
  v_tanque  text    := btrim(coalesce(p->>'tanque', ''));
  v_lit     numeric := coalesce(nullif(p->>'litros', '')::numeric, 0);
  v_nota    text    := nullif(btrim(coalesce(p->>'nota', '')), '');
  v_chofer  text    := nullif(btrim(coalesce(p->>'chofer', '')), '');
  v_turno   text    := nullif(btrim(coalesce(p->>'turno', '')), '');
  v_foto    text    := nullif(btrim(coalesce(p->>'foto_url', '')), '');
  v_lat     double precision := nullif(p->>'lat', '')::double precision;
  v_lng     double precision := nullif(p->>'lng', '')::double precision;
  v_prec    double precision := nullif(p->>'precision_gps', '')::double precision;
  v_cap     numeric;
  v_max_dev numeric;
  v_cl      numeric := null;
  v_cusd    numeric := null;
  v_corigen text    := null;
  v_b       record;
  v_ucomo   text    := null;
  v_umetros double precision := null;
  v_ulugar  text    := null;
  v_dup     text;
begin
  if v_id = '' or v_cam = '' or v_tanque = '' then
    raise exception 'Faltan datos obligatorios (unidad o tanque destino).';
  end if;

  select capacidad_tanque_l into v_cap from public.unidad_config where cam = v_cam;
  v_max_dev := coalesce(nullif(v_cap, 0), 600);

  if v_lit <= 0 or v_lit > v_max_dev then
    raise exception 'Litros inválidos (% L). Del tanque de % no pueden salir más de % L.', v_lit, v_cam, v_max_dev;
  end if;

  if v_tanque not in ('tanque-galpon-1', 'tanque-galpon-2', 'galpon_1', 'galpon_2') then
    raise exception 'Tanque destino inválido (%).', v_tanque;
  end if;
  if v_tanque = 'galpon_1' then v_tanque := 'tanque-galpon-1'; end if;
  if v_tanque = 'galpon_2' then v_tanque := 'tanque-galpon-2'; end if;

  select d.id into v_dup
    from public.devoluciones_tanque d
   where d.cam = v_cam and d.tanque = v_tanque and d.litros = v_lit
     and d.id <> v_id
     and d.created_at > now() - interval '1 hour'
   order by d.created_at desc
   limit 1;
  if v_dup is not null then
    raise exception 'DUPLICADA: esa devolución de % L desde % ya quedó registrada hace menos de una hora (%).', v_lit, v_cam, v_dup;
  end if;

  -- Valorización derivada del promedio ponderado de las últimas 6 semanas (42 días) de la unidad
  select round((sum(s.costo_usd::numeric) / nullif(sum(s.litros::numeric), 0)), 4)
    into v_cl
    from public.surtidas s
   where s.cam = v_cam
     and s.fecha between (v_fecha - 42) and v_fecha
     and s.costo_usd is not null
     and s.costo_usd::numeric > 0
     and s.litros::numeric > 0;

  if v_cl is not null and v_cl > 0 then
    v_cusd    := round(v_lit * v_cl, 2);
    v_corigen := 'promedio ponderado de las surtidas de la unidad (últimas 6 semanas)';
  end if;

  -- Auditoría GPS contra el polígono del galpón/base
  select * into v_b from public.surtida_ubicar_base(v_lat, v_lng, v_prec);
  if v_b.como in ('sin_sitios', 'sin_gps') then
    v_ucomo   := v_b.como;
    v_umetros := v_b.metros;
  elsif v_b.como = 'en_base' then
    v_ucomo   := 'en_base';
    v_umetros := v_b.metros;
    v_ulugar  := v_b.base_nombre;
  else
    v_ucomo   := 'contradice_gps';
    v_umetros := v_b.metros;
  end if;

  insert into public.devoluciones_tanque (
    id, fecha, cam, tanque, litros, motivo, nota, registrado_por,
    costo_litro_usd, costo_usd, costo_origen,
    foto_url, lat, lng, precision_gps, chofer, turno,
    ubicacion_como, ubicacion_metros, lugar_gps
  ) values (
    v_id, v_fecha, v_cam, v_tanque, v_lit,
    coalesce(nullif(btrim(p->>'motivo'), ''), 'traslado al tanque del galpón'),
    v_nota,
    coalesce(v_chofer, 'chofer_app'),
    v_cl, v_cusd, v_corigen,
    v_foto, v_lat, v_lng, v_prec, v_chofer, v_turno,
    v_ucomo, v_umetros, v_ulugar
  )
  on conflict (id) do update set
    litros           = excluded.litros,
    tanque           = excluded.tanque,
    nota             = excluded.nota,
    costo_litro_usd  = coalesce(excluded.costo_litro_usd, devoluciones_tanque.costo_litro_usd),
    costo_usd        = coalesce(excluded.costo_usd, devoluciones_tanque.costo_usd),
    costo_origen     = coalesce(excluded.costo_origen, devoluciones_tanque.costo_origen),
    foto_url         = coalesce(excluded.foto_url, devoluciones_tanque.foto_url),
    lat              = coalesce(excluded.lat, devoluciones_tanque.lat),
    lng              = coalesce(excluded.lng, devoluciones_tanque.lng),
    ubicacion_como   = coalesce(excluded.ubicacion_como, devoluciones_tanque.ubicacion_como),
    ubicacion_metros = coalesce(excluded.ubicacion_metros, devoluciones_tanque.ubicacion_metros),
    lugar_gps        = coalesce(excluded.lugar_gps, devoluciones_tanque.lugar_gps);

  return v_id;
end;
$function$;

revoke all on function public.chofer_devolucion_registrar(jsonb) from public;
grant execute on function public.chofer_devolucion_registrar(jsonb) to anon, authenticated, service_role;

-- ── 4. TOPE FÍSICO + ÍNDICES EN `trasvases_unidad` ─────────────────────────────
create index if not exists tu_orig_creado_idx on public.trasvases_unidad (cam_origen, created_at desc);
create index if not exists tu_dest_creado_idx on public.trasvases_unidad (cam_destino, created_at desc);

create or replace function public.chofer_trasvase_registrar(p jsonb)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id     text    := coalesce(nullif(btrim(p->>'id'), ''), '');
  v_fecha  date    := coalesce(nullif(p->>'fecha', '')::date, (now() at time zone 'America/Caracas')::date);
  v_orig   text    := upper(btrim(coalesce(p->>'cam_origen', '')));
  v_dest   text    := upper(btrim(coalesce(p->>'cam_destino', '')));
  v_lit    numeric := coalesce(nullif(p->>'litros', '')::numeric, 0);
  v_nota   text    := nullif(btrim(coalesce(p->>'nota', '')), '');
  v_chofer text    := nullif(btrim(coalesce(p->>'chofer', '')), '');
  v_turno  text    := nullif(btrim(coalesce(p->>'turno', '')), '');
  v_foto   text    := nullif(btrim(coalesce(p->>'foto_url', '')), '');
  v_cap    numeric;
  v_max_tr numeric;
  v_dup    text;
begin
  if v_id = '' or v_orig = '' or v_dest = '' then
    raise exception 'Faltan unidad de origen o destino.';
  end if;
  if v_orig = v_dest then
    raise exception 'La unidad de origen y destino no pueden ser la misma (%).', v_orig;
  end if;

  select capacidad_tanque_l into v_cap from public.unidad_config where cam = v_orig;
  v_max_tr := coalesce(nullif(v_cap, 0), 600);

  if v_lit <= 0 or v_lit > v_max_tr then
    raise exception 'Litros inválidos (% L). Del tanque de % no pueden salir más de % L.', v_lit, v_orig, v_max_tr;
  end if;

  select t.id into v_dup
    from public.trasvases_unidad t
   where t.cam_origen = v_orig and t.cam_destino = v_dest and t.litros = v_lit
     and t.id <> v_id
     and t.created_at > now() - interval '1 hour'
   order by t.created_at desc
   limit 1;
  if v_dup is not null then
    raise exception 'DUPLICADA: ese trasvase de % L (% → %) ya quedó registrado hace menos de una hora (%).', v_lit, v_orig, v_dest, v_dup;
  end if;

  insert into public.trasvases_unidad (
    id, fecha, cam_origen, cam_destino, litros, nota, registrado_por,
    foto_url, lat, lng, precision_gps, chofer, turno
  ) values (
    v_id, v_fecha, v_orig, v_dest, v_lit, v_nota,
    coalesce(v_chofer, 'chofer_app'),
    v_foto,
    nullif(p->>'lat', '')::double precision,
    nullif(p->>'lng', '')::double precision,
    nullif(p->>'precision_gps', '')::double precision,
    v_chofer,
    v_turno
  )
  on conflict (id) do update set
    litros   = excluded.litros,
    nota     = excluded.nota,
    foto_url = coalesce(excluded.foto_url, trasvases_unidad.foto_url),
    lat      = coalesce(excluded.lat, trasvases_unidad.lat),
    lng      = coalesce(excluded.lng, trasvases_unidad.lng);

  return v_id;
end;
$function$;

revoke all on function public.chofer_trasvase_registrar(jsonb) from public;
grant execute on function public.chofer_trasvase_registrar(jsonb) to anon, authenticated, service_role;

-- ── 5. RPC `chofer_combustible_hoy` (verdad en BD para `chofer.html`) ──────────
create or replace function public.chofer_combustible_hoy(
  p_cam   text,
  p_fecha date default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cam   text := upper(btrim(coalesce(p_cam, '')));
  v_fecha date := coalesce(p_fecha, (now() at time zone 'America/Caracas')::date);
  v_tc    numeric;
  v_items jsonb;
begin
  if v_cam = '' then
    return jsonb_build_object('ok', false, 'items', '[]'::jsonb);
  end if;

  select nullif(trim(valor), '')::numeric into v_tc
    from public.configuracion
   where clave = 'tanque_costo'
   limit 1;

  with todo as (
    select
      s.id,
      coalesce(s.hora, to_char(s.created_at at time zone 'America/Caracas', 'HH24:MI')) as hora,
      s.litros,
      s.tanque,
      'surtida'::text as op,
      true as entra_unidad,
      case
        when s.tanque = 'galpon_1' then '🛢️ Galpón 1 → Camión'
        when s.tanque = 'galpon_2' then '🛢️ Galpón 2 → Camión'
        else '⛽ Estación → Camión'
      end as lbl,
      s.created_at
    from public.surtidas s
    where s.cam = v_cam and s.fecha = v_fecha
    union all
    select
      d.id,
      to_char(d.created_at at time zone 'America/Caracas', 'HH24:MI') as hora,
      d.litros,
      d.tanque,
      'devolucion'::text as op,
      false as entra_unidad,
      case
        when d.tanque in ('tanque-galpon-2', 'galpon_2') then '↩️ Camión → Galpón 2'
        else '↩️ Camión → Galpón 1'
      end as lbl,
      d.created_at
    from public.devoluciones_tanque d
    where d.cam = v_cam and d.fecha = v_fecha
    union all
    select
      t.id,
      to_char(t.created_at at time zone 'America/Caracas', 'HH24:MI') as hora,
      t.litros,
      'trasvase'::text as tanque,
      'trasvase'::text as op,
      (t.cam_destino = v_cam) as entra_unidad,
      ('🔁 ' || t.cam_origen || ' → ' || t.cam_destino) as lbl,
      t.created_at
    from public.trasvases_unidad t
    where (t.cam_origen = v_cam or t.cam_destino = v_cam) and t.fecha = v_fecha
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'hora', hora,
    'litros', litros,
    'tanque', tanque,
    '_op', op,
    'entra_unidad', entra_unidad,
    '_lbl', lbl
  ) order by created_at desc), '[]'::jsonb)
  into v_items
  from todo;

  return jsonb_build_object(
    'ok', true,
    'tanque_costo', v_tc,
    'items', v_items
  );
end;
$function$;

revoke all on function public.chofer_combustible_hoy(text, date) from public;
grant execute on function public.chofer_combustible_hoy(text, date) to anon, authenticated, service_role;

commit;
