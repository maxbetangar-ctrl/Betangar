-- ============================================================================
-- Betangar — Interconexión de Tanques del Galpón y RLS de Movimientos (2026-12-10)
-- ============================================================================
-- 1. Agrega columna `anulada` a `surtidas` (requerida por validación y reportes)
--    sincronizada con `validado_estado = 'rechazado'`.
-- 2. Agrega columna `tanque` a `gasoil` (para registrar en qué tanque del galpón
--    entra cada compra a granel; por defecto 'galpon_1').
-- 3. Crea tabla `trasvases_tanque` para traslados Galpón 1 <-> Galpón 2
--    (débito en tanque origen y crédito en tanque destino).
-- 4. Corrige políticas RLS de `devoluciones_tanque`, `trasvases_unidad`,
--    `salidas_tanque` y `surtidas` para que administración/revisor/operador/
--    directivo/rrhh/operativo puedan registrar y validar movimientos sin bloqueos.
-- ============================================================================

BEGIN;

-- 1. surtidas.anulada
ALTER TABLE public.surtidas
  ADD COLUMN IF NOT EXISTS anulada boolean NOT NULL DEFAULT false;

UPDATE public.surtidas
SET anulada = true
WHERE validado_estado = 'rechazado' AND anulada = false;

-- 2. gasoil.tanque
ALTER TABLE public.gasoil
  ADD COLUMN IF NOT EXISTS tanque text DEFAULT 'galpon_1';

-- 3. Tabla trasvases_tanque (Galpón 1 <-> Galpón 2)
CREATE TABLE IF NOT EXISTS public.trasvases_tanque (
  id              text PRIMARY KEY,
  fecha           text NOT NULL,
  tanque_origen   text NOT NULL,
  tanque_destino  text NOT NULL,
  litros          numeric NOT NULL CHECK (litros > 0),
  nota            text,
  registrado_por  text,
  validado_estado text NOT NULL DEFAULT 'pendiente',
  validado_por    text,
  validado_at     timestamptz,
  validado_nota   text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_trasvases_tanque_distintos CHECK (tanque_origen <> tanque_destino)
);

CREATE INDEX IF NOT EXISTS idx_trasvases_tanque_fecha ON public.trasvases_tanque (fecha DESC);

ALTER TABLE public.trasvases_tanque ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tt_sel ON public.trasvases_tanque;
CREATE POLICY tt_sel ON public.trasvases_tanque
  FOR SELECT USING (true);

DROP POLICY IF EXISTS tt_ins ON public.trasvases_tanque;
CREATE POLICY tt_ins ON public.trasvases_tanque
  FOR INSERT WITH CHECK (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  );

DROP POLICY IF EXISTS tt_upd ON public.trasvases_tanque;
CREATE POLICY tt_upd ON public.trasvases_tanque
  FOR UPDATE
  USING (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  )
  WITH CHECK (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  );

DROP POLICY IF EXISTS tt_del ON public.trasvases_tanque;
CREATE POLICY tt_del ON public.trasvases_tanque
  FOR DELETE USING (app_puede_borrar() AND (NOT app_solo_lectura()));

-- 4. Ampliar RLS de devoluciones_tanque, trasvases_unidad, salidas_tanque y surtidas
--    Antes solo permitían ('operativo', 'superadmin') -> bloqueaba a Alejandra (admin) y oficina.

DROP POLICY IF EXISTS dt_ins ON public.devoluciones_tanque;
CREATE POLICY dt_ins ON public.devoluciones_tanque
  FOR INSERT WITH CHECK (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  );

DROP POLICY IF EXISTS dt_upd ON public.devoluciones_tanque;
CREATE POLICY dt_upd ON public.devoluciones_tanque
  FOR UPDATE
  USING (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  )
  WITH CHECK (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  );

DROP POLICY IF EXISTS tu_ins ON public.trasvases_unidad;
CREATE POLICY tu_ins ON public.trasvases_unidad
  FOR INSERT WITH CHECK (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  );

DROP POLICY IF EXISTS tu_upd ON public.trasvases_unidad;
CREATE POLICY tu_upd ON public.trasvases_unidad
  FOR UPDATE
  USING (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  )
  WITH CHECK (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  );

DROP POLICY IF EXISTS st_ins ON public.salidas_tanque;
CREATE POLICY st_ins ON public.salidas_tanque
  FOR INSERT WITH CHECK (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  );

DROP POLICY IF EXISTS st_upd ON public.salidas_tanque;
CREATE POLICY st_upd ON public.salidas_tanque
  FOR UPDATE
  USING (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  )
  WITH CHECK (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  );

DROP POLICY IF EXISTS btg_rol_ins ON public.surtidas;
CREATE POLICY btg_rol_ins ON public.surtidas
  FOR INSERT WITH CHECK (
    app_rol() = ANY (ARRAY['superadmin','admin','revisor','operador','operativo','rrhh','directivo','demo_admin','demo_operador','demo_rrhh'])
    AND (NOT app_solo_lectura())
  );

COMMIT;
