-- ═══════════════════════════════════════════════════════════════════════════════
-- FASE 1 — App del Chofer (PWA + APK Capacitor) · 2026-12-06
--
-- Incluye:
--   1. Surtido de combustible (4 operaciones con foto obligatoria + auditoría GPS silenciosa):
--      · Ajuste de `surtidas_ubicar_tg()` para respetar la elección explícita del chofer
--        y dejar el GPS como auditor (`contradice_gps` si no cuadra).
--      · Columnas opcionales de evidencia (foto_url, lat, lng, precision_gps, chofer, turno)
--        en `devoluciones_tanque` y `trasvases_unidad`.
--      · RPCs SECURITY DEFINER `chofer_devolucion_registrar` y `chofer_trasvase_registrar`.
--   2. Horómetro automático del camión (desde `gps_posiciones.ignicion` + `velocidad`):
--      · Tabla `horometro_base` (base calibrable por unidad + intervalo de servicio en horas).
--      · RPC `chofer_horometro_cam(p_cam, p_desde)` con tope anti-congelamiento (10 min)
--        y soporte de jornada nocturna (corte 05:00 VET).
--   3. Puntos Críticos / Denuncias IMAU:
--      · Tablas `imau_puntos_criticos` e `imau_sync_estado` (nunca mostrar 0 si falló el sync).
--      · RPCs `chofer_imau_puntos(p_parroquias)` y `chofer_imau_atender(p)`.
-- ═══════════════════════════════════════════════════════════════════════════════

begin;

-- ── 1A. AJUSTE DEL TRIGGER `surtidas_ubicar_tg` ────────────────────────────────
-- Respeta el tanque declarado explícitamente por el chofer (`estacion`, `galpon_1`, `galpon_2`)
-- y usa el GPS como auditor silencioso sin sobreescribir el origen.
create or replace function public.surtidas_ubicar_tg()
returns trigger
language plpgsql
as $function$
declare
  u record;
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
  new.ubicacion_como   := u.como;
  new.ubicacion_metros := u.metros;

  if u.como in ('sin_sitios', 'sin_gps') then
    return new;
  end if;

  if u.estacion is not null then
    new.lugar_gps := u.estacion;
    -- Si declaró galpón pero el GPS lo ubica dentro de una estación, marcar contradicción
    if new.tanque in ('galpon_1', 'galpon_2') then
      new.ubicacion_como := 'contradice_gps';
    end if;
  else
    new.lugar_gps := null;
    -- Si declaró estación pero el GPS lo ubica fuera de todas las estaciones conocidas,
    -- se deja `ubicacion_como` tal como lo evaluó `surtida_ubicar` (ej. 'fuera') sin pisar `tanque`.
  end if;

  return new;
end;
$function$;

-- ── 1B. COLUMNAS DE EVIDENCIA EN `devoluciones_tanque` Y `trasvases_unidad` ────
alter table public.devoluciones_tanque
  add column if not exists foto_url      text,
  add column if not exists lat           double precision,
  add column if not exists lng           double precision,
  add column if not exists precision_gps double precision,
  add column if not exists chofer        text,
  add column if not exists turno         text;

alter table public.trasvases_unidad
  add column if not exists foto_url      text,
  add column if not exists lat           double precision,
  add column if not exists lng           double precision,
  add column if not exists precision_gps double precision,
  add column if not exists chofer        text,
  add column if not exists turno         text;

-- ── 1C. RPC `chofer_devolucion_registrar` (Camión → Tanque Galpón) ─────────────
create or replace function public.chofer_devolucion_registrar(p jsonb)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id     text    := coalesce(nullif(btrim(p->>'id'), ''), '');
  v_fecha  date    := coalesce(nullif(p->>'fecha', '')::date, (now() at time zone 'America/Caracas')::date);
  v_cam    text    := upper(btrim(coalesce(p->>'cam', '')));
  v_tanque text    := btrim(coalesce(p->>'tanque', ''));
  v_lit    numeric := coalesce(nullif(p->>'litros', '')::numeric, 0);
  v_nota   text    := nullif(btrim(coalesce(p->>'nota', '')), '');
  v_chofer text    := nullif(btrim(coalesce(p->>'chofer', '')), '');
  v_turno  text    := nullif(btrim(coalesce(p->>'turno', '')), '');
  v_foto   text    := nullif(btrim(coalesce(p->>'foto_url', '')), '');
  v_dup    text;
