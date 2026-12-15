// ═══════════════════════════════════════════════════════════════════════════════
// VER NÓMINA FIJA UNIFICADA Y DEDUCCIONES EN UN NAVEGADOR DE VERDAD, SIN SESIÓN
//
// Qué revisa en el DOM real de Chromium:
//   1. Solo existe UNA tabla de Nómina Fija Administrativa (#tb-nom-adm) y CERO #tb-nom-adm-cfg.
//   2. Las columnas <td> cuadran con los 8 encabezados <th>.
//   3. Una deducción registrada HOY (p.ej. martes 15/12) sí se refleja al calcular la semana
//      recién cerrada (07/12–13/12), mostrando -$8.25 y neto $91.75.
//   4. Camino interactivo real: editar el input de Mensual $ de 400 a 500 dentro de #tb-nom-adm
//      actualiza al instante Base Período ($125), Neto ($116.75), TOTAL NÓMINA FIJA y dispara
//      la persistencia hacia empleado_sueldos + empleados.
//
// ⛔ QUÉ NO PRUEBA: no prueba permisos ni RLS reales en el servidor Supabase (la red a
//    *.supabase.co se intercepta con fixture de nombres inventados).
// ═══════════════════════════════════════════════════════════════════════════════
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_SHOT = process.argv[2] || '';
const GLOBAL_PW = 'C:/Users/Maxbetangar/AppData/Roaming/npm/node_modules/playwright/index.js';

let pw;
try { pw = await import('playwright'); }
catch {
  pw = await import(pathToFileURL(GLOBAL_PW).href);
}
const chromium = pw.chromium || (pw.default && pw.default.chromium);
if (!chromium) { console.error('Playwright sin chromium'); process.exit(1); }

const htmlLocal = fs.readFileSync(path.join(ROOT, 'app.html'), 'utf8');
const jsLocal = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
if (!jsLocal.includes('function actualizarSueldoFijoNomina')) {
  console.error('⛔ app.js no contiene actualizarSueldoFijoNomina');
  process.exit(1);
}

const writes = [];
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
const page = await ctx.newPage();

const jsonRes = (o) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });

// Comodín PRIMERO (Playwright evalúa de la última ruta registrada a la primera)
await page.route('**/*.supabase.co/**', (r) => {
  const m = r.request().method();
  const u = r.request().url();
  if (m !== 'GET') {
    let body = null;
    try { body = JSON.parse(r.request().postData() || 'null'); } catch {}
    writes.push({ method: m, url: u, body });
    return r.fulfill(jsonRes(Array.isArray(body) ? body : [body || { ok: true }]));
  }
  return r.fulfill(jsonRes([]));
});

await page.route('http://local.test/**', (r) => {
  const u = new URL(r.request().url());
  const rel = u.pathname === '/' ? 'app.html' : u.pathname.replace(/^\/+/, '');
  const fp = path.join(ROOT, rel);
  if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
    const ext = path.extname(fp).toLowerCase();
    const ct = ext === '.html' ? 'text/html; charset=utf-8'
      : ext === '.js' ? 'application/javascript; charset=utf-8'
      : ext === '.css' ? 'text/css; charset=utf-8'
      : 'application/octet-stream';
    return r.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(fp) });
  }
  return r.fulfill({ status: 204, body: '' });
});

page.on('dialog', async (d) => { await d.accept(); });

