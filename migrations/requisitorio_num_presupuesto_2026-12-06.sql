-- 2026-12-06: Número de presupuesto en Requisitorio -> Orden de Compra + Activación Betangar
-- Aplicado en vivo en: Betangar (hrkjddehqnzcqwlkklqm), flotilla-app (mcvizzknpqrggohbohcw),
-- tonygas-app (zolkkjmbjjroywrvaxpd), videca-app (mmofoizzzpcnqhmzkevm) y flotamax-demo (mogntbltkkdtyojrchvh).

-- 1. Columnas num_presupuesto
ALTER TABLE public.req_cotizaciones ADD COLUMN IF NOT EXISTS num_presupuesto text;
ALTER TABLE public.ordenes_servicio ADD COLUMN IF NOT EXISTS num_presupuesto text;

-- 2. RPCs actualizados en cada BD (respetando esquema específico de cada cliente):
--    - public.req_cotizar: persiste nullif(btrim(c->>'num_presupuesto'),'') en req_cotizaciones.num_presupuesto
--    - public.req_ver: devuelve 'num_presupuesto' en el arreglo de ofertas
--    - public.req_decidir: copia ofe.num_presupuesto hacia ordenes_servicio.num_presupuesto
--      y lo incluye en la notificación WhatsApp de aprobación cuando existe.

-- 3. Activación completa del Requisitorio en Betangar (aprobación directa por Máximo Betancourt)
UPDATE public.req_reglas
   SET aprueba_rol = 'superadmin',
       aprueba_usuario = 'maxbetangar',
       siempre = true,
       activa = true,
       nota = 'Aprueba Máximo Betancourt (Gerente General)'
 WHERE id = 'RR1790609606501';

INSERT INTO public.configuracion (clave, valor)
VALUES ('req_obliga_orden', 'true'), ('req_rol_tope', 'superadmin')
ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor;