begin
  if v_id = '' or v_cam = '' or v_tanque = '' then
    raise exception 'Faltan datos obligatorios (unidad o tanque destino).';
  end if;
  if v_lit <= 0 or v_lit > 2000 then
    raise exception 'Litros inválidos (% L). Revise el monto.', v_lit;
  end if;
  if v_tanque not in ('tanque-galpon-1', 'tanque-galpon-2', 'galpon_1', 'galpon_2') then
    raise exception 'Tanque destino inválido (%).', v_tanque;
  end if;
  -- Normalizar al formato usado por `devoluciones_tanque` en oficina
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

  insert into public.devoluciones_tanque (
    id, fecha, cam, tanque, litros, motivo, nota, registrado_por,
    foto_url, lat, lng, precision_gps, chofer, turno
  ) values (
    v_id, v_fecha, v_cam, v_tanque, v_lit,
    coalesce(nullif(btrim(p->>'motivo'), ''), 'chofer_app'),
    v_nota,
    coalesce(v_chofer, 'chofer_app'),
    v_foto,
    nullif(p->>'lat', '')::double precision,
    nullif(p->>'lng', '')::double precision,
    nullif(p->>'precision_gps', '')::double precision,
    v_chofer,
    v_turno
  )
  on conflict (id) do update set
    litros = excluded.litros,
    tanque = excluded.tanque,
    nota = excluded.nota,
    foto_url = coalesce(excluded.foto_url, devoluciones_tanque.foto_url),
    lat = coalesce(excluded.lat, devoluciones_tanque.lat),
    lng = coalesce(excluded.lng, devoluciones_tanque.lng);

  return v_id;
end;
$function$;

revoke all on function public.chofer_devolucion_registrar(jsonb) from public;
grant execute on function public.chofer_devolucion_registrar(jsonb) to anon, authenticated, service_role;

-- ── 1D. RPC `chofer_trasvase_registrar` (Camión → Camión) ──────────────────────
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
  v_dup    text;
begin
  if v_id = '' or v_orig = '' or v_dest = '' then
    raise exception 'Faltan unidad de origen o destino.';
  end if;
  if v_orig = v_dest then
    raise exception 'La unidad de origen y destino no pueden ser la misma (%).', v_orig;
  end if;
  if v_lit <= 0 or v_lit > 2000 then
    raise exception 'Litros inválidos (% L). Revise el monto.', v_lit;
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
    litros = excluded.litros,
    nota = excluded.nota,
    foto_url = coalesce(excluded.foto_url, trasvases_unidad.foto_url),
    lat = coalesce(excluded.lat, trasvases_unidad.lat),
    lng = coalesce(excluded.lng, trasvases_unidad.lng);

  return v_id;
end;
$function$;

revoke all on function public.chofer_trasvase_registrar(jsonb) from public;
grant execute on function public.chofer_trasvase_registrar(jsonb) to anon, authenticated, service_role;

-- ── 2. HORÓMETRO AUTOMÁTICO (desde `gps_posiciones.ignicion`) ──────────────────
create table if not exists public.horometro_base (
  cam            text primary key,
  horas_base     numeric not null default 0 check (horas_base >= 0),
  fecha_base     timestamptz not null default now(),
  service_cada_h numeric not null default 250 check (service_cada_h > 0),
  ult_service_h  numeric not null default 0 check (ult_service_h >= 0),
  updated_by     text,
  updated_at     timestamptz not null default now()
);

alter table public.horometro_base enable row level security;
drop policy if exists hb_sel on public.horometro_base;
drop policy if exists hb_all on public.horometro_base;
create policy hb_sel on public.horometro_base for select using (true);
create policy hb_all on public.horometro_base for all
  using ((app_rol() = any (array['operativo','mecanico','admin','superadmin'])) and (not app_solo_lectura()))
  with check ((app_rol() = any (array['operativo','mecanico','admin','superadmin'])) and (not app_solo_lectura()));
