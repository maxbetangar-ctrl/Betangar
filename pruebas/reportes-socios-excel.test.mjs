import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const appHtml = fs.readFileSync(new URL('../app.html', import.meta.url), 'utf8');
const rseJs = fs.readFileSync(new URL('../reportes-socios-excel.js', import.meta.url), 'utf8');
const appJs = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');

test('app.html incluye panel Reportes Excel para Socios y Programador de Pagos con logo.png y GuiaModulo colapsable', () => {
  assert.match(appHtml, /id="rse-panel"/);
  assert.match(appHtml, /id="rse-prog-panel"/);
  assert.match(appHtml, /src="logo\.png"/);
  assert.match(appHtml, /onclick="rseToggleGuia\(\)"/);
  assert.match(appHtml, /onclick="rseProgToggleGuia\(\)"/);
  assert.match(appHtml, /src="reportes-socios-excel\.js\?v=/);
});

test('reportes-socios-excel.js expone los 3 descargadores Excel, BCV del día, control Aporte Social/Fiel y Programador de Pagos', () => {
  assert.match(rseJs, /window\.rseDescargarInformeGestion\s*=/);
  assert.match(rseJs, /window\.rseDescargarCxP\s*=/);
  assert.match(rseJs, /window\.rseDescargarViajes\s*=/);
  assert.match(rseJs, /window\.rseGuardarCobro\s*=/);
  assert.match(rseJs, /window\.rseProgRecalc\s*=/);
  assert.match(rseJs, /window\.rseProgMonto\s*=/);
  assert.match(rseJs, /window\.rseProgGuardarBD\s*=/);
  assert.match(rseJs, /window\.rseProgModo\s*=/);
  assert.match(rseJs, /window\.rseProgOrdenToggle\s*=/);
  assert.match(rseJs, /window\.rseProgExportarExcel\s*=/);
  assert.match(rseJs, /socios_programacion_pagos/);
  assert.match(rseJs, /tasas_diarias/);
  assert.match(rseJs, /socios_reservas_semanales/);
  assert.match(rseJs, /guia_betangar_reportes_socios/);
  assert.match(rseJs, /guia_betangar_prog_pagos/);
});

test('switchFinTab inicializa Reportes para Socios al abrir la pestaña socios', () => {
  assert.match(appJs, /if\(t==='socios'\)\{renderResumenSocios\(\);if\(typeof rseInicializar==='function'\)rseInicializar\(\);\}/);
});
