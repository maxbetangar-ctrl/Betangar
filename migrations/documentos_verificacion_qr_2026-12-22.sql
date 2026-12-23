-- ═══════════════════════════════════════════════════════════════════════════
-- AUTENTICACIÓN QR PARA DOCUMENTOS OFICIALES DE BETANGAR
-- (Retenciones IVA/ISLR · Relación de Viajes Alcaldía · Relación de Nómina)
-- 22/12/2026
--
-- Principios de seguridad:
-- 1. Códigos criptográficos aleatorios (8 chars sin O/0/I/1) — imposibles de adivinar.
-- 2. Retenciones verifican EN VIVO contra `retenciones_firmadas` (si se anula o emite v2,
--    el QR refleja el estado real al instante).
-- 3. Alcaldía y Nómina deduplican por (tipo, huella) para no generar basura al reimprimir.
-- 4. Nómina NUNCA guarda nombres ni sueldos individuales en `resumen` público.
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

create or replace function public._generar_codigo_doc(p_prefijo text)
returns text
language plpgsql
volatile
set search_path = public, extensions
as $$
declare
  alf text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b   bytea := gen_random_bytes(8);
  out text := upper(coalesce(nullif(trim(p_prefijo),''), 'DC')) || '-';
  i   int;
begin
  for i in 0..7 loop
    out := out || substr(alf, (get_byte(b, i) % length(alf)) + 1, 1);
  end loop;
  return out;
end;
$$;

-- 1) Columna codigo_verificacion en retenciones_firmadas (1 código único por comprobante)
alter table if exists public.retenciones_firmadas
  add column if not exists codigo_verificacion text;

update public.retenciones_firmadas
   set codigo_verificacion = public._generar_codigo_doc('RT')
 where codigo_verificacion is null;

alter table if exists public.retenciones_firmadas
  alter column codigo_verificacion set default public._generar_codigo_doc('RT');

create unique index if not exists idx_ret_firmadas_cod_verif
  on public.retenciones_firmadas (codigo_verificacion)
  where codigo_verificacion is not null;

-- 2) Tabla unificada para documentos emitidos (Alcaldía, Nómina, etc.)
create table if not exists public.documentos_verificacion (
  codigo       text primary key,
  tipo         text not null,
  huella       text not null,
  titulo       text not null,
  referencia   text,
  resumen      jsonb not null default '{}'::jsonb,
  estado       text not null default 'vigente',
  emitido_por  text,
  emitido_at   timestamptz not null default now()
);

create unique index if not exists idx_doc_verif_tipo_huella
  on public.documentos_verificacion (tipo, huella)
  where estado = 'vigente';

alter table public.documentos_verificacion enable row level security;
revoke all on public.documentos_verificacion from anon;
revoke all on public.documentos_verificacion from authenticated;
grant select, insert on public.documentos_verificacion to authenticated;

drop policy if exists doc_verif_sel on public.documentos_verificacion;
create policy doc_verif_sel on public.documentos_verificacion
  for select to authenticated
  using (app_rol() = any (array['superadmin','admin','revisor','rrhh']));

drop policy if exists doc_verif_ins on public.documentos_verificacion;
create policy doc_verif_ins on public.documentos_verificacion
  for insert to authenticated
  with check (app_rol() = any (array['superadmin','admin','revisor','rrhh']));

-- 3) RPC autenticada para registrar (o reusar por huella) un código de verificación
create or replace function public.registrar_documento_verificacion(
  p_tipo        text,
  p_huella      text,
  p_titulo      text,
  p_referencia  text default null,
  p_resumen     jsonb default '{}'::jsonb,
  p_emitido_por text default null
)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_rol    text;
  v_cod    text;
  v_pref   text;
  v_intent int := 0;