grant select, insert, update on public.horometro_base to authenticated, service_role;
revoke all on public.horometro_base from anon;

create or replace function public.chofer_horometro_cam(
  p_cam   text,
  p_desde timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cam         text := upper(btrim(coalesce(p_cam, '')));
  v_now_ve      timestamp := (now() at time zone 'America/Caracas');
  v_jornada_ini timestamptz;
  v_desde       timestamptz;
  v_seg_on      numeric := 0;
  v_seg_marcha  numeric := 0;
  v_seg_ralenti numeric := 0;
  v_ult         record;
  v_base        record;
  v_seg_acum    numeric := 0;
  v_horas_acum  numeric := 0;
  v_faltan_srv  numeric := null;
begin
  if v_cam = '' then
    return jsonb_build_object('ok', false, 'error', 'Unidad requerida');
  end if;

  -- Jornada operativa con corte a las 05:00 VET (soporta turnos nocturnos sin cortar a medianoche)
  if extract(hour from v_now_ve) < 5 then
    v_jornada_ini := ((v_now_ve::date - interval '1 day') + time '05:00:00') at time zone 'America/Caracas';
  else
    v_jornada_ini := (v_now_ve::date + time '05:00:00') at time zone 'America/Caracas';
  end if;
  v_desde := coalesce(p_desde, v_jornada_ini);

  -- Suma de intervalos consecutivos con `ignicion = true`, tope 600s (10 min) para no inflar
  -- horas si se congela el reporte GPS o se pierde señal.
  with pts as (
    select
      ts,
      ignicion,
      coalesce(velocidad, 0) as vel,
      lag(ts) over (order by ts) as prev_ts,
      lag(ignicion) over (order by ts) as prev_ig,
      lag(coalesce(velocidad, 0)) over (order by ts) as prev_vel
    from public.gps_posiciones
    where cam = v_cam
      and ts >= v_desde
    order by ts
  ),
  tramos as (
    select
      least(greatest(extract(epoch from (ts - prev_ts)), 0), 600) as dt,
      (prev_ig is true and ignicion is true) as ambos_on,
      (greatest(vel, prev_vel) > 3) as en_marcha
    from pts
    where prev_ts is not null
  )
  select
    coalesce(sum(case when ambos_on then dt else 0 end), 0),
    coalesce(sum(case when ambos_on and en_marcha then dt else 0 end), 0),
    coalesce(sum(case when ambos_on and not en_marcha then dt else 0 end), 0)
  into v_seg_on, v_seg_marcha, v_seg_ralenti
  from tramos;

  -- Último reporte real del camión
  select ts, lat, lon, velocidad, ignicion, ubicacion
    into v_ult
    from public.gps_posiciones
   where cam = v_cam
   order by ts desc
   limit 1;

  -- Base acumulada calibrable (si existe)
  select * into v_base from public.horometro_base where cam = v_cam;
  if found then
    with pts_b as (
      select ts, ignicion, lag(ts) over (order by ts) as prev_ts, lag(ignicion) over (order by ts) as prev_ig
      from public.gps_posiciones
      where cam = v_cam and ts >= v_base.fecha_base
      order by ts
    )
    select coalesce(sum(least(greatest(extract(epoch from (ts - prev_ts)), 0), 600)), 0)
      into v_seg_acum
      from pts_b
     where prev_ts is not null and prev_ig is true and ignicion is true;

    v_horas_acum := round((v_base.horas_base + (v_seg_acum / 3600.0))::numeric, 1);
    v_faltan_srv := round(((v_base.ult_service_h + v_base.service_cada_h) - v_horas_acum)::numeric, 1);
  else
    v_horas_acum := round((v_seg_on / 3600.0)::numeric, 1);
  end if;

  return jsonb_build_object(
    'ok', true,
    'cam', v_cam,
    'desde', v_desde,
    'horas_encendido', round((v_seg_on / 3600.0)::numeric, 2),
    'min_encendido', round((v_seg_on / 60.0)::numeric, 0),
    'horas_marcha', round((v_seg_marcha / 3600.0)::numeric, 2),
    'min_marcha', round((v_seg_marcha / 60.0)::numeric, 0),
    'horas_ralenti', round((v_seg_ralenti / 3600.0)::numeric, 2),
    'min_ralenti', round((v_seg_ralenti / 60.0)::numeric, 0),
    'horas_acumuladas', v_horas_acum,
    'horas_para_servicio', v_faltan_srv,
    'ultimo_ts', v_ult.ts,
    'antiguedad_seg', case when v_ult.ts is not null then round(extract(epoch from (now() - v_ult.ts))) else null end,
    'ignicion_actual', v_ult.ignicion,
    'velocidad_actual', v_ult.velocidad,
    'lat', v_ult.lat,
    'lng', v_ult.lon,
    'ubicacion', v_ult.ubicacion
  );
end;
$function$;

revoke all on function public.chofer_horometro_cam(text, timestamptz) from public;
grant execute on function public.chofer_horometro_cam(text, timestamptz) to anon, authenticated, service_role;

-- ── 3. PUNTOS CRÍTICOS / DENUNCIAS IMAU ────────────────────────────────────────
create table if not exists public.imau_puntos_criticos (
  id                text primary key,
  imau_id           text not null,
  parroquia_slug    text not null,
  parroquia_nombre  text not null,
  lat               double precision not null,
  lng               double precision not null,
  foto_url          text,
  reportado_por     text,
  fecha_reporte_txt text,
  dias_antiguedad   integer not null default 0,
  nivel             integer not null default 0, -- 0=hoy, 1=1-2d, 2=3+d
  estado            text not null default 'pendiente', -- pendiente | resuelto_imau | atendido_betangar
  url_imau          text,
  atendido_por      text,
  atendido_cam      text,
  atendido_at       timestamptz,
  atendido_foto_url text,
  atendido_lat      double precision,
  atendido_lng      double precision,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists imau_pc_parr_est_idx on public.imau_puntos_criticos (parroquia_slug, estado);

create table if not exists public.imau_sync_estado (
  parroquia_slug    text primary key,
  parroquia_nombre  text not null,
  ok                boolean not null default false,
  puntos_pendientes integer not null default 0,
  ultimo_sync       timestamptz not null default now(),
  error_msg         text
);

alter table public.imau_puntos_criticos enable row level security;
alter table public.imau_sync_estado     enable row level security;

drop policy if exists imau_pc_sel on public.imau_puntos_criticos;
create policy imau_pc_sel on public.imau_puntos_criticos for select using (true);
drop policy if exists imau_sync_sel on public.imau_sync_estado;
create policy imau_sync_sel on public.imau_sync_estado for select using (true);

grant select on public.imau_puntos_criticos to anon, authenticated;
grant select on public.imau_sync_estado     to anon, authenticated;
grant all on public.imau_puntos_criticos to service_role;
grant all on public.imau_sync_estado     to service_role;

create or replace function public.chofer_imau_atender(p jsonb)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id text := btrim(coalesce(p->>'id', ''));
begin
  if v_id = '' then
    raise exception 'Falta id del punto crítico.';
  end if;
  update public.imau_puntos_criticos
     set estado            = 'atendido_betangar',
         atendido_por      = nullif(btrim(coalesce(p->>'chofer', '')), ''),
         atendido_cam      = upper(nullif(btrim(coalesce(p->>'cam', '')), '')),
         atendido_at       = now(),
         atendido_foto_url = nullif(btrim(coalesce(p->>'foto_url', '')), ''),
         atendido_lat      = nullif(p->>'lat', '')::double precision,
         atendido_lng      = nullif(p->>'lng', '')::double precision,
         updated_at        = now()
   where id = v_id;
  return v_id;
end;
$function$;

revoke all on function public.chofer_imau_atender(jsonb) from public;
grant execute on function public.chofer_imau_atender(jsonb) to anon, authenticated, service_role;

commit;
