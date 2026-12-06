-- ═══════════════════════════════════════════════════════════════════════════════
-- FASE 2 — App del Chofer + Oficina (Rutas, Trasvases Confirmados, Respaldo GPS,
--          Horómetro de Flota y Parroquias Dinámicas IMAU) · 2026-12-06
-- ═══════════════════════════════════════════════════════════════════════════════

begin;

-- ── 1. MARCAR LAS 5 PARROQUIAS BASE DEL CRONOGRAMA ACTUAL COMO `es_nuestra` ────
update public.parroquias
   set es_nuestra = true
 where nombre in (
   'Parroquia Olegario Villalobos',
   'Parroquia Santa Lucía',
   'Parroquia Caracciolo Parra Pérez',
   'Parroquia Cacique Mara',
   'Parroquia Cristo de Aranza'
 );

-- ── 2. HELPER DE SLUG IMAU PARA LAS 18 PARROQUIAS DE MARACAIBO ─────────────────
create or replace function public.parroquia_a_imau_slug(p_nombre text)
returns text
language sql
immutable
as $function$
  select case
    when p_nombre ilike '%Olegario%'    then 'olegariovillalobos'
    when p_nombre ilike '%Santa Luc%'   then 'santalucia'
    when p_nombre ilike '%Caracciolo%'  then 'caraccioloparra'
    when p_nombre ilike '%Cacique%'     then 'caciquemara'
    when p_nombre ilike '%Cristo%'      then 'cristodearanza'
    when p_nombre ilike '%Venancio%'    then 'venanciopulgar'
    when p_nombre ilike '%Idelfonso%'   then 'idelfonsovasquez'
    when p_nombre ilike '%Eugenio%'     then 'franciscoeugeniobustamante'
    when p_nombre ilike '%Borjas%'      then 'antonioborjasromero'
    when p_nombre ilike '%San Isidro%'  then 'sanisidro'
    when p_nombre ilike '%Coquivacoa%'  then 'coquivacoa'
    when p_nombre ilike '%Juana%'       then 'juanadeavila'
    when p_nombre ilike '%Chiquinquir%' then 'chiquinquira'
    when p_nombre ilike '%Bolívar%' or p_nombre ilike '%Bolivar%' then 'bolivar'
    when p_nombre ilike '%Cecilio%'     then 'cecilioacosta'
    when p_nombre ilike '%Dagnino%'     then 'manueldagnino'
    when p_nombre ilike '%Hurtado%'     then 'luishurtadohiguera'
    when p_nombre ilike '%Leoni%'       then 'raulleoni'
    else regexp_replace(lower(translate(coalesce(p_nombre,''), 'áéíóúÁÉÍÓÚñÑ', 'aeiouaeiounn')), '[^a-z0-9]', '', 'g')
  end;
$function$;

-- ── 3. TABLA `asignacion_parroquia_turno` (asignación rápida día/noche/domingo) ─
create table if not exists public.asignacion_parroquia_turno (
  fecha            date not null,
  turno            text not null default 'diurno' check (turno in ('diurno', 'nocturno')),
  cam              text not null,
  parroquia_nombre text not null,
  parroquia_slug   text not null,
  zona             smallint,
  asignado_por     text,
  updated_at       timestamptz not null default now(),
  primary key (fecha, turno, cam)
);

create index if not exists apt_fecha_idx on public.asignacion_parroquia_turno (fecha, turno);

alter table public.asignacion_parroquia_turno enable row level security;
drop policy if exists apt_sel on public.asignacion_parroquia_turno;
drop policy if exists apt_all on public.asignacion_parroquia_turno;
create policy apt_sel on public.asignacion_parroquia_turno for select using (true);
create policy apt_all on public.asignacion_parroquia_turno for all
  using ((app_rol() = any (array['operativo','admin','superadmin'])) and (not app_solo_lectura()))
  with check ((app_rol() = any (array['operativo','admin','superadmin'])) and (not app_solo_lectura()));

grant select on public.asignacion_parroquia_turno to anon, authenticated;
grant insert, update, delete on public.asignacion_parroquia_turno to authenticated, service_role;

-- Devuelve las parroquias extra asignadas hoy/ayer para que `imau-sync` las sincronice solas
create or replace function public.parroquias_activas_imau_hoy()
returns jsonb
language sql
security definer
set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(distinct jsonb_build_object(
    'slug', parroquia_slug,
    'nombre', regexp_replace(parroquia_nombre, '^Parroquia\s+', '', 'i')
  )), '[]'::jsonb)
  from public.asignacion_parroquia_turno
  where fecha >= ((now() at time zone 'America/Caracas')::date - 1);
