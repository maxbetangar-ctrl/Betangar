-- 2026-12-07: Soporte 100% nativo en Betangar para Reportes para Socios (3 Excel + Tasa BCV automática)
-- 1. Seguimiento de Aporte Social (3%) y Fiel Cumplimiento Betangar (7% - 7,5%) en cobros_factura
ALTER TABLE public.cobros_factura ADD COLUMN IF NOT EXISTS aporte_social_estado text;
ALTER TABLE public.cobros_factura ADD COLUMN IF NOT EXISTS aporte_social_nota text;
ALTER TABLE public.cobros_factura ADD COLUMN IF NOT EXISTS fiel_betangar_pct numeric DEFAULT 7;
ALTER TABLE public.cobros_factura ADD COLUMN IF NOT EXISTS fiel_betangar_estado text;

-- 2. Reservas semanales configurables para el Flujo de Caja de Cuentas por Pagar
INSERT INTO public.configuracion (clave, valor)
VALUES (
  'socios_reservas_semanales',
  '{"nomina_usd":16000,"gasoil_usd":4000,"cuota_eur":400,"cuota_label":"Cuota Especial"}'
)
ON CONFLICT (clave) DO NOTHING;
