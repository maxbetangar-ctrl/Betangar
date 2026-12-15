import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cub = require('../cubicacion.js');
const app = require('../test/harness.js');

const appHtml = fs.readFileSync(new URL('../app.html', import.meta.url), 'utf8');
const appJs = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const choferHtml = fs.readFileSync(new URL('../chofer.html', import.meta.url), 'utf8');
const guiasJs = fs.readFileSync(new URL('../guias-modulos.js', import.meta.url), 'utf8');
const recibirHtml = fs.readFileSync(new URL('../recibir.html', import.meta.url), 'utf8');
const recordarHtml = fs.readFileSync(new URL('../recordar.html', import.meta.url), 'utf8');

let ok = 0;
function check(name, fn) {
  fn();
  ok++;
  console.log('  ✓ ' + name);
}

console.log('\nConectividad, calibración 582 L y deducciones configurables:');

check('1. Calibración JAC 1131 da exactamente 582,00 L en 52,5 cm con ancla entera en 53', () => {
  const m = { ancho_cm: 60, alto_cm: 52.5, largo_cm: 199 };
  const r = cub.radioQueDaLaCapacidad(m, 582);
  assert.equal(r, 16.2034);
  m.radio_cm = r;
  const t = cub.tablaCubicacion('redondeado', m, 52.5);
  assert.equal(t['52.5'], undefined, 'No debe incluir clave decimal 52.5 para mantener paridad con SQL floor/ceil');
  assert.equal(t[52], 578.72);
  assert.equal(t[53], 585.28);
  const interp525 = Math.round((t[52] + (t[53] - t[52]) * 0.5) * 100) / 100;
  assert.equal(interp525, 582);
  assert.ok(choferHtml.includes('52:578.72,53:585.28'), 'chofer.html debe llevar espejo exacto de 582 L');
});

check('2. Cero rastros de IA/Gemini/robot en app.html y app.js, y marca Betangar en recibir.html', () => {
  assert.equal(/🤖|Gemini|inteligencia artificial|Reporte IA/i.test(appHtml), false);
  assert.equal(/🤖|Gemini|inteligencia artificial|Reporte IA/i.test(appJs), false);
  assert.equal(/FlotaMax/i.test(recibirHtml), false);
  assert.ok(recibirHtml.includes('BETANGAR'));
});

check('3. recordar.html no auto-confirma al cargar (requiere clic humano)', () => {
  assert.ok(recordarHtml.includes('mostrarBotonConfirmar') && recordarHtml.includes('confirmarAhora'), 'Debe tener botón de confirmación en 2 pasos');
});

check('4. _rsPintar tolera divisas_compradas como objeto y c.detalle como objeto sin TypeError', () => {
  let rendered = '';
  const origG = app.g;
  app.g = (id) => (id === 'rs-numeros' ? { set innerHTML(v) { rendered = v; } } : null);
  try {
    app._rsPintar({
      entro: {
        alcaldia: [{ fecha: '2026-12-01', detalle: { n: 2, pata: 'fiel' }, bs: 100000, usd: 200 }],
        otros: [],
        total_usd: 200
      },
      salio_gasto: { por_categoria: [], total_usd: 50 },
      salio_no_gasto: { camiones: [], divisas_sin_destino: [], total_usd: 100 },
      divisas_compradas: { usd: 100, operaciones: 3, bs: 50000 },
      saldo_usd: 50,
      proveedores: [],
      avisos: {}
    });
  } finally {
    app.g = origG;
  }
  assert.equal(rendered.includes('[object Object]'), false, 'No debe imprimir [object Object]');
  assert.ok(rendered.includes('Compras de divisas en banco (3 op.)'));
  assert.ok(rendered.includes('2 cobro(s) (fiel 10%)'));
});

