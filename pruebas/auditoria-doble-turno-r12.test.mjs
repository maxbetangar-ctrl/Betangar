// Verifica que la auditoría de combustible (R12 y alertas de jornada) identifique,
// separe y cierre por TURNO exacto (diurno vs nocturno) cuando una unidad trabaja
// doble turno el mismo día (casos reales JAC-B005 y JAC-B007 del 26/12/2026).
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8')

function extraerFn(nombre) {
  const ini = src.indexOf('function ' + nombre + '(')
  assert.ok(ini >= 0, `Debe existir function ${nombre}`)
  let depth = 0, i = src.indexOf('{', ini), enStr = false, chStr = ''
  for (; i < src.length; i++) {
    const c = src[i]
    if (enStr) {
      if (c === '\\') { i++; continue }
      if (c === chStr) enStr = false
      continue
    }
    if (c === "'" || c === '"' || c === '`') { enStr = true; chStr = c; continue }
    if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) return src.slice(ini, i + 1) }
  }
  throw new Error('No cerró llave de ' + nombre)
}

describe('Auditoría de combustible — identificación y cierre por turno (doble turno mismo día)', () => {
  it('_acRevKey y _acTurnoDeCaso distinguen diurno y nocturno de la misma unidad y fecha', () => {
    const fnTurno = extraerFn('_acTurnoDeCaso')
    const fnKey = extraerFn('_acRevKey')
    const { _acTurnoDeCaso, _acRevKey } = new Function(
      `${fnTurno}\n${fnKey}\nreturn { _acTurnoDeCaso, _acRevKey }`
    )()

    const aDiurno = { cod: 'R12', cam: 'JAC-B007', fecha: '2026-12-26', turno: 'diurno', quien: 'JAVIER JOSE URDANETA FERNANDEZ' }
    const aNocturno = { cod: 'R12', cam: 'JAC-B007', fecha: '2026-12-26', turno: 'nocturno', quien: 'JAVIER JOSE URDANETA FERNANDEZ' }

    assert.equal(_acTurnoDeCaso(aDiurno), 'diurno')
    assert.equal(_acTurnoDeCaso(aNocturno), 'nocturno')
    assert.notEqual(_acRevKey(aDiurno), _acRevKey(aNocturno), 'Revisado no puede colisionar entre turnos del mismo día')
  })

  it('acAbrirCerrarChecklist selecciona el turno exacto y toma el nocturno del mismo día como próxima salida del diurno', () => {
    const fnAbrir = extraerFn('acAbrirCerrarChecklist')
    let modalTitulo = '', modalHtml = ''
    const AC_CK = [
      { id: 'id-b007-d', cam: 'JAC-B007', fecha: '2026-12-26', turno: 'diurno', conductor: 'JAVIER', hora_salida: '06:07', km_salida: '34313', km_entrada: null },
      { id: 'id-b007-n', cam: 'JAC-B007', fecha: '2026-12-26', turno: 'nocturno', conductor: 'JAVIER', hora_salida: '17:06', km_salida: '34439', km_entrada: null },
      { id: 'id-b007-27', cam: 'JAC-B007', fecha: '2026-12-27', turno: 'diurno', conductor: 'JAVIER', hora_salida: '06:10', km_salida: '34550', km_entrada: '34680' },
    ]
    const ctx = new Function('AC_CK', 'setModal', `
      var _AC_CK_EDIT = null;
      function _acPuedeCerrarKm(){ return true; }
      function _acNum(v){ var n=parseFloat(String(v==null?'':v).replace(',','.')); return isNaN(n)?null:n; }
      function _acFmt(v){ return String(v); }
      function _mEsc(s){ return String(s||''); }
      function formatFecha(f){ return f; }
      function openModal(t, h){ setModal(t, h); }
      ${fnAbrir}
      return {
        abrir: function(cam, f, tur){ acAbrirCerrarChecklist(cam, f, tur); return _AC_CK_EDIT; }
      };
    `)(AC_CK, (t, h) => { modalTitulo = t; modalHtml = h })

    const edN = ctx.abrir('JAC-B007', '2026-12-26', 'nocturno')
    assert.equal(edN.id, 'id-b007-n', 'Debe abrir el checklist nocturno exacto, no el diurno')
    assert.equal(edN.turno, 'nocturno')
    assert.equal(edN.kmS, 34439)
    assert.equal(edN.kmSig, 34550)
    assert.match(modalTitulo, /Nocturno/i)

    const edD = ctx.abrir('JAC-B007', '2026-12-26', 'diurno')
    assert.equal(edD.id, 'id-b007-d', 'Debe abrir el checklist diurno exacto')
    assert.equal(edD.turno, 'diurno')
    assert.equal(edD.kmS, 34313)
    assert.equal(edD.kmSig, 34439, 'La próxima salida del diurno debe ser el nocturno del mismo día')
    assert.match(modalHtml, /06:07/)
  })

  it('R12, botón de cierre en app.js y la Edge Function gemela incluyen el turno explícito', () => {
    assert.match(src, /add\('baja','R12','Checklist sin cerrar',\s*'La unidad '\+U\(j\.cam\)\+' \(turno '\+_tNom\+'\)/)
    assert.ok(src.includes("acAbrirCerrarChecklist(\\''+_mEsc(cam)+'\\',\\''+_mEsc(f)+'\\',\\''+_mEsc(_turR12)+'\\')"), 'El botón R12 debe pasar cam, fecha y turno')
    const efSrc = readFileSync(new URL('../supabase/functions/auditar-combustible/index.ts', import.meta.url), 'utf8')
    assert.ok(efSrc.includes('const etqTurno = (turnosU.length > 1 || turno === \'nocturno\')'), 'auditar-combustible debe etiquetar el turno en avisos WhatsApp')
  })
})
