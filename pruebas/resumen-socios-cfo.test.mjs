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

test('Separación estricta de cuentas BNC: operativa 2653 vs fiscal SENIAT 8290 vs divisas 1897', () => {
  assert.ok(
    sql.includes("where m.cuenta = '01910031682131012653'"),
    'CTE mov debe filtrar exclusivamente la cuenta operativa VES 01910031682131012653 para no mezclar USD crudos'
  )
  assert.ok(
    sql.includes("'0191-0031-68-2131012653'") && sql.includes("'0191-0040-50-2140088290'"),
    'Debe exponer cuentas operativa y fiscal SENIAT por separado en tesorería'
  )
  assert.ok(
    sql.includes("where m.cuenta = '01910040522340021897'"),
    'Movimientos de la cuenta en divisas BNC 01910040522340021897 deben reportarse aparte en mov_cta_usd'
  )
  assert.ok(sql.includes("'efecto_cambiario_usd'"), 'Debe calcular efecto_cambiario_usd explícito para cuadrar en USD')
  assert.ok(sql.includes("'hechos_posteriores'"), 'Debe incluir hechos_posteriores para cobros posteriores al domingo')
})

test('Edge Function resumen-socios implementa aduana de pre-cierre y 3 bloques CFO sin rastro de IA', () => {
  assert.ok(fn.includes('tipo: "resumen_precierre"'), 'Debe encolar aviso de pre-cierre tipo resumen_precierre')
  assert.ok(fn.includes('COBRO YA RECIBIDO DESPUÉS DEL CIERRE DEL DOMINGO'), 'PDF debe destacar hechos posteriores arriba')
  assert.ok(fn.includes('1. Conciliación Bancaria - Cuenta Operativa BNC (0191...2653)'), 'PDF Bloque 1 conciliación operativa')
  assert.ok(fn.includes('2. Otros Fondos en Custodia (separados de la caja operativa)'), 'PDF Bloque 2 fondos en custodia')
  assert.ok(fn.includes('3. Producción de la Semana y Compromisos al Domingo'), 'PDF Bloque 3 producción y compromisos')
  assert.ok(!/generado autom[aá]ticamente|inteligencia artificial|\u{1F916}/iu.test(fn), 'Cero rastro de IA en código de salida')
})

test('UI de app.js renderiza hechos posteriores, conciliación bancaria y posición al cierre', () => {
  assert.ok(app.includes('r.hechos_posteriores&&r.hechos_posteriores.cobros_alcaldia'), 'UI debe pintar hechos posteriores')
  assert.ok(app.includes('1. CONCILIACION BANCARIA — CUENTA OPERATIVA (0191...2653)'), 'UI debe pintar bloque 1')
  assert.ok(app.includes('2. PRODUCCION DE LA SEMANA Y COMPROMISOS AL DOMINGO'), 'UI debe pintar bloque 2')
})
