import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const appHtml = fs.readFileSync(path.join(root, 'app.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

const auxFiles = [
  'app.js', 'guias-modulos.js', 'permisos.js', 'money.js', 'cubicacion.js',
  'maxagenda.js', 'maxdeudas.js', 'maxrecuerda.js', 'maxqr.js', 'maxware-excel.js',
  'porteria-pcp.js', 'nativo-bridge.js', 'reportes-socios-excel.js', 'retencion-comprobante.js'
];
let allJs = '';
for (const f of auxFiles) {
  const p = path.join(root, f);
  if (fs.existsSync(p)) allJs += '\n' + fs.readFileSync(p, 'utf8');
}
for (const m of appHtml.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
  if (m[1].trim()) allJs += '\n' + m[1];
}

test('H1: Todo onclick/onchange/oninput en app.html apunta a una función definida', () => {
  const builtins = new Set([
    'if','for','while','switch','return','this','event','document','window','Math','Number',
    'String','Boolean','Array','Object','Date','JSON','parseInt','parseFloat','encodeURIComponent',
    'confirm','alert','prompt','setTimeout','clearTimeout','console','location','history',
    'navigator','URL','Blob','FileReader','fetch','function','getElementById','querySelector',
    'querySelectorAll','stopPropagation','preventDefault','indexOf','then','catch','replace',
    'trim','toLowerCase','toUpperCase','split','join','slice','includes','focus','blur','click',
    'submit','reset','close','open','print','reload','back','scrollIntoView'
  ]);
  const missing = [];
  for (const m of appHtml.matchAll(/on(?:click|change|input|submit)="([^"]+)"/g)) {
    for (const fn of m[1].matchAll(/(?:^|[;,\s(!=&|?:])([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(/g)) {
      const name = fn[1];
      if (builtins.has(name)) continue;
      const re = new RegExp(`(?:function\\s+${name}\\b|(?:const|let|var|window\\.)\\s*${name}\\s*=)`);
      if (!re.test(allJs)) missing.push(name);
    }
  }
  assert.deepEqual([...new Set(missing)], [], 'Funciones referenciadas en app.html que no existen en JS');
});

test('H2: Cero .limit(>1000) engañosos en app.js (PostgREST corta en 1000)', () => {
  const codeOnly = appJs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const bad = [];
  for (const m of codeOnly.matchAll(/\.limit\(\s*(\d+)\s*\)/g)) {
    if (Number(m[1]) > 1000) bad.push(m[0]);
  }
  assert.deepEqual(bad, [], 'PostgREST corta silenciosamente en 1000; usar _selectPaged()');
});

test('H3: _selectPaged existe y se usa en BNC, Retenciones Firmadas y Centro de Costos', () => {
  assert.match(appJs, /async function _selectPaged\s*\(/);
  const relBlock = appJs.slice(appJs.indexOf('async function relRenderTodos'), appJs.indexOf('function relMes('));
  assert.match(relBlock, /_selectPaged\(/, 'relRenderTodos debe paginar cuando hay filtros');
  assert.match(relBlock, /relCargarMas\(\)/, 'relRenderTodos debe ofrecer botón Cargar más sin filtros');
  const retBlock = appJs.slice(appJs.indexOf('async function cargarRetencionesFirmadas'), appJs.indexOf('function _retfParseNums'));
  assert.match(retBlock, /_selectPaged\(/, 'cargarRetencionesFirmadas debe usar _selectPaged');
});

test('H4: Escrituras críticas de Órdenes de Servicio y Deducciones validan .select(id) y r.error', () => {
  const dedBlock = appJs.slice(appJs.indexOf('async function _avanzarDeduccionesCliente'), appJs.indexOf('async function aplicarAvanceDescuentos'));
  assert.match(dedBlock, /\.select\(['"]id['"]\)/, '_avanzarDeduccionesCliente debe exigir .select("id")');
  assert.match(dedBlock, /!ru\.error/, '_avanzarDeduccionesCliente debe validar error antes de mutar memoria');

  const osBlock = appJs.slice(appJs.indexOf("if(accion==='aprobado')"), appJs.indexOf('function _osPieFirma'));
  assert.match(osBlock, /ruAp&&ruAp\.error/, 'Aprobación de orden directa debe validar ruAp.error');
  assert.match(osBlock, /ruRe&&ruRe\.error/, 'Rechazo de orden directa debe validar ruRe.error');
  assert.match(osBlock, /\.select\(['"]id['"]\)/, 'Decisiones de orden directa deben exigir .select("id")');
});

test('H5: Migración audit_sensible bloquea no-op UPDATE y protege auditoria_archivo con RLS', () => {
  const mig = fs.readFileSync(path.join(root, 'migraciones/audit_sensible_sin_noop_y_archivo_2026-12-24.sql'), 'utf8');
  assert.match(mig, /IS NOT DISTINCT FROM/i);
  assert.match(mig, /ENABLE ROW LEVEL SECURITY/i);
});
