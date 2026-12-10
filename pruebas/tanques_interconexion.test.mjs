import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const appJs = readFileSync(new URL('../app.js', import.meta.url), 'utf8')
const appHtml = readFileSync(new URL('../app.html', import.meta.url), 'utf8')

function cargarMotorTanques() {
  const ini = appJs.indexOf('// ── MOTOR UNIFICADO DE SALDOS POR TANQUE DEL GALPÓN')
  const fin = appJs.indexOf('function renderDesgloseTanquesGalpon')
  assert.ok(ini > 0 && fin > ini, 'No se encontró el bloque del motor unificado de tanques en app.js')
  const codigo = appJs.slice(ini, fin)
  const ctx = { window: {} }
  vm.createContext(ctx)
  vm.runInContext(codigo, ctx)
  return ctx
}

test('normaliza los IDs de tanque entre tablas (tanque-galpon-1 === galpon_1)', () => {
  const { _normTanqueGalpon } = cargarMotorTanques()
  assert.equal(_normTanqueGalpon('tanque-galpon-1'), 'galpon_1')
  assert.equal(_normTanqueGalpon('galpon_1'), 'galpon_1')
  assert.equal(_normTanqueGalpon('Galpón 1'), 'galpon_1')
  assert.equal(_normTanqueGalpon('tanque-galpon-2'), 'galpon_2')
  assert.equal(_normTanqueGalpon('galpon_2'), 'galpon_2')
  assert.equal(_normTanqueGalpon('Galpón 2'), 'galpon_2')
  assert.equal(_normTanqueGalpon('estacion'), '')
  assert.equal(_normTanqueGalpon('sin_confirmar'), '')
})

test('calcula saldos por tanque y trasvase Galpón 1 <-> Galpón 2 debita origen y suma destino', () => {
  const { calcularSaldosTanquesGalpon } = cargarMotorTanques()
  const r = calcularSaldosTanquesGalpon({
    corte: '2026-07-10',
    gasoil: [
      { f: '2026-03-05', cam: 'COMPRA · Tumaca', lit: 2000, src: 'Tumaca', tipo_operacion: 'compra', tanque: 'galpon_1' },
      { f: '2026-06-01', cam: 'JAC-B001', lit: 500, src: 'Tumaca' }, // pre-corte: resta de galpon_1
      { f: '2026-08-01', cam: 'JAC-B001', lit: 999, src: 'Tumaca' }, // post-corte: se ignora (vive en surtidas)
      { f: '2026-04-01', cam: 'JAC-B002', lit: 200, src: 'estacion' } // estación: no toca galpón
    ],
    devoluciones: [
      { fecha: '2026-12-09', cam: 'JAC-B002', tanque: 'tanque-galpon-1', litros: 420, validado_estado: 'pendiente' },
      { fecha: '2026-12-09', cam: 'JAC-B003', tanque: 'tanque-galpon-1', litros: 100, validado_estado: 'rechazado' }
    ],
    surtidas: [
      { fecha: '2026-12-09', cam: 'JAC-B010', tanque: 'galpon_1', litros: 340, validado_estado: 'pendiente', anulada: false },
      { fecha: '2026-12-09', cam: 'JAC-B011', tanque: 'galpon_1', litros: 250, validado_estado: 'rechazado', anulada: true }
    ],
    salidas: [
      { fecha: '2026-11-30', tanque: 'galpon_1', litros: 180, destino: 'Planta eléctrica', validado_estado: 'validado' }
    ],
    trasvasesTanque: [
      { fecha: '2026-12-10', tanque_origen: 'galpon_1', tanque_destino: 'galpon_2', litros: 500, validado_estado: 'validado' },
      { fecha: '2026-12-10', tanque_origen: 'galpon_2', tanque_destino: 'galpon_1', litros: 75, validado_estado: 'rechazado' }
    ]
  })
  // Galpón 1: +2000 comp +420 dev -500 hist -340 surt -180 patio -500 trasv = 900 L
  assert.equal(r.galpon_1.saldo, 900)
  assert.equal(r.galpon_1.trasvOut, 500)
  // Galpón 2: +500 trasv = 500 L (el trasvase rechazado de 75 L no cuenta)
  assert.equal(r.galpon_2.saldo, 500)
  assert.equal(r.galpon_2.trasvIn, 500)
  // Total combinado: 900 + 500 = 1400 L (invariante al trasvase entre tanques)
  assert.equal(r.total, 1400)
})

test('UI y persistencia conectan todos los movimientos al motor de saldos', () => {
  assert.ok(appHtml.includes('id="tank-desglose-galpon"'), 'Falta #tank-desglose-galpon en app.html')
  assert.ok(appHtml.includes('id="gcomp-tanque"'), 'Falta selector #gcomp-tanque en Compra de Combustible')
  assert.ok(appHtml.includes('id="comb-tab-t2t"') && appHtml.includes('id="comb-panel-t2t"'), 'Falta pestaña Galpón <-> Galpón en app.html')
  assert.ok(appJs.includes("from('trasvases_tanque')"), 'app.js debe leer/escribir trasvases_tanque')
  const llamadas = (appJs.match(/cargarSaldosTanquesGalpon\(/g) || []).length
  assert.ok(llamadas >= 7, `Se esperaban >=7 conexiones a cargarSaldosTanquesGalpon(), encontradas ${llamadas}`)
})