$function$;

revoke all on function public.parroquias_activas_imau_hoy() from public;
grant execute on function public.parroquias_activas_imau_hoy() to anon, authenticated, service_role;

-- ── 4. RESPALDO GPS MÓVIL (`gps_posiciones_movil`) ─────────────────────────────
-- Separado de `gps_posiciones` (hardware Foresight) para jamás mezclar ni ensuciar
-- auditorías de hardware, pero dar vista viva y rastro a unidades sin señal (B011/B012).
create table if not exists public.gps_posiciones_movil (
  id          bigserial primary key,
  cam         text not null,
  ts          timestamptz not null default now(),
  lat         double precision not null,
  lon         double precision not null,
  velocidad   numeric,
  precision_m double precision,
  chofer      text,
  turno       text
);

create index if not exists gpm_cam_ts_idx on public.gps_posiciones_movil (cam, ts desc);

alter table public.gps_posiciones_movil enable row level security;
drop policy if exists gpm_sel on public.gps_posiciones_movil;
create policy gpm_sel on public.gps_posiciones_movil for select using (true);
grant select on public.gps_posiciones_movil to authenticated, service_role;
revoke all on public.gps_posiciones_movil from anon;

create or replace function public.chofer_gps_movil_guardar(p jsonb)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cam  text := upper(btrim(coalesce(p->>'cam', '')));
  v_lat  double precision := nullif(p->>'lat', '')::double precision;
  v_lon  double precision := nullif(p->>'lng', '')::double precision;
  v_vel  numeric := nullif(p->>'velocidad', '')::numeric;
  v_prec double precision := nullif(p->>'precision_gps', '')::double precision;
  v_ult  timestamptz;
begin
  if v_cam = '' or v_lat is null or v_lon is null then
    return false;
  end if;
  -- Evitar inundación: máximo 1 punto cada 15 segundos por unidad
  select max(ts) into v_ult from public.gps_posiciones_movil where cam = v_cam;
  if v_ult is not null and v_ult > now() - interval '15 seconds' then
    return false;
  end if;

  insert into public.gps_posiciones_movil (cam, ts, lat, lon, velocidad, precision_m, chofer, turno)
  values (
    v_cam, now(), v_lat, v_lon,
    case when v_vel is not null and v_vel >= 0 then round(v_vel, 1) else null end,
    v_prec,
    nullif(btrim(coalesce(p->>'chofer', '')), ''),
    coalesce(nullif(btrim(p->>'turno'), ''), 'diurno')
  );
  return true;
end;
$function$;

revoke all on function public.chofer_gps_movil_guardar(jsonb) from public;
grant execute on function public.chofer_gps_movil_guardar(jsonb) to anon, authenticated, service_role;

-- ── 5. CONFIRMACIÓN CRUZADA EN TRASVASES (`trasvases_unidad`) ──────────────────
alter table public.trasvases_unidad
  add column if not exists registrado_cam    text,
  add column if not exists confirmado_estado text not null default 'confirmado',
  add column if not exists confirmado_por    text,
  add column if not exists confirmado_at     timestamptz,
  add column if not exists confirmado_nota   text;

-- Actualizar `chofer_trasvase_registrar` para guardar `registrado_cam` y nacer `pendiente`
create or replace function public.chofer_trasvase_registrar(p jsonb)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id     text    := coalesce(nullif(btrim(p->>'id'), ''), '');
  v_fecha  date    := coalesce(nullif(p->>'fecha', '')::date, (now() at time zone 'America/Caracas')::date);
  v_regcam text    := upper(btrim(coalesce(p->>'cam', '')));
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
    foto_url, lat, lng, precision_gps, chofer, turno,
    registrado_cam, confirmado_estado
  ) values (
    v_id, v_fecha, v_orig, v_dest, v_lit, v_nota,
    coalesce(v_chofer, 'chofer_app'),
    v_foto,
    nullif(p->>'lat', '')::double precision,
    nullif(p->>'lng', '')::double precision,
    nullif(p->>'precision_gps', '')::double precision,
    v_chofer,
    v_turno,
    coalesce(nullif(v_regcam, ''), v_orig),
    'pendiente'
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

-- Devuelve los trasvases pendientes que OTRA unidad declaró involucrando a `p_cam` (últimas 48 h)
create or replace function public.chofer_trasvases_pendientes(p_cam text)
returns jsonb
language sql
security definer
set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'fecha', t.fecha,
    'cam_origen', t.cam_origen,
    'cam_destino', t.cam_destino,
    'litros', t.litros,
    'chofer_declaro', t.chofer,
    'registrado_cam', t.registrado_cam,
    'nota', t.nota,
    'foto_url', t.foto_url,
    'hora', to_char(t.created_at at time zone 'America/Caracas', 'HH24:MI')
  ) order by t.created_at desc), '[]'::jsonb)
  from public.trasvases_unidad t
  where (t.cam_origen = upper(btrim(p_cam)) or t.cam_destino = upper(btrim(p_cam)))
    and coalesce(t.registrado_cam, '') <> upper(btrim(p_cam))
    and t.confirmado_estado = 'pendiente'
    and t.created_at >= now() - interval '48 hours';
