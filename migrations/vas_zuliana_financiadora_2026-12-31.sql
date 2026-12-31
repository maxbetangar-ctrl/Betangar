-- ============================================================================
-- Betangar · Alta de VAS ZULIANA, C.A como proveedor y entidad BNC de
--            compra de divisas / abono a camiones (grupo AUTO UNION DC).
-- 2026-12-31. Solicitado por Máximo vía WhatsApp.
--
-- Datos oficiales enviados:
--   Razón social : VAS ZULIANA, C.A
--   RIF          : J-50759116-6
--   Banco        : BNC (0191) · Cuenta Corriente 0191-0303-04-2100083994
--
-- Regla contable:
--   Toda transferencia a esta cuenta / RIF se clasifica automáticamente como
--   `compra_divisas` (`es_gasto = false`), ya que pertenece al grupo de la
--   financiadora AUTO UNION DC y se destina a compra de dólares / abono a los
--   12 camiones.
-- ============================================================================

DO $$
DECLARE
  v_prov_id text;
  v_ent_id  uuid;
BEGIN
  -- 1. Crear o recuperar proveedor en `proveedores`
  SELECT id INTO v_prov_id
    FROM public.proveedores
   WHERE upper(regexp_replace(coalesce(rif,''), '[^A-Za-z0-9]', '', 'g')) = 'J507591166'
      OR nombre ILIKE 'VAS ZULIANA%'
   LIMIT 1;

  IF v_prov_id IS NULL THEN
    v_prov_id := 'P1798737800000';
    INSERT INTO public.proveedores (
      id, nombre, razon_social, rif, banco, tcuenta, ncuenta, tel,
      categoria, tasa, contrib, ret_pct, islr_pct,
      tipo_doc, actividad_islr, tipo_contrib, notas, activo
    ) VALUES (
      v_prov_id,
      'VAS ZULIANA, C.A',
      'VAS ZULIANA, C.A',
      'J-50759116-6',
      'BNC',
      'Corriente',
      '0191-0303-04-2100083994',
      '',
      'Otro',
      'bcvDolar',
      'si',
      75,
      0,
      'con_factura',
      '0',
      'ordinario',
      'Grupo financiadora AUTO UNION DC — transferencias a esta cuenta son compra de dólares y abono a camiones.',
      true
    );
  END IF;

  -- 2. Crear o actualizar entidad en `bnc_entidades` (categoria = compra_divisas, es_gasto = false)
  SELECT id INTO v_ent_id
    FROM public.bnc_entidades
   WHERE nombre ILIKE 'VAS ZULIANA%'
      OR proveedor_id = v_prov_id
   LIMIT 1;

  IF v_ent_id IS NULL THEN
    INSERT INTO public.bnc_entidades (nombre, proveedor_id, categoria, es_gasto, nota)
    VALUES (
      'VAS ZULIANA, C.A',
      v_prov_id,
      'compra_divisas',
      false,
      'Grupo financiadora AUTO UNION DC (Máximo 31/12/2026): toda transferencia a esta cuenta es compra de dólares y abono al crédito de los camiones.'
    )
    RETURNING id INTO v_ent_id;
  ELSE
    UPDATE public.bnc_entidades
       SET proveedor_id = v_prov_id,
           categoria    = 'compra_divisas',
           es_gasto     = false,
           nota         = 'Grupo financiadora AUTO UNION DC (Máximo 31/12/2026): toda transferencia a esta cuenta es compra de dólares y abono al crédito de los camiones.'
     WHERE id = v_ent_id;
  END IF;

  -- 3. Registrar identificadores normalizados (RIF + Cuenta BNC) en `bnc_entidad_ident`
  INSERT INTO public.bnc_entidad_ident (entidad_id, tipo, ident)
  VALUES
    (v_ent_id, 'rif',    public.bnc_norm_ident('J-50759116-6')),
    (v_ent_id, 'cuenta', public.bnc_norm_ident('0191 0303 04 2100083994'))
  ON CONFLICT (tipo, ident) DO UPDATE SET entidad_id = EXCLUDED.entidad_id;

  -- 4. Correr clasificación BNC por si ya entró alguna transferencia hoy
  PERFORM public.bnc_clasificar();
END $$;

-- Verificación final
SELECT jsonb_build_object(
  'proveedor', (SELECT to_jsonb(p) FROM public.proveedores p WHERE rif = 'J-50759116-6' LIMIT 1),
  'entidad',   (SELECT to_jsonb(e) FROM public.bnc_entidades e WHERE nombre = 'VAS ZULIANA, C.A' LIMIT 1),
  'idents',    (SELECT jsonb_agg(jsonb_build_object('tipo',i.tipo,'ident',i.ident))
                  FROM public.bnc_entidad_ident i
                  JOIN public.bnc_entidades e ON e.id = i.entidad_id
                 WHERE e.nombre = 'VAS ZULIANA, C.A'),
  'deuda',     (SELECT jsonb_agg(jsonb_build_object('id',id,'acreedor',acreedor,'estado',estado))
                  FROM public.deuda_financiamientos)
) AS resultado;
