import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const choferHtml = readFileSync(new URL('../chofer.html', import.meta.url), 'utf8')

test('CL_SIN_ODOMETRO está declarada en chofer.html (evita ReferenceError al cerrar jornada)', () => {
  assert.match(choferHtml, /\b(var|let|const)\s+CL_SIN_ODOMETRO\s*=/, 'CL_SIN_ODOMETRO debe estar declarada')
})

test('guardarChecklist captura excepciones inesperadas sin fallar en silencio', () => {
  const ini = choferHtml.indexOf('async function guardarChecklist()')
  const fin = choferHtml.indexOf('async function _guardarChecklist()')
  assert.ok(ini > 0 && fin > ini, 'No se encontró guardarChecklist()')
  const bloque = choferHtml.slice(ini, fin)
  assert.ok(bloque.includes('catch(err)'), 'guardarChecklist() debe tener catch(err)')
  assert.ok(bloque.includes('_CL_ULT_AVISO'), 'guardarChecklist() debe registrar el error en _CL_ULT_AVISO')
  assert.ok(bloque.includes("mostrarToast('No se pudo guardar:"), 'guardarChecklist() debe mostrar toast de error al chofer')
})

test('_clAvisarBloqueo solo promete aviso a oficina/administración cuando el servidor confirma aviso=true', () => {
  assert.ok(choferHtml.includes('b._avisoReal = !!(r && r.data && r.data.aviso === true)'), '_bloqMandar debe capturar r.data.aviso')
  assert.ok(choferHtml.includes('_entrada._avisoReal'), '_clAvisarBloqueo debe exigir confirmación real del servidor')
})