check('5. calcNom conecta sueldos fijos de EMPLEADOS/EMPLEADO_SUELDOS, respeta rango 7 días sin multiplicar x4 y descuenta préstamos + deducciones configurables', () => {
  const vals = { 'nm-mes': '', 'nm-sem': '', 'nm-des': '2026-12-01', 'nm-hta': '2026-12-07' };
  const origGv = app.gv;
  const origG = app.g;
  app.gv = (id) => (id in vals ? vals[id] : '');
  app.g = (id) => (id === 'nm-patio' ? { checked: false } : null);
  try {
    app.REGS = [
      { p: '09001', f: '2026-12-02', cam: 'JAC-B001', ch: 'CARLOS CHOFER', ay1: 'PEDRO AYUDANTE', ay2: '', ay3: '', ap1: '', ap2: '', d: 4, n: 0, t: 4, mes: 'dic-26', sem: 'Semana 1' }
    ];
    app.EMPLEADOS = [
      { id: 'E1', nombre: 'CARLOS CHOFER', cargo: 'Chofer', unidad: 'JAC-B001', activo: true, tipoAy: '', sueldo: 0 },
      { id: 'E2', nombre: 'PEDRO AYUDANTE', cargo: 'Ayudante', unidad: 'JAC-B001', activo: true, tipoAy: 'interno', sueldo: 0 },
      { id: 'E3', nombre: 'MARIA ADMIN', cargo: 'Administradora', unidad: '', activo: true, tipoAy: '', formaPago: 'fijo', sueldo: 0 },
      { id: 'E4', nombre: 'JUAN MECANICO', cargo: 'Mecanico', unidad: '', activo: true, tipoAy: '', formaPago: 'fijo', sueldo: 600 }
    ];
    app.EMPLEADO_SUELDOS = [
      { empleado_id: 'E3', monto_usd: 800, desde: '2026-09-01' }
    ];
    app.cfg = Object.assign({}, app.cfg || {}, { chofer: 10, ayud: 5, imau: 2.5, tasa: 100 });
    app.TASAS = { bcvDolar: 100 };
    app.NOM_ADM = [{ cargo: 'FANTASMA VIEJO', monto: 9999 }];
    app.PRESTAMOS = [
      { id: 'PR1', empId: 'E3', empNombre: 'MARIA ADMIN', estado: 'activo', mes: '', cuotaUsd: 25, semanas: 4, semanasPagadas: 0, montoUsd: 100 }
    ];
    app.MULTAS = [];
    app.DEDUCCIONES = [
      { id: 'DD1', empId: 'E1', empNombre: 'CARLOS CHOFER', conceptoNombre: 'Uniforme', modo: 'cuotas', montoTotalUsd: 20, semanas: 2, cuotaUsd: 10, porcentaje: 0, pagadoUsd: 0, semanasPagadas: 0, fecha: '2026-12-01', estado: 'activo' },
      { id: 'DD2', empId: 'E3', empNombre: 'MARIA ADMIN', conceptoNombre: 'Aporte 10%', modo: 'porcentaje', montoTotalUsd: 0, semanas: 1, cuotaUsd: 0, porcentaje: 10, pagadoUsd: 0, semanasPagadas: 0, fecha: '2026-12-01', estado: 'activo' },
      { id: 'DD3', empId: 'E4', empNombre: 'JUAN MECANICO', conceptoNombre: 'Comedor', modo: 'fijo_semanal', montoTotalUsd: 0, semanas: 1, cuotaUsd: 15, porcentaje: 0, pagadoUsd: 0, semanasPagadas: 0, fecha: '2026-12-01', estado: 'activo' },
      { id: 'DD4', empId: 'E2', empNombre: 'PEDRO AYUDANTE', conceptoNombre: 'Vale único', modo: 'unico', montoTotalUsd: 5, semanas: 1, cuotaUsd: 5, porcentaje: 0, pagadoUsd: 0, semanasPagadas: 0, fecha: '2026-12-01', estado: 'activo' }
    ];
    app.NOMINA_EXTRAS = [];
    app.PATIO_DIAS = {};
    app.TEMPORALES = {};
    app.ASISTENCIA = {};
    app.IMAU_APOYO = [];
    app.NOMINA_HIST = [];
    app.FICHAJES_SET = new Set();

    app.calcNom();
    const nom = app._ultimaNomina;

    // Chofer: 4 viajes * $10 = $40 - $10 uniforme = $30
    const ch = nom.choferes.find((x) => x.n === 'CARLOS CHOFER');
    assert.equal(ch.usd, 30);

    // Ayudante: 4 viajes * $5 = $20 - $5 vale único = $15
    const ay = nom.ayudantes.find((x) => x.n === 'PEDRO AYUDANTE');
    assert.equal(ay.usd, 15);

    // Administradora: $800/4 = $200 (NO $800!) - $25 préstamo - 10% ($20) = $155
    const maria = nom.adm.find((x) => x.n === 'MARIA ADMIN');
    assert.ok(maria, 'MARIA ADMIN debe entrar desde EMPLEADO_SUELDOS');
    assert.equal(maria.bruto, 200);
    assert.equal(maria.desc, 45);
    assert.equal(maria.usd, 155);

    // Mecánico: $600/4 = $150 - $15 comedor = $135
    const juan = nom.adm.find((x) => x.n === 'JUAN MECANICO');
    assert.equal(juan.bruto, 150);
    assert.equal(juan.usd, 135);

    // Fantasma de NOM_ADM no entra cuando EMPLEADOS tiene sueldos reales
    assert.equal(nom.adm.some((x) => x.n === 'FANTASMA VIEJO'), false);
    assert.equal(nom.totAdm, 290);
    assert.equal(nom._prestAplicar.length, 1);
    assert.equal(nom._dedAplicar.length, 4);
  } finally {
    app.gv = origGv;
    app.g = origG;
  }
});

