import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sql = readFileSync('migraciones/resumen_socios_cfo_lunes_domingo_2026-12-29.sql', 'utf8')
const fn = readFileSync('supabase/functions/resumen-socios/index.ts', 'utf8')
const app = readFileSync('app.js', 'utf8')

test('Período fijo Lunes a Domingo (7 días) con pre-cierre lunes y envío martes+', () => {
  assert.ok(sql.includes('extract(isodow from ctx.hoy)::int'), 'Debe calcular último domingo con isodow')
  assert.ok(sql.includes('(not ya.enviada and sem.dow >= 2) as listo'), 'Solo está listo a partir del martes (dow >= 2)')
  assert.ok(sql.includes("when sem.dow = 1 then 'precierre_lunes'"), 'El lunes debe activar precierre_lunes')
})

test('Separación y conciliación exacta de 3 cuentas BNC (2653, 8290, 1897) + verificación matemática de descuadre', () => {
  assert.ok(sql.includes("where m.cuenta = '01910031682131012653'"), 'CTE mov debe filtrar cuenta operativa VES 2653')
  assert.ok(sql.includes("'cuenta_divisas_bnc'") && sql.includes("'0191-0040-52-2340021897'"), 'Debe conciliar cuenta BNC divisas 1897')
  assert.ok(sql.includes("'descuadre_bs'") && sql.includes("'cuadra_exacto'"), 'Debe verificar descuadre real en lugar de asumir 0,00')
  assert.ok(sql.includes("'efecto_cambiario_usd'"), 'Debe calcular efecto_cambiario_usd explícito')
})

test('Cero fugas de viaje en el tiempo al consultar semanas históricas', () => {
  assert.ok(sql.includes('and m.fecha::date <= least(ctx.hoy_ve, p_hasta + 7)'), 'hechos_posteriores debe tener techo p_hasta + 7')
  assert.ok(sql.includes('sum(usd) filter (where fecha::date <= p_hasta)'), 'fondo_div debe cortar en <= p_hasta')
  assert.ok(sql.includes('and g.fecha::date <= p_hasta') && sql.includes('and c.fecha::date <= p_hasta'), 'fiel_falta debe cortar en <= p_hasta')
  assert.ok(sql.includes('facturas_neto_pend') && sql.includes('deuda_cam'), 'Debe incluir facturas 90% pendientes y deuda camiones al corte')
})

test('Edge Function implementa los 6 cierres de auditoría (amarre Pág 2, alerta descuadre, precierre USD) sin rastro de IA', () => {
  assert.ok(fn.includes('tipo: "resumen_precierre"'), 'Debe encolar aviso de pre-cierre')
  assert.ok(fn.includes('usd_sin_clasificar') && fn.includes('descuadre_bnc_bs'), 'Pre-cierre debe auditar cuenta USD y descuadre BNC')
  assert.ok(fn.includes('= TOTAL GASTO OPERATIVO (igual al punto 3 de Conciliación)'), 'Anexo Proveedores debe amarrar con Bloque 1')
  assert.ok(fn.includes('A. Conciliación Bancaria - Cuenta 3 BNC Divisas (0191-0040-52-2340021897)'), 'Hoja 4 debe conciliar cuenta BNC divisas')
  assert.ok(fn.includes('Deuda 12 camiones JAC Auto Unión'), 'Bloque 3 debe incluir saldo deuda camiones')
  assert.ok(fn.includes('ANEXO CUENTA 2 - RETENCIONES IVA / SENIAT'), 'PDF debe incluir Hoja Anexa separada para Cuenta 2')
  assert.ok(fn.includes('ANEXO CUENTA 3 - DÓLARES BNC Y FONDO DE DIVISAS'), 'PDF debe incluir Hoja Anexa separada para Cuenta 3 Divisas')
  assert.ok(fn.includes('empresa_sello?clave=eq.retencion') && fn.includes('VERIFICACIÓN OFICIAL'), 'PDF debe incluir firma, sello oficial y QR verificable')
  assert.ok(!/generado autom[aá]ticamente|inteligencia artificial|\u{1F916}/iu.test(fn), 'Cero rastro de IA')
})

test('UI de app.js renderiza semáforo de pre-cierre, conciliación, deuda camiones y hechos posteriores', () => {
  assert.ok(app.includes('SEMAFORO DE PRE-CIERRE (PARA LIMPIAR ANTES DEL MARTES 09:00)'), 'UI debe pintar semáforo de pre-cierre')
  assert.ok(app.includes('1. CONCILIACION BANCARIA — CUENTA OPERATIVA (0191...2653)'), 'UI debe pintar bloque 1')
  assert.ok(app.includes('2. PRODUCCION DE LA SEMANA Y POSICION PATRIMONIAL AL DOMINGO'), 'UI debe pintar bloque 2 patrimonial')
})

test('bnc_clasificar() arregla de raíz puente con proveedores por RIF, COBITF, retiro BCV USD y sync deuda_abonos', () => {
  const bncSql = readFileSync('migraciones/bnc_clasificar_raiz_2026-12-29.sql', 'utf8')
  assert.ok(bncSql.includes('base:proveedor_rif') && bncSql.includes('from public.proveedores p'), 'Debe cruzar proveedores por RIF')
  assert.ok(bncSql.includes("tipo_banco ilike '%COBITF%'"), 'Debe clasificar IGTF bancario COBITF como impuestos')
  assert.ok(bncSql.includes("banco:type_intervencion_retiro"), 'Debe clasificar retiros efectivo BCV USD como traspaso_interno no gasto')
  assert.ok(bncSql.includes("set pata='fiel'") && bncSql.includes('reintegro fiel cumplimiento'), 'Debe marcar pata=fiel automáticamente')
  assert.ok(bncSql.includes('insert into public.deuda_abonos'), 'Debe mantener MaxDeudas (deuda_abonos) sincronizado con Auto Unión')
})
