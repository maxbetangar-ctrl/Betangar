// Reemplazado el 2026-12-29 por el régimen CFO Lunes-Domingo fijo + Pre-Cierre de Lunes
// (autorizado por Máximo Betancourt tras descartar los micro-ciclos erráticos pago-a-pago).
// Se conserva la verificación histórica de la migración del 25/11 y se valida que el motor
// vigente en producción sea el estándar CFO Lunes-Domingo (`resumen_socios_cfo_lunes_domingo_2026-12-29.sql`).
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const sqlHist = readFileSync('migrations/ciclo_alcaldia_pago_a_pago_2026-11-25.sql', 'utf8')
const sqlCfo = readFileSync('migraciones/resumen_socios_cfo_lunes_domingo_2026-12-29.sql', 'utf8')
const fn = readFileSync('supabase/functions/resumen-socios/index.ts', 'utf8')
const app = readFileSync('app.js', 'utf8')
const html = readFileSync('app.html', 'utf8')

let ok = 0
function test(nombre, cond) {
  assert.ok(cond, 'FALLO: ' + nombre)
  ok++
  console.log('✅ ' + ok + '. ' + nombre)
}

test('Migración histórica 25/11 se conserva intacta en el repositorio',
  sqlHist.includes('function public.btg_es_pago_abre_ciclo') && sqlHist.includes("'0 13 * * *'"))
test('Migración CFO 29/12 fija semana invariable Lunes a Domingo (7 días) con aduana precierre_lunes',
  sqlCfo.includes('function public.btg_ciclo_alcaldia_listo') &&
  sqlCfo.includes("'precierre_lunes'") &&
  sqlCfo.includes("'semana_cerrada'") &&
  sqlCfo.includes('7 as dias'))
test('Edge function en envío automático consulta btg_ciclo_alcaldia_listo y ejecuta precierre los lunes',
  fn.includes('rpc("btg_ciclo_alcaldia_listo")') &&
  fn.includes('ciclo.motivo === "precierre_lunes"') &&
  fn.includes('ejecutarPrecierreLunes') &&
  fn.includes('!ciclo.listo'))
test('Edge function en acuse=1 evita falsa alarma cuando la semana no está lista',
  fn.includes('!estado?.listo') && fn.includes('habia semana lista y no hubo corrida'))
test('app.js maneja estados CFO (precierre_lunes, semana_ya_enviada) y bloques de tesorería/posición',
  app.includes("c.arranque==='precierre_lunes'") &&
  app.includes('r.tesoreria&&r.tesoreria.operativa') &&
  app.includes("/^(al |cuando |no |est)/i.test(cuando)"))
test('app.html tiene cache-buster actualizado',
  /app\.js\?v=2026\d{4}[^"']*/.test(html))

console.log('\nTodo en verde (' + ok + ')')
