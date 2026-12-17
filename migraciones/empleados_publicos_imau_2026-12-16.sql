-- ═══════════════════════════════════════════════════════════════════════════════
-- MIGRACIÓN 2026-12-16:
--   Exponer bandera `imau` en `empleados_publicos()` para que chofer.html muestre
--   e identifique normalmente a los ayudantes del IMAU al declarar la cuadrilla.
-- ═══════════════════════════════════════════════════════════════════════════════

drop function if exists public.empleados_publicos();

create or replace function public.empleados_publicos()
 returns table(id text, nombre text, cargo text, h text, imau boolean)
 language sql
 security definer
 set search_path to 'public', 'extensions'
as $function$
  select e.id,
         btrim(e.nombre) as nombre,
         e.cargo,
         encode(digest(e.id || '|' || right(regexp_replace(coalesce(e.cedula,''),'[^0-9]','','g'),4),'sha256'),'hex') as h,
         (coalesce(e.imau,false) or lower(coalesce(e.tipo_ay,'')) = 'imau') as imau
  from public.empleados e
  where coalesce(e.activo,true) = true and coalesce(btrim(e.nombre),'') <> ''
  order by btrim(e.nombre);
$function$;

grant execute on function public.empleados_publicos() to public, anon, authenticated, service_role;