begin
  v_rol := public.app_rol();
  if v_rol is null or not (v_rol = any (array['superadmin','admin','revisor','rrhh'])) then
    raise exception 'Rol no autorizado para registrar documentos de verificación';
  end if;

  if coalesce(trim(p_tipo),'') = '' or coalesce(trim(p_huella),'') = '' then
    raise exception 'Faltan tipo o huella del documento';
  end if;

  -- Si ya existe un documento vigente con exactamente la misma huella, reusar su código
  select codigo into v_cod
    from public.documentos_verificacion
   where tipo = p_tipo and huella = p_huella and estado = 'vigente'
   limit 1;
  if v_cod is not null then
    return v_cod;
  end if;

  v_pref := case
    when p_tipo = 'alcaldia_viajes' then 'AL'
    when p_tipo = 'nomina'          then 'NM'
    when p_tipo = 'retencion'       then 'RT'
    else 'DC'
  end;

  loop
    v_intent := v_intent + 1;
    v_cod := public._generar_codigo_doc(v_pref);
    begin
      insert into public.documentos_verificacion
        (codigo, tipo, huella, titulo, referencia, resumen, estado, emitido_por)
      values
        (v_cod, p_tipo, p_huella, coalesce(nullif(trim(p_titulo),''), p_tipo),
         p_referencia, coalesce(p_resumen, '{}'::jsonb), 'vigente', p_emitido_por);
      return v_cod;
    exception when unique_violation then
      -- Si otro usuario registró la misma huella al mismo tiempo, devolver ese código
      select codigo into v_cod
        from public.documentos_verificacion
       where tipo = p_tipo and huella = p_huella and estado = 'vigente'
       limit 1;
      if v_cod is not null then return v_cod; end if;
      if v_intent >= 5 then raise; end if;
    end;
  end loop;
end;
$$;

revoke all on function public.registrar_documento_verificacion(text, text, text, text, jsonb, text) from public, anon;
grant execute on function public.registrar_documento_verificacion(text, text, text, text, jsonb, text) to authenticated;

-- 4) RPC pública de solo lectura por código exacto (para verificar.html)
create or replace function public.verificar_documento_publico(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cod text := upper(trim(coalesce(p_codigo, '')));
  v_ret record;
  v_doc record;
begin
  if length(v_cod) < 6 then
    return jsonb_build_object('valida', false);
  end if;

  -- A) Retenciones: consulta EN VIVO en retenciones_firmadas
  if v_cod like 'RT-%' then
    select tipo, numero, estado, version, fecha_emision, proveedor, rif, factura, control, monto_bs
      into v_ret
      from public.retenciones_firmadas
     where upper(codigo_verificacion) = v_cod
     limit 1;
    if found then
      return jsonb_build_object(
        'valida', true,
        'categoria', 'retencion',
        'codigo', v_cod,
        'titulo', 'Comprobante de Retención de ' || coalesce(v_ret.tipo, 'IVA'),
        'estado', coalesce(v_ret.estado, 'vigente'),
        'version', coalesce(v_ret.version, 1),
        'numero', v_ret.numero,
        'fecha', v_ret.fecha_emision,
        'proveedor', v_ret.proveedor,
        'rif', v_ret.rif,
        'factura', v_ret.factura,
        'control', v_ret.control,
        'monto_bs', v_ret.monto_bs
      );
    end if;
    return jsonb_build_object('valida', false);
  end if;

  -- B) Documentos emitidos (Alcaldía, Nómina, etc.)
  select codigo, tipo, titulo, referencia, resumen, estado, emitido_at
    into v_doc
    from public.documentos_verificacion
   where upper(codigo) = v_cod
   limit 1;
  if found then
    return jsonb_build_object(
      'valida', true,
      'categoria', v_doc.tipo,
      'codigo', v_doc.codigo,
      'titulo', v_doc.titulo,
      'referencia', v_doc.referencia,
      'estado', coalesce(v_doc.estado, 'vigente'),
      'emitido_at', v_doc.emitido_at,
      'resumen', coalesce(v_doc.resumen, '{}'::jsonb)
    );
  end if;

  return jsonb_build_object('valida', false);
end;
$$;

revoke all on function public.verificar_documento_publico(text) from public;
grant execute on function public.verificar_documento_publico(text) to anon, authenticated;
