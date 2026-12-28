// Verifica que el 24 de diciembre (Nochebuena) y los feriados nacionales 2026–2027
// se reconozcan como feriado (1.5×) en el cálculo real de app.js.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8')

const iniArr = src.indexOf('var FERIADOS_NACIONALES=')
assert.ok(iniArr >= 0, 'Debe existir FERIADOS_NACIONALES en app.js')
const finArr = src.indexOf('];', iniArr)
assert.ok(finArr > iniArr, 'Debe cerrar el arreglo FERIADOS_NACIONALES')
const arrCode = src.slice(iniArr, finArr + 2)

const iniFn = src.indexOf('function _esDomingoOferiado(')
assert.ok(iniFn >= 0, 'Debe existir _esDomingoOferiado en app.js')
const finFn = src.indexOf('\n}', iniFn)
const fnCode = src.slice(iniFn, finFn + 2)

const { FERIADOS_NACIONALES, _esDomingoOferiado } = new Function(
  `${arrCode}\n${fnCode}\nreturn { FERIADOS_NACIONALES, _esDomingoOferiado }`
)()

describe('Feriados nacionales y recargo 1.5×', () => {
  it('incluye el 24 de diciembre de 2026 y 2027 como feriado (1.5×)', () => {
    assert.ok(FERIADOS_NACIONALES.includes('2026-12-24'), '2026-12-24 debe ser feriado')
    assert.ok(FERIADOS_NACIONALES.includes('2027-12-24'), '2027-12-24 debe ser feriado')
    assert.equal(_esDomingoOferiado('2026-12-24'), true)
    assert.equal(_esDomingoOferiado('2027-12-24'), true)
  })

  it('mantiene Navidad, Fin de Año y Año Nuevo 2027 como feriados (1.5×)', () => {
    for (const f of ['2026-12-25', '2026-12-31', '2027-01-01', '2027-12-25', '2027-12-31']) {
      assert.equal(_esDomingoOferiado(f), true, `${f} debe pagar 1.5×`)
    }
  })

  it('reconoce domingos como 1.5× y días hábiles normales como 1×', () => {
    assert.equal(_esDomingoOferiado('2026-12-27'), true, 'domingo 27/12/2026 debe pagar 1.5×')
    assert.equal(_esDomingoOferiado('2026-12-23'), false, 'miércoles 23/12/2026 es día hábil normal')
    assert.equal(_esDomingoOferiado('2026-12-28'), false, 'lunes 28/12/2026 es día hábil normal')
  })
})
