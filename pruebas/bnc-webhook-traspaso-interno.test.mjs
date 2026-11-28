import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync('supabase/functions/bnc-webhook/index.ts', 'utf8')

let ok = 0
function test(nombre, cond) {
  assert.ok(cond, 'FALLO: ' + nombre)
  ok++
  console.log('✅ ' + ok + '. ' + nombre)
}

test('bnc-webhook sigue guardando en bnc_notificaciones ANTES de filtrar el WhatsApp',
  src.indexOf('from("bnc_notificaciones").insert') < src.indexOf('esTraspasoInterno'))
test('Detecta traspasos internos por RIF propio J295661070 y por cuentas propias',
  src.includes('RIF_PROPIO = "J295661070"') && src.includes('CUENTAS_PROPIAS_FALLBACK'))
test('Deja rastro explícito en logs y respuesta cuando omite el WhatsApp',
  src.includes('traspaso interno omitido de WhatsApp') && src.includes('motivo: "traspaso_interno"'))
test('No filtra a la Alcaldía (G200060204 / V000000000) ni a terceros',
  !src.includes('G200060204') && !src.includes('V000000000'))

console.log('\nTodo en verde (' + ok + ')')
