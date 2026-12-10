-- Conciliación de Reintegros de Fiel Cumplimiento (10%) Alcaldía — 2026-12-09
-- 1) Transferencia agrupada bnc_130404524 (2026-12-08, Bs. 7.985.960,28) = 000655 + M1011 + 000656
-- 2) Transferencia individual bnc_162844261 (2026-12-09, Bs. 1.615.244,77) = 000657
-- Queda pendiente únicamente 000645 (2026-09-18, rezagada).

INSERT INTO public.cobros_factura (id, fact, pata, fecha, banco, referencia, monto_bs, obs, creado_por)
VALUES
  (
    '000655-fiel', '000655', 'fiel', '2026-12-08', 'BNC',
    '813031800423220 / 1261208 / 702477025713806',
    2370340.95,
    'Reintegro Fiel Cumplimiento agrupado (bnc_130404524 por Bs. 7.985.960,28 junto a M1011 y 000656)',
    'conciliacion-manual'
  ),
  (
    'M1011-fiel', 'M1011', 'fiel', '2026-12-08', 'BNC',
    '813031800423220 / 1261208 / 702477025713806',
    1583879.43,
    'Reintegro Fiel Cumplimiento agrupado (bnc_130404524 por Bs. 7.985.960,28 junto a 000655 y 000656)',
    'conciliacion-manual'
  ),
  (
    '000656-fiel', '000656', 'fiel', '2026-12-08', 'BNC',
    '813031800423220 / 1261208 / 702477025713806',
    4031739.90,
    'Reintegro Fiel Cumplimiento agrupado (bnc_130404524 por Bs. 7.985.960,28 junto a 000655 y M1011)',
    'conciliacion-manual'
  ),
  (
    '000657-fiel', '000657', 'fiel', '2026-12-09', 'BNC',
    '16272955213112 / 200060204 / 1',
    1615244.77,
    'Reintegro Fiel Cumplimiento (bnc_162844261, REINTEGRO FIEL CUMPLIMIENTO EMISOR : INSTITUTO MUNICIPAL DEL ASEO U)',
    'conciliacion-manual'
  )
ON CONFLICT (id) DO NOTHING;

UPDATE public.bnc_movimientos
SET conciliado = true,
    pata = 'fiel',
    factura = '000655,M1011,000656'
WHERE id = 'bnc_130404524';

UPDATE public.bnc_movimientos
SET conciliado = true,
    pata = 'fiel',
    factura = '000657'
WHERE id = 'bnc_162844261';
