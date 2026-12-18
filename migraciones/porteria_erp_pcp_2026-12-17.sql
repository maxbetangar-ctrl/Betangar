-- ══════════════════════════════════════════════════════════════════════════════
-- PORTERÍA / PCP INTELIGENTE CONECTADA AL ERP — Migración 2026-12-17
-- 100% retrocompatible: columnas nuevas opcionales (NULL por omisión), índices
-- de alta densidad y RPC mínima de proveedores sin exponer datos bancarios/RIF.
-- ══════════════════════════════════════════════════════════════════════════════

alter table public.porteria
  add column if not exists categoria       text,
  add column if not exists entidad_tipo    text,
  add column if not exists empresa_ext     text,
  add column if not exists placa_ext       text,
  add column if not exists ref_doc         text,
  add column if not exists ciclo_abierto   boolean,
  add column if not exists cerrado_at      timestamptz,
  add column if not exists hora_fin        text,
  add column if not exists cerrado_por     text,
  add column if not exists duracion_min    integer,
  add column if not exists padre_id        uuid,
  add column if not exists estado_gestion  text,
  add column if not exists resuelto_at     timestamptz,
  add column if not exists resuelto_por    text,
  add column if not exists resuelto_nota   text,
  add column if not exists alerta_erp      text;

create index if not exists idx_porteria_fecha_created
  on public.porteria (fecha desc, created_at desc);

create index if not exists idx_porteria_ciclo_abierto
  on public.porteria (ciclo_abierto)
  where ciclo_abierto = true;

create index if not exists idx_porteria_estado_abierta
  on public.porteria (estado_gestion)
  where estado_gestion in ('abierta', 'en_gestion');

-- RPC segura para autocompletar proveedores en garita sin exponer cuentas ni RIF
create or replace function public.porteria_proveedores()
returns table(nombre text, categoria text)
language sql
security definer
set search_path = public
as $$
  select trim(p.nombre) as nombre, coalesce(p.categoria, '') as categoria
  from public.proveedores p
  where coalesce(p.activo, true) = true
    and nullif(trim(p.nombre), '') is not null
  order by trim(p.nombre);
$$;

revoke all on function public.porteria_proveedores() from public;
grant execute on function public.porteria_proveedores() to authenticated;

-- Actualizar chofer_porteria_incidencia para que los reportes de chofer nazcan
-- con estado_gestion = 'abierta' y categoria estructurada (visibles en Mecánico y Portería)
create or replace function public.chofer_porteria_incidencia(p_fila jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_sub text;
begin
  if p_fila is null then return null; end if;
  v_sub := coalesce(p_fila->>'subtipo', '');
  insert into public.porteria (
    tipo, fecha, hora, nombre, subtipo, detalle, vigilante,
    categoria, entidad_tipo, estado_gestion, foto_url
  )
  values (
    'incidencia',
    coalesce(nullif(p_fila->>'fecha', ''), to_char(now() at time zone 'America/Caracas', 'YYYY-MM-DD')),
    p_fila->>'hora',
    p_fila->>'nombre',
    v_sub,
    p_fila->>'detalle',
    p_fila->>'vigilante',
    coalesce(nullif(p_fila->>'categoria', ''), 'incidente_chofer'),
    'unidad',
    'abierta',
    nullif(p_fila->>'foto_url', '')
  )
  returning id::text into v_id;
  return v_id;
end;
$$;