$function$;

revoke all on function public.chofer_trasvases_pendientes(text) from public;
grant execute on function public.chofer_trasvases_pendientes(text) to anon, authenticated, service_role;

create or replace function public.chofer_trasvase_confirmar(p jsonb)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id     text := btrim(coalesce(p->>'id', ''));
  v_accion text := lower(btrim(coalesce(p->>'estado', 'confirmado')));
begin
  if v_id = '' then raise exception 'Falta id del trasvase.'; end if;
  if v_accion not in ('confirmado', 'observado') then
    raise exception 'Estado inválido (%).', v_accion;
  end if;
  update public.trasvases_unidad
     set confirmado_estado = v_accion,
         confirmado_por    = nullif(btrim(coalesce(p->>'chofer', '')), ''),
         confirmado_at     = now(),
         confirmado_nota   = nullif(btrim(coalesce(p->>'nota', '')), '')
   where id = v_id;
  return v_id;
end;
$function$;

revoke all on function public.chofer_trasvase_confirmar(jsonb) from public;
grant execute on function public.chofer_trasvase_confirmar(jsonb) to anon, authenticated, service_role;

-- ── 6. RPC `chofer_ruta_del_turno` (Mapa de Cabina: parroquia, calles, rastro e IMAU) ─
create or replace function public.chofer_ruta_del_turno(
  p_cam   text,
  p_fecha date default null,
  p_turno text default 'diurno'
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cam         text := upper(btrim(coalesce(p_cam, '')));
  v_now_ve      timestamp := (now() at time zone 'America/Caracas');
  v_fecha       date;
  v_turno       text := coalesce(nullif(btrim(p_turno), ''), 'diurno');
  v_dow         int;
  v_asig        record;
  v_parr_nombre text := null;
  v_parr_slug   text := null;
  v_zona        smallint := null;
  v_fuente_asig text := 'cronograma';
  v_num_cam     int;
  v_desde_ts    timestamptz;
  v_parroquias  jsonb := '[]'::jsonb;
  v_calles      jsonb := '[]'::jsonb;
  v_rastro      jsonb := '[]'::jsonb;
  v_puntos_imau jsonb := '[]'::jsonb;
  v_sync_imau   jsonb := '[]'::jsonb;
  v_usa_movil   boolean := false;
  v_ult_hw      timestamptz;
begin
  if v_cam = '' then
    return jsonb_build_object('ok', false, 'error', 'Unidad requerida');
  end if;

  if p_fecha is not null then
    v_fecha := p_fecha;
  elsif extract(hour from v_now_ve) < 5 then
    v_fecha := (v_now_ve::date - 1);
  else
    v_fecha := v_now_ve::date;
  end if;

  -- 1) Buscar asignación explícita de oficina para este día y turno
  select * into v_asig
    from public.asignacion_parroquia_turno
   where fecha = v_fecha and turno = v_turno and cam = v_cam
   limit 1;

  if found then
    v_parr_nombre := v_asig.parroquia_nombre;
    v_parr_slug   := v_asig.parroquia_slug;
    v_zona        := v_asig.zona;
    v_fuente_asig := 'oficina';
  elsif v_turno = 'diurno' then
    v_dow := extract(isodow from v_fecha)::int; -- 1=Lun .. 7=Dom
    v_num_cam := coalesce(nullif(regexp_replace(v_cam, '\D', '', 'g'), '')::int, 1);

    if v_dow in (1, 4) then
      -- Lunes y Jueves: Olegario Villalobos (8) + Santa Lucía (4)
      select za.parroquia, za.zona into v_parr_nombre, v_zona
        from public.zona_asignacion za
       where za.cam = v_cam and za.hasta is null
         and za.parroquia in ('Parroquia Olegario Villalobos', 'Parroquia Santa Lucía')
       order by za.creado desc limit 1;
      if v_parr_nombre is null then
        v_parr_nombre := case when v_num_cam <= 8 then 'Parroquia Olegario Villalobos' else 'Parroquia Santa Lucía' end;
      end if;
      v_parr_slug := public.parroquia_a_imau_slug(v_parr_nombre);
    elsif v_dow in (2, 5) then
      -- Martes y Viernes: Caracciolo Parra Pérez (7) + Cacique Mara (5)
      select za.parroquia, za.zona into v_parr_nombre, v_zona
        from public.zona_asignacion za
       where za.cam = v_cam and za.hasta is null
         and za.parroquia in ('Parroquia Caracciolo Parra Pérez', 'Parroquia Cacique Mara')
       order by za.creado desc limit 1;
      if v_parr_nombre is null then
        v_parr_nombre := case when v_num_cam <= 7 then 'Parroquia Caracciolo Parra Pérez' else 'Parroquia Cacique Mara' end;
      end if;
      v_parr_slug := public.parroquia_a_imau_slug(v_parr_nombre);
    elsif v_dow in (3, 6) then
      -- Miércoles y Sábado: Cristo de Aranza completo (12 camiones)
      v_parr_nombre := 'Parroquia Cristo de Aranza';
      v_parr_slug   := 'cristodearanza';
    else
      -- Domingo sin asignación cargada aún: discreción de la Alcaldía
      v_fuente_asig := 'discrecion';
    end if;
  else
    -- Turno nocturno sin asignación cargada aún: discreción de la Alcaldía
    v_fuente_asig := 'discrecion';
  end if;

  -- 2) Cargar polígono(s) de parroquia
  if v_parr_nombre is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'nombre', p.nombre,
      'slug', public.parroquia_a_imau_slug(p.nombre),
      'poligono', coalesce(p.poligono_oficial, p.poligono)
    )), '[]'::jsonb)
    into v_parroquias
    from public.parroquias p
    where p.nombre = v_parr_nombre;

    -- Calles de la zona (si tiene zona asignada o todas las de la parroquia hasta 400 tramos)
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', zc.id,
      'zona', zc.zona,
      'nombre', coalesce(zc.nombre, 'Tramo ' || zc.id),
      'geom', zc.geom
    ) order by zc.orden nulls last, zc.id), '[]'::jsonb)
    into v_calles
    from (
      select id, zona, nombre, geom, orden
      from public.zona_calles
      where parroquia = v_parr_nombre
        and (v_zona is null or zona = v_zona)
      limit 450
    ) zc;
  end if;

  -- 3) Ventana temporal del rastro GPS de este turno
  if v_turno = 'nocturno' then
    v_desde_ts := (v_fecha + time '17:00:00') at time zone 'America/Caracas';
  else
    v_desde_ts := (v_fecha + time '05:00:00') at time zone 'America/Caracas';
  end if;

  select max(ts) into v_ult_hw from public.gps_posiciones where cam = v_cam and ts >= v_desde_ts;
  if v_ult_hw is null or v_ult_hw < now() - interval '15 minutes' then
    v_usa_movil := true;
  end if;

  with pts_union as (
    select ts, lat, lon, coalesce(velocidad, 0) as vel, 'camion'::text as fuente
      from public.gps_posiciones
     where cam = v_cam and ts >= v_desde_ts
    union all
    select ts, lat, lon, coalesce(velocidad, 0) as vel, 'telefono'::text as fuente
      from public.gps_posiciones_movil
     where v_usa_movil and cam = v_cam and ts >= v_desde_ts
  )
  select coalesce(jsonb_agg(jsonb_build_array(
    round(lat::numeric, 6),
    round(lon::numeric, 6),
    round(vel::numeric, 1),
    extract(epoch from ts)::bigint,
    fuente
  ) order by ts), '[]'::jsonb)
  into v_rastro
  from pts_union;

  -- 4) Puntos críticos IMAU + salud del conector
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ic.id,
    'imau_id', ic.imau_id,
    'parroquia_slug', ic.parroquia_slug,
    'parroquia_nombre', ic.parroquia_nombre,
    'lat', ic.lat,
    'lng', ic.lng,
    'foto_url', ic.foto_url,
    'reportado_por', ic.reportado_por,
    'fecha_reporte_txt', ic.fecha_reporte_txt,
    'dias_antiguedad', ic.dias_antiguedad,
    'nivel', ic.nivel,
    'estado', ic.estado,
    'url_imau', ic.url_imau
  ) order by ic.nivel desc, ic.dias_antiguedad desc), '[]'::jsonb)
  into v_puntos_imau
  from public.imau_puntos_criticos ic
  where ic.estado in ('pendiente', 'atendido_betangar')
    and (v_parr_slug is null or ic.parroquia_slug = v_parr_slug);

  select coalesce(jsonb_agg(jsonb_build_object(
    'slug', se.parroquia_slug,
    'nombre', se.parroquia_nombre,
    'ok', se.ok,
    'pendientes', se.puntos_pendientes,
    'ultimo_sync', se.ultimo_sync,
    'age_min', round(extract(epoch from (now() - se.ultimo_sync)) / 60.0),
    'error_msg', se.error_msg
  )), '[]'::jsonb)
  into v_sync_imau
  from public.imau_sync_estado se
  where (v_parr_slug is null or se.parroquia_slug = v_parr_slug);

  return jsonb_build_object(
    'ok', true,
    'cam', v_cam,
    'fecha', v_fecha,
    'turno', v_turno,
    'fuente_asignacion', v_fuente_asig,
    'parroquia_nombre', v_parr_nombre,
    'parroquia_slug', v_parr_slug,
    'zona', v_zona,
    'usa_respaldo_movil', v_usa_movil,
    'parroquias', v_parroquias,
    'calles_zona', v_calles,
    'rastro', v_rastro,
    'puntos_imau', v_puntos_imau,
    'sync_imau', v_sync_imau
  );
