-- ═══════════════════════════════════════════════════════════════════════════════
-- 2026-12-09 · Cargo de Virginia Castillo + Ruta nueva en cronograma_recoleccion
-- ═══════════════════════════════════════════════════════════════════════════════

begin;

-- 1. Cargo oficial de Virginia Alejandra Castillo Medina (en todas las tablas donde vive)
update public.empleados
   set cargo = 'Analista de Operaciones y Control de Flota',
       updated_at = now()
 where id = 'E975';

update public.torre_contactos
   set cargo = 'Analista de Operaciones y Control de Flota'
 where id = '5221f55f-0802-4483-9363-3188d1943c76';

-- 2. Actualizar parroquias activas de Betangar (5 parroquias fijas)
update public.parroquias
   set es_nuestra = (nombre in (
     'Parroquia Olegario Villalobos',
     'Parroquia Santa Lucía',
     'Parroquia Caracciolo Parra Pérez',
     'Parroquia Cacique Mara',
     'Parroquia Cristo de Aranza'
   ));

-- 3. Nueva versión del cronograma oficial (vigente_desde = 2026-12-07, conserva histórico previo)
delete from public.cronograma_recoleccion where vigente_desde = '2026-12-07';

insert into public.cronograma_recoleccion (vigente_desde, dia_semana, tipo, parroquia, camiones, nota) values
  ('2026-12-07', 1, 'parroquia',      'Parroquia Olegario Villalobos',   8, null),
  ('2026-12-07', 1, 'parroquia',      'Parroquia Santa Lucía',           4, null),
  ('2026-12-07', 2, 'parroquia',      'Parroquia Caracciolo Parra Pérez',7, null),
  ('2026-12-07', 2, 'parroquia',      'Parroquia Cacique Mara',          5, null),
  ('2026-12-07', 3, 'parroquia',      'Parroquia Cristo de Aranza',     12, 'Completo (12 unidades)'),
  ('2026-12-07', 4, 'parroquia',      'Parroquia Olegario Villalobos',   8, null),
  ('2026-12-07', 4, 'parroquia',      'Parroquia Santa Lucía',           4, null),
  ('2026-12-07', 5, 'parroquia',      'Parroquia Caracciolo Parra Pérez',7, null),
  ('2026-12-07', 5, 'parroquia',      'Parroquia Cacique Mara',          5, null),
  ('2026-12-07', 6, 'parroquia',      'Parroquia Cristo de Aranza',     12, 'Completo (12 unidades)'),
  ('2026-12-07', 0, 'operativo_imau', null,                             null, 'Jornada especial definida por la Alcaldía / IMAU.');

commit;
