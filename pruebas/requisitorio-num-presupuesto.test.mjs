import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const appJs = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const aprobarHtml = fs.readFileSync(new URL('../aprobar.html', import.meta.url), 'utf8');
const appHtml = fs.readFileSync(new URL('../app.html', import.meta.url), 'utf8');

test('reqCotizarUI incluye campo manual N° de presupuesto y aclara 3 cotizaciones optativas', () => {
  assert.match(appJs, /id="rc-num'\+n\+'"/, 'Falta input rc-num en reqCotizarUI');
  assert.match(appJs, /las 3 cotizaciones son optativas; con 1 basta para pedir firma/, 'Falta texto aclaratorio de 3 cotizaciones optativas');
});

test('reqGuardarCotizaciones envía num_presupuesto al RPC req_cotizar', () => {
  assert.match(appJs, /num_presupuesto:\(gv\('rc-num'\+n\)\|\|''\)\.trim\(\)\|\|null/, 'Falta enviar num_presupuesto en reqGuardarCotizaciones');
});

test('cargarOrdenesServicio mapea num_presupuesto y Orden de Compra/Servicio lo imprime', () => {
  assert.match(appJs, /numPresupuesto:x\.num_presupuesto\|\|''/, 'Falta mapear numPresupuesto en cargarOrdenesServicio');
  assert.match(appJs, /N° Presupuesto aprobado<\/td>/, 'Falta fila N° Presupuesto aprobado en _osImprimirCompra');
  assert.match(appJs, /N° Presupuesto aprobado:<\/b>/, 'Falta N° Presupuesto aprobado en _osImprimirOrden');
  assert.match(appJs, /📄 Presup\. N° /, 'Falta badge Presup. N° en renderOrdenesServicio');
});

test('reqImprimir y aprobar.html muestran el número de presupuesto', () => {
  assert.match(appJs, /dato\('N° Presupuesto aprobado', elegida\.num_presupuesto\)/, 'Falta N° Presupuesto aprobado en reqImprimir');
  assert.match(aprobarHtml, /Presupuesto N° <b>' \+ esc\(o\.num_presupuesto\)/, 'Falta Presupuesto N° en aprobar.html');
  assert.match(appHtml, /app\.js\?v=[^"']*20261206-req-presupuesto/, 'Falta bump de versión ?v= en app.html');
});