check('6. GuiaModulo cubre p-deducciones y las secciones operativas', () => {
  assert.ok(guiasJs.includes("'p-deducciones'"));
  assert.ok(guiasJs.includes("'sec-operativo'"));
  assert.ok(guiasJs.includes("'sec-porteria'"));
  assert.ok(guiasJs.includes("'sec-mecanico'"));
});

check('7. Nómina Fija unificada (sin duplicado tb-nom-adm-cfg), editable en vivo y deducción registrada hoy aplica a semana recién cerrada', async () => {
  assert.equal(appHtml.includes('id="tb-nom-adm-cfg"'), false, 'No debe existir segunda tabla tb-nom-adm-cfg duplicada');
  assert.ok(appHtml.includes('id="tb-nom-adm"'), 'Debe existir la tabla única tb-nom-adm');

  const vals = { 'nm-mes': '', 'nm-sem': '', 'nm-des': '2026-12-07', 'nm-hta': '2026-12-13' };
  const origGv = app.gv;
  const origG = app.g;
  const origFechaVE = app.fechaVE;
  let tbAdmHtml = '';
  app.gv = (id) => (id in vals ? vals[id] : '');
  app.g = (id) => {
    if (id === 'nm-patio') return { checked: false };
    if (id === 'tb-nom-adm') return { set innerHTML(v) { tbAdmHtml = v; }, get innerHTML() { return tbAdmHtml; } };
    return null;
  };
  app.fechaVE = () => '2026-12-15';
  try {
    app.REGS = [
      { p: '09100', f: '2026-12-13', cam: 'JAC-B001', ch: 'CARLOS CHOFER', ay1: '', ay2: '', ay3: '', d: 2, n: 0, t: 2, mes: 'dic-26', sem: 'Semana 2' }
    ];
    app.EMPLEADOS = [
      { id: 'E1', nombre: 'CARLOS CHOFER', cargo: 'Chofer', unidad: 'JAC-B001', activo: true, tipoAy: '', sueldo: 0 },
      { id: 'E_RRHH', nombre: 'LAURA RECURSOS', cargo: 'RRHH', unidad: '', activo: true, tipoAy: '', formaPago: 'fijo', sueldo: 400 }
    ];
    app.EMPLEADO_SUELDOS = [
      { empleado_id: 'E_RRHH', monto_usd: 400, desde: '2026-09-03' }
    ];
    app.PRESTAMOS = [];
    app.MULTAS = [];
    app.DEDUCCIONES = [
      // Registrada el martes 15/12 mientras se cierra la semana del 07/12 al 13/12: DEBE reflejarse
      { id: 'DD_HOY', empId: 'E_RRHH', empNombre: 'LAURA RECURSOS', conceptoNombre: 'Seguro / Póliza / HCM', modo: 'fijo_semanal', montoTotalUsd: 0, semanas: 1, cuotaUsd: 8.25, porcentaje: 0, pagadoUsd: 0, semanasPagadas: 0, fecha: '2026-12-15', estado: 'activo' },
      // Programada a futuro (2027): NO debe aplicarse todavía
      { id: 'DD_FUT', empId: 'E_RRHH', empNombre: 'LAURA RECURSOS', conceptoNombre: 'Futuro', modo: 'fijo_semanal', montoTotalUsd: 0, semanas: 1, cuotaUsd: 50, porcentaje: 0, pagadoUsd: 0, semanasPagadas: 0, fecha: '2027-02-01', estado: 'activo' }
    ];

    app.calcNom();
    let rrhh = app._ultimaNomina.adm.find((x) => x.empId === 'E_RRHH');
    assert.ok(rrhh, 'RRHH debe estar en Nómina Fija');
    assert.equal(rrhh.bruto, 100);
    assert.equal(rrhh.desc, 8.25, 'Deducción registrada hoy debe descontarse al cerrar la semana previa');
    assert.equal(rrhh.usd, 91.75);
    assert.ok(tbAdmHtml.includes('actualizarSueldoFijoNomina'), 'La tabla única debe tener input editable de sueldo mensual');

    // Editar el sueldo fijo en vivo de $400 a $500 → base pasa a $125 y neto a $116.75 al instante
    await app.actualizarSueldoFijoNomina('E_RRHH', '500');
    rrhh = app._ultimaNomina.adm.find((x) => x.empId === 'E_RRHH');
    assert.equal(rrhh.mensual, 500);
    assert.equal(rrhh.bruto, 125);
    assert.equal(rrhh.desc, 8.25);
    assert.equal(rrhh.usd, 116.75);
  } finally {
    app.gv = origGv;
    app.g = origG;
    app.fechaVE = origFechaVE;
  }
});

console.log('\nTodo en verde (' + ok + ' comprobaciones)\n');