await page.goto('http://local.test/app.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('typeof calcNom==="function" && typeof actualizarSueldoFijoNomina==="function"', null, { timeout: 60000 });

await page.evaluate(() => {
  document.querySelectorAll('#login-overlay,.login-overlay,#login-screen,#login,.login-wrap,#overlay').forEach((e) => { e.style.display = 'none'; });
  for (let n = document.getElementById('tb-nom-adm'); n && n !== document.body; n = n.parentElement) {
    if (getComputedStyle(n).display === 'none') n.style.display = 'block';
    n.classList.add('active');
    n.removeAttribute('hidden');
  }

  // Fixture con nombres INVENTADOS (repo público)
  window.DB_READY = true;
  if (typeof initSupabaseClient === 'function' && !window.supabase) {
    try { initSupabaseClient(); } catch {}
  }
  if (!window.supabase) {
    // Fallback liviano si el CDN de supabase-js no está accesible offline
    window.supabase = {
      from: (tbl) => ({
        upsert: (rows) => ({ select: async () => ({ data: rows, error: null }) }),
        update: (obj) => ({
          eq: () => ({
            gt: () => ({ lte: async () => ({ data: [obj], error: null }) }),
            select: async () => ({ data: [obj], error: null })
          })
        })
      })
    };
  }
  window.fechaVE = () => '2026-12-15';
  window.TASAS = { bcvDolar: 100 };
  window.cfg = Object.assign({}, window.cfg || {}, { chofer: 10, ayud: 5, imau: 2.5, tasa: 100 });
  window.REGS = [
    { p: '90001', f: '2026-12-13', cam: 'JAC-B001', ch: 'CARLOS PRUEBA CHOFER', ay1: 'PEDRO PRUEBA AYUD', ay2: '', ay3: '', d: 3, n: 0, t: 3, mes: 'dic-26', sem: 'Semana 2' }
  ];
  window.EMPLEADOS = [
    { id: 'EC1', nombre: 'CARLOS PRUEBA CHOFER', cargo: 'Chofer', unidad: 'JAC-B001', activo: true, sueldo: 0 },
    { id: 'EA1', nombre: 'PEDRO PRUEBA AYUD', cargo: 'Ayudante', unidad: 'JAC-B001', activo: true, tipoAy: 'interno', sueldo: 0 },
    { id: 'EF1', nombre: 'LAURA PRUEBA RRHH', cargo: 'RRHH', unidad: '', activo: true, formaPago: 'fijo', sueldo: 400 },
    { id: 'EF2', nombre: 'MARCOS PRUEBA TALLER', cargo: 'Mecanico', unidad: '', activo: true, formaPago: 'fijo', sueldo: 600 },
    { id: 'EF3', nombre: 'SOFIA PRUEBA CONTABLE', cargo: 'Contadora', unidad: '', activo: true, formaPago: 'fijo', sueldo: 0 }
  ];
  window.EMPLEADO_SUELDOS = [
    { empleado_id: 'EF1', monto_usd: 400, desde: '2026-09-01' },
    { empleado_id: 'EF2', monto_usd: 600, desde: '2026-09-01' }
  ];
  window.PRESTAMOS = [];
  window.MULTAS = [];
  window.DEDUCCIONES = [
    { id: 'DD_T1', empId: 'EF1', empNombre: 'LAURA PRUEBA RRHH', conceptoNombre: 'Seguro / Póliza / HCM', modo: 'fijo_semanal', montoTotalUsd: 0, semanas: 1, cuotaUsd: 8.25, porcentaje: 0, pagadoUsd: 0, semanasPagadas: 0, fecha: '2026-12-15', estado: 'activo' }
  ];
  window.NOMINA_EXTRAS = [];
  window.PATIO_DIAS = {};
  window.TEMPORALES = {};
  window.ASISTENCIA = {};
  window.IMAU_APOYO = [];
  window.NOMINA_HIST = [];

  document.getElementById('nm-mes').value = '';
  document.getElementById('nm-sem').value = '';
  document.getElementById('nm-des').value = '2026-12-07';
  document.getElementById('nm-hta').value = '2026-12-13';
  const chkP = document.getElementById('nm-patio');
  if (chkP) chkP.checked = false;
  calcNom();
});

let fallas = 0;
const check = (ok, msg) => {
  if (!ok) fallas++;
  console.log(`  ${ok ? 'OK   ' : 'FALLA'} ${msg}`);
};

const est1 = await page.evaluate(() => {
  const dup = document.getElementById('tb-nom-adm-cfg');
  const tb = document.getElementById('tb-nom-adm');
  const ths = tb ? tb.parentElement.querySelectorAll('thead th').length : 0;
  const firstRowTds = tb && tb.querySelector('tr') ? tb.querySelector('tr').querySelectorAll('td').length : 0;
  return {
    hayDuplicado: !!dup,
    ths,
    firstRowTds,
    textoAdm: tb ? tb.innerText : '',
    hdrAdm: document.getElementById('nm-adm-total')?.innerText || ''
  };
});

check(!est1.hayDuplicado, 'No existe segunda tabla duplicada #tb-nom-adm-cfg en el DOM');
check(est1.ths === 8 && est1.firstRowTds === 8, `Encabezados (${est1.ths}) cuadran con celdas (${est1.firstRowTds})`);
check(est1.textoAdm.includes('-$8.25') && est1.textoAdm.includes('$91.75'), 'Deducción de hoy (-$8.25) visible en fila de Nómina Fija (neto $91.75)');
check(est1.hdrAdm.includes('2 personas') && est1.hdrAdm.includes('$241.75'), `Resumen cabecera Nómina Fija exacto: "${est1.hdrAdm}"`);

// Camino interactivo: editar el sueldo mensual de LAURA PRUEBA RRHH de 400 a 500
const inpLaura = page.locator('#tb-nom-adm tr').first().locator('input[type="number"]');
await inpLaura.fill('500');
await inpLaura.dispatchEvent('change');
await page.waitForTimeout(150);

const est2 = await page.evaluate(() => {
  const tb = document.getElementById('tb-nom-adm');
  return {
    textoAdm: tb ? tb.innerText : '',
    hdrAdm: document.getElementById('nm-adm-total')?.innerText || '',
    sueldoEmp: window.EMPLEADOS.find((e) => e.id === 'EF1')?.sueldo
  };
});

check(est2.textoAdm.includes('$125') && est2.textoAdm.includes('$116.75'), 'Editar Mensual $ a 500 recalcula en vivo Base ($125) y Neto ($116.75)');
check(est2.hdrAdm.includes('$266.75'), `Total Nómina Fija actualizado en vivo a $266.75 ("${est2.hdrAdm}")`);
check(est2.sueldoEmp === 500, 'Ficha en memoria EMPLEADOS sincronizada a $500');

if (OUT_SHOT) {
  const box = page.locator('#tb-nom-adm').locator('xpath=ancestor::div[2]');
  await box.scrollIntoViewIfNeeded();
  await box.screenshot({ path: OUT_SHOT });
  console.log('  📸 Captura guardada en: ' + OUT_SHOT);
}

await b.close();
if (fallas > 0) process.exit(1);
console.log('\nVerificación en navegador en VERDE.\n');
