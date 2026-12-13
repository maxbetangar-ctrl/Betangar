import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarEtiquetaEmpresa, esTipoSinEtiquetaLocal } from './etiqueta-empresa.ts';

test('soporte-* y tipos transversales NUNCA reciben la etiqueta ♻️ Betangar', () => {
  const tiposSoporte = [
    'soporte',
    'soporte-respuesta',
    'soporte-acuse',
    'soporte-cortesia',
    'soporte-saludo',
    'soporte-charla',
    'soporte-programado',
    'soporte-destino-roto',
    'soporte_escala',
    'torre-aviso',
    'geppetto-cobranza',
    'maxcanchas-reserva',
    'maxrecuerda',
  ];
  for (const tipo of tiposSoporte) {
    assert.equal(esTipoSinEtiquetaLocal(tipo), true, `debe excluir ${tipo}`);
    const out = aplicarEtiquetaEmpresa(
      '♻️ Betangar',
      'Buenas tardes, Sr. Elicindo. Ya revisamos su reporte en FLOTILLA.\n— Área de Servicio Técnico — Maxware',
      tipo,
    );
    assert.equal(out.includes('Betangar'), false, `no puede estampar Betangar en ${tipo}`);
  }
});

test('control positivo: avisos operativos propios SÍ conservan la etiqueta de la empresa', () => {
  for (const tipo of ['alerta', 'chofer', 'recordatorio', 'acceso', 'cumpleanos', '', null, undefined]) {
    assert.equal(esTipoSinEtiquetaLocal(tipo), false);
    const out = aplicarEtiquetaEmpresa('♻️ Betangar', 'Cambio de aceite próximo en unidad A12', tipo);
    assert.equal(out, '♻️ Betangar: Cambio de aceite próximo en unidad A12');
  }
});

test('no duplica etiqueta cuando el mensaje ya la trae al inicio', () => {
  const out = aplicarEtiquetaEmpresa('♻️ Betangar', '♻️ Betangar: Reporte diario listo', 'recordatorio');
  assert.equal(out, '♻️ Betangar: Reporte diario listo');
});
