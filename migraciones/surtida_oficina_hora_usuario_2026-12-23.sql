-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRACIÓN 2026-12-23:
--   1. `surtida_agregar_oficina` ahora guarda `hora` (HH:MM Venezuela, o la
--      enviada en `p->>'hora'`) y `chofer = 'Oficina: ' || v_quien` para que
--      siempre se vea la hora y quién cargó la surtida en el módulo Combustible.
--   2. Backfill de surtidas `origen='oficina'` ya existentes con hora/chofer NULL.
-- ═══════════════════════════════════════════════════════════════════════════════

create or replace function public.surtida_agregar_oficina(p jsonb)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_rol    text;
  v_cam    text    := nullif(btrim(p->>'cam'),'');
  v_fecha  date    := nullif(p->>'fecha','')::date;
  v_hora   text    := coalesce(nullif(btrim(p->>'hora'),''), to_char(now() at time zone 'America/Caracas', 'HH24:MI'));
  v_lit    numeric := coalesce(nullif(p->>'litros','')::numeric, 0);
  v_nota   text    := nullif(btrim(p->>'nota'),'');
  v_est    text    := nullif(btrim(p->>'estacion_nombre'),'');
  v_quien  text    := coalesce(nullif(btrim(p->>'quien'),''), 'oficina');
  v_cap    numeric; v_max numeric; v_turno text; v_id text; v_dup text;
begin
  begin
    v_rol := app_rol();
  exception when others then
    v_rol := null;
  end;
  if coalesce(v_rol,'') not in ('superadmin','admin','operador') then
    raise exception 'Esta acción es de administración: tu rol (%) no puede agregar surtidas.', coalesce(v_rol,'sin rol');
  end if;

  if v_cam is null or v_fecha is null then
    raise exception 'Falta la unidad o la fecha.';
  end if;
  if v_lit <= 0 then
    raise exception 'Los litros tienen que ser mayores que cero.';
  end if;
  if v_nota is null or length(v_nota) < 10 then
    raise exception 'Escribí POR QUÉ se agrega (mínimo 10 caracteres): de qué factura sale, quién lo confirmó.';
  end if;

  select s.id into v_dup from public.surtidas s
   where s.cam = v_cam and s.fecha = v_fecha and s.litros = v_lit
   limit 1;
  if v_dup is not null then
    raise exception 'Ya hay una surtida de % L para % el %: es ésta (%). No se duplica.', v_lit, v_cam, v_fecha, v_dup;
  end if;

  v_max := coalesce((select nullif(trim(valor),'')::numeric from public.configuracion
                      where clave='surtida_litros_max' limit 1), 2000);
  select capacidad_tanque_l into v_cap from public.unidad_config where cam = v_cam;
  if v_cap is not null and v_cap > 0 then v_max := least(v_max, round(v_cap * 1.5)); end if;
  if v_lit > v_max then
    raise exception 'Litros inválidos: % L. A esta unidad le caben % L; el máximo por surtida es % L.',
      v_lit, coalesce(v_cap::text,'?'), v_max;
  end if;

  select min(c.turno) into v_turno
    from public.checklist c
   where c.cam = v_cam and c.fecha::date = v_fecha and c.turno is not null
   having count(distinct c.turno) = 1;

  v_id := v_cam || '-OF-' || to_char(v_fecha,'YYYY-MM-DD') || '-' ||
          replace(v_lit::text,'.','_') || '-' || substr(md5(v_nota || clock_timestamp()::text), 1, 6);

  insert into public.surtidas (
    id, fecha, hora, cam, chofer, turno, tanque, litros, nota, origen,
    estacion_nombre, ubicacion_como, costo_definido, created_at
  ) values (
    v_id, v_fecha, v_hora, v_cam, 'Oficina: ' || v_quien, v_turno, 'estacion', v_lit,
    '[' || v_quien || '] ' || v_nota, 'oficina',
    v_est, 'manual', false, now()
  );
  return v_id;
end $function$;

-- Backfill de surtidas cargadas por oficina sin hora o sin chofer/usuario
update public.surtidas
   set hora = coalesce(nullif(btrim(hora),''), to_char(created_at at time zone 'America/Caracas', 'HH24:MI')),
       chofer = coalesce(
         nullif(btrim(chofer),''),
         case
           when nota ~ '^\[[^\]]+\]' then 'Oficina: ' || substring(nota from '^\[([^\]]+)\]')
           else 'Oficina'
         end
       )
 where origen = 'oficina'
   and (nullif(btrim(hora),'') is null or nullif(btrim(chofer),'') is null);