end;
$function$;

revoke all on function public.chofer_ruta_del_turno(text, date, text) from public;
grant execute on function public.chofer_ruta_del_turno(text, date, text) to anon, authenticated, service_role;

-- ── 7. RPC `oficina_horometro_flota` (para Km/Servicio en `app.js`) ────────────
create or replace function public.oficina_horometro_flota()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_now_ve      timestamp := (now() at time zone 'America/Caracas');
  v_jornada_ini timestamptz;
  v_res         jsonb;
begin
  if extract(hour from v_now_ve) < 5 then
    v_jornada_ini := ((v_now_ve::date - interval '1 day') + time '05:00:00') at time zone 'America/Caracas';
  else
    v_jornada_ini := (v_now_ve::date + time '05:00:00') at time zone 'America/Caracas';
  end if;

  with cams as (
    select distinct cam from public.km_data where cam is not null
    union
    select distinct cam from public.gps_equipos where cam is not null
  ),
  hoy_calc as (
    select
      cam,
      sum(case when prev_ig is true and ignicion is true then least(greatest(extract(epoch from (ts - prev_ts)), 0), 600) else 0 end) / 3600.0 as h_hoy
    from (
      select cam, ts, ignicion,
             lag(ts) over (partition by cam order by ts) as prev_ts,
             lag(ignicion) over (partition by cam order by ts) as prev_ig
      from public.gps_posiciones
      where ts >= v_jornada_ini
    ) q
    where prev_ts is not null
    group by cam
  ),
  acum_calc as (
    select
      hb.cam,
      hb.horas_base,
      hb.fecha_base,
      hb.service_cada_h,
      hb.ult_service_h,
      coalesce((
        select sum(least(greatest(extract(epoch from (ts - prev_ts)), 0), 600)) / 3600.0
        from (
          select ts, ignicion,
                 lag(ts) over (order by ts) as prev_ts,
                 lag(ignicion) over (order by ts) as prev_ig
          from public.gps_posiciones gp
          where gp.cam = hb.cam and gp.ts >= hb.fecha_base
        ) s
        where prev_ts is not null and prev_ig is true and ignicion is true
      ), 0) as delta_h
    from public.horometro_base hb
  ),
  ult_gps as (
    select distinct on (cam) cam, ts, ignicion, velocidad
    from public.gps_posiciones
    order by cam, ts desc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'cam', c.cam,
    'horas_hoy', round(coalesce(hc.h_hoy, 0)::numeric, 2),
    'horas_acumuladas', round((coalesce(ac.horas_base, 0) + coalesce(ac.delta_h, coalesce(hc.h_hoy, 0)))::numeric, 1),
    'tiene_base', (ac.cam is not null),
    'service_cada_h', coalesce(ac.service_cada_h, 250),
    'ult_service_h', coalesce(ac.ult_service_h, 0),
    'horas_para_servicio', round(((coalesce(ac.ult_service_h, 0) + coalesce(ac.service_cada_h, 250)) - (coalesce(ac.horas_base, 0) + coalesce(ac.delta_h, coalesce(hc.h_hoy, 0))))::numeric, 1),
    'ultimo_ts', ug.ts,
    'ignicion_actual', ug.ignicion
  ) order by c.cam), '[]'::jsonb)
  into v_res
  from cams c
  left join hoy_calc hc on hc.cam = c.cam
  left join acum_calc ac on ac.cam = c.cam
  left join ult_gps ug on ug.cam = c.cam;

  return v_res;
end;
$function$;

revoke all on function public.oficina_horometro_flota() from public;
grant execute on function public.oficina_horometro_flota() to authenticated, service_role;

commit;
