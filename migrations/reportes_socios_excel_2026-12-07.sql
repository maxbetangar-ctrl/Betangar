-- 2026-12-07: Soporte 100% nativo en Betangar para Reportes para Socios (3 Excel + Tasa BCV + Programador de Pagos)

-- 1. Columnas de seguimiento de Aporte Social (3%) y Fiel Cumplimiento Betangar (7% - 7,5%)
--    en `abonos` (1 fila por factura de Alcaldía, fuente de v_cobro_facturas) y en `cobros_factura`.
ALTER TABLE public.abonos ADD COLUMN IF NOT EXISTS aporte_social_estado text;
ALTER TABLE public.abonos ADD COLUMN IF NOT EXISTS aporte_social_nota text;
ALTER TABLE public.abonos ADD COLUMN IF NOT EXISTS fiel_betangar_pct numeric DEFAULT 7;
ALTER TABLE public.abonos ADD COLUMN IF NOT EXISTS fiel_betangar_estado text;

ALTER TABLE public.cobros_factura ADD COLUMN IF NOT EXISTS aporte_social_estado text;
ALTER TABLE public.cobros_factura ADD COLUMN IF NOT EXISTS aporte_social_nota text;
ALTER TABLE public.cobros_factura ADD COLUMN IF NOT EXISTS fiel_betangar_pct numeric DEFAULT 7;
ALTER TABLE public.cobros_factura ADD COLUMN IF NOT EXISTS fiel_betangar_estado text;

-- 2. Semilla real desde el control administrativo vigente (facturas 645 a 655):
--    evita que facturas ya pagadas a la Alcaldía o ya liquidadas aparezcan falsamente como pendientes.
UPDATE public.abonos
   SET aporte_social_estado = CASE
         WHEN regexp_replace(fact, '^0+', '') = '645' THEN 'Pendiente devolución'
         WHEN regexp_replace(fact, '^0+', '') IN ('646','647','648','649','650','651','652','653','654') THEN 'Cancelado a la Alcaldía'
         WHEN regexp_replace(fact, '^0+', '') IN ('655','656','657') THEN 'Pendiente por pagar'
         ELSE COALESCE(aporte_social_estado, 'Cancelado a la Alcaldía')
       END,
       aporte_social_nota = CASE
         WHEN regexp_replace(fact, '^0+', '') = '645' THEN 'Pendiente devolución'
         WHEN regexp_replace(fact, '^0+', '') = '655' THEN 'Solicitud una cama clínica'
         WHEN regexp_replace(fact, '^0+', '') IN ('656','657') THEN 'Aún no informan'
         ELSE aporte_social_nota
       END,
       fiel_betangar_pct = CASE
         WHEN regexp_replace(fact, '^0+', '') IN ('645','646','647') THEN 7.5
         ELSE 7
       END,
       fiel_betangar_estado = CASE
         WHEN regexp_replace(fact, '^0+', '') IN ('654','655','656','657') THEN 'Pendiente por pagar al Sr. Máximo'
         ELSE COALESCE(fiel_betangar_estado, 'Cancelado')
       END
 WHERE aporte_social_estado IS NULL OR fiel_betangar_estado IS NULL;

-- 3. Reservas semanales y lote de programación de pagos en configuracion
INSERT INTO public.configuracion (clave, valor)
VALUES (
  'socios_reservas_semanales',
  '{"nomina_usd":16000,"gasoil_usd":4000,"cuota_eur":400,"cuota_label":"Cuota Especial"}'
)
ON CONFLICT (clave) DO NOTHING;

INSERT INTO public.configuracion (clave, valor)
VALUES (
  'socios_programacion_pagos',
  '{"updated_at":null,"inc_nom":true,"inc_gas":true,"inc_cuo":true,"proveedores":{},"manuales":[]}'
)
ON CONFLICT (clave) DO NOTHING;
