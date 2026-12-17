-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRACIÓN 2026-12-16:
--   Historial unificado de Retenciones Firmadas (`retenciones_firmadas`)
--   · Soporta continuidad de correlativo entre manuales (WhatsApp/Keily) y sistema
--   · Correlativos independientes IVA vs ISLR
--   · Versionado (v1 reemplazada -> v2 vigente) sin borrar historia fiscal
--   · Bucket privado `retenciones-firmadas` con imágenes livianas (~150 DPI)
-- ═══════════════════════════════════════════════════════════════════════════════

create table if not exists public.retenciones_firmadas (
  id text primary key,
  tipo text not null check (tipo in ('IVA','ISLR')),
  numero text not null,
  correlativo_num bigint,
  periodo text,
  fecha_emision date,
  fecha_firma timestamptz not null default now(),
  proveedor text,
  rif text,
  factura text,
  control text,
  monto_bs numeric(14,2) not null default 0,
  origen text not null default 'whatsapp' check (origen in ('whatsapp','sistema','historico')),
  version int not null default 1,
  estado text not null default 'vigente' check (estado in ('vigente','reemplazada','anulada')),
  motivo_cambio text,
  enviado_por text,
  cxp_factura_id text,
  imagen_path text,
  archivo_nombre text,
  huella text,
  creado_por text,
  created_at timestamptz not null default now()
);

create unique index if not exists ux_retenciones_firmadas_vigente
  on public.retenciones_firmadas (tipo, numero)
  where estado = 'vigente';

create index if not exists ix_retenciones_firmadas_tipo_corr
  on public.retenciones_firmadas (tipo, correlativo_num desc);

create index if not exists ix_retenciones_firmadas_fecha
  on public.retenciones_firmadas (fecha_emision desc, fecha_firma desc);

create index if not exists ix_retenciones_firmadas_rif_fact
  on public.retenciones_firmadas (rif, factura);

alter table public.retenciones_firmadas enable row level security;

drop policy if exists retf_sel on public.retenciones_firmadas;
create policy retf_sel on public.retenciones_firmadas
  for select to authenticated
  using (app_rol() = any(array['superadmin','revisor','auditor','admin','operador','rrhh','visualizador','directivo']));

drop policy if exists retf_ins on public.retenciones_firmadas;
create policy retf_ins on public.retenciones_firmadas
  for insert to authenticated
  with check (app_rol() = any(array['superadmin','revisor','admin','operador','directivo']) and not app_solo_lectura());

drop policy if exists retf_upd on public.retenciones_firmadas;
create policy retf_upd on public.retenciones_firmadas
  for update to authenticated
  using (app_rol() = any(array['superadmin','revisor','admin','operador','directivo']) and not app_solo_lectura())
  with check (app_rol() = any(array['superadmin','revisor','admin','operador','directivo']) and not app_solo_lectura());

-- Bucket privado para las imágenes livianas de retenciones firmadas (jamás público)
insert into storage.buckets (id, name, public)
values ('retenciones-firmadas', 'retenciones-firmadas', false)
on conflict (id) do update set public = false;

drop policy if exists retf_storage_sel on storage.objects;
create policy retf_storage_sel on storage.objects
  for select to authenticated
  using (bucket_id = 'retenciones-firmadas' and app_rol() = any(array['superadmin','revisor','auditor','admin','operador','rrhh','visualizador','directivo']));

drop policy if exists retf_storage_ins on storage.objects;
create policy retf_storage_ins on storage.objects
  for insert to authenticated
  with check (bucket_id = 'retenciones-firmadas' and app_rol() = any(array['superadmin','revisor','admin','operador','directivo']) and not app_solo_lectura());
