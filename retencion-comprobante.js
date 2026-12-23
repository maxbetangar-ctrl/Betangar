// ═══════════════════════════════════════════════════════════════════════════════
// COMPROBANTES DE RETENCIÓN — los dos formularios legales, en bolívares
//
// ⛔ POR QUÉ EXISTE (02/11/2026). `imprimirComprobante()` sacaba un recibo interno
//    en DÓLARES, con el IVA y el ISLR mezclados en un solo papel y el porcentaje
//    en 0%, porque leía `cxp` (la deuda) en vez de `cxp_facturas` (la factura).
//    Ese papel no se le puede entregar a un proveedor ni presentar al SENIAT, y
//    por eso las retenciones se seguían haciendo por fuera, en GALAC.
//    Los montos del sistema SÍ eran correctos: coinciden al céntimo con el
//    comprobante 20260900000571 que GALAC emitió. Lo que faltaba era el papel.
//
// ⛔ SON DOS FORMULARIOS DISTINTOS Y NO SE PUEDEN MEZCLAR:
//      · IVA  — Providencia SNAT/2015/0049, art. 16. Nº = AAAAMM + 8 dígitos.
//      · ISLR — Decreto 1.808.                        Nº = AAAAMM + 10 dígitos.
//    Cada uno lleva SU PROPIO correlativo, y los dos son continuos: no se
//    reinician cada mes, sólo cambia el prefijo del período.
//
// ⛔ Y LOS CORRELATIVOS NO ARRANCAN EN 1. GALAC ya emitió hasta IVA 632 e
//    ISLR 201 (ambos en 10/2026). Dos series para el mismo RIF es un problema
//    fiscal, no un detalle: esto CONTINÚA la numeración.
//
// Las funciones de acá son puras: reciben datos y devuelven texto. Quien las
// llama es `app.js`, que pone los datos y abre la ventana de impresión.
// ═══════════════════════════════════════════════════════════════════════════════

// ── El RIF, que es lo que el SENIAT cruza ────────────────────────────────────
// Algoritmo oficial: pesos [4,3,2,7,6,5,4,3,2], el 4 va por la LETRA.
var RET_LETRAS_RIF = { V: 1, E: 2, J: 3, P: 4, G: 5, C: 3 };

function retDigitoVerificador(letra, ocho) {
  var pesos = [3, 2, 7, 6, 5, 4, 3, 2];
  var suma = (RET_LETRAS_RIF[letra] || 0) * 4;
  for (var i = 0; i < 8; i++) suma += Number(ocho[i]) * pesos[i];
  var dv = 11 - (suma % 11);
  return dv > 9 ? 0 : dv;
}

/** {ok, motivo, sugerido, formateado}. Un RIF corto NO se ve roto: se ve corto. */
function retRevisarRif(rif) {
  var limpio = String(rif || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!limpio) return { ok: false, motivo: 'no tiene RIF cargado' };
  var letra = limpio.charAt(0), nums = limpio.slice(1);
  if (!RET_LETRAS_RIF[letra]) return { ok: false, motivo: 'el RIF empieza por "' + letra + '", que no es un tipo válido' };
  if (!/^\d+$/.test(nums)) return { ok: false, motivo: 'el RIF tiene caracteres que no son dígitos' };
  if (nums.length === 8) {
    return { ok: false, motivo: 'al RIF le falta el dígito verificador',
             sugerido: letra + '-' + nums + '-' + retDigitoVerificador(letra, nums) };
  }
  if (nums.length !== 9) return { ok: false, motivo: 'el RIF tiene ' + nums.length + ' dígitos y deberían ser 9' };
  var dv = retDigitoVerificador(letra, nums.slice(0, 8));
  if (dv !== Number(nums.charAt(8))) {
    return { ok: false, motivo: 'el dígito verificador del RIF dice ' + nums.charAt(8) + ' y debería ser ' + dv,
             sugerido: letra + '-' + nums.slice(0, 8) + '-' + dv };
  }
  return { ok: true, formateado: letra + '-' + nums.slice(0, 8) + '-' + nums.charAt(8) };
}

// ── La razón social, que no es el nombre con el que la casa lo llama ─────────
/**
 * ⛔ `proveedores.nombre` lleva anotaciones internas —«(ATLAS)», «(E/S PALOTAL)»,
 *    «(COPERCA)»— para encontrarlo en una lista. Ninguna puede salir en un
 *    comprobante fiscal: medido contra los que Betangar ya emitió, ninguno la trae.
 *      sistema                      comprobante real
 *      HUMBERTO PACCINI (ATLAS)  →  HUMBERTO PACCINI
 *      INCONSUMMCA, C.A. (ATLAS) →  INCONSUMMCA, C.A
 *
 * Si hay razón social guardada manda ésa. Si no, se DERIVA quitando la coletilla
 * — y quien emite la ve en la confirmación antes de gastar el número, porque
 * derivar un nombre fiscal en silencio es inventarlo.
 */
function retRazonSocial(razonGuardada, nombreInterno) {
  var r = String(razonGuardada || '').trim();
  if (r) return r;
  return String(nombreInterno || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
}

// ── El número de comprobante ─────────────────────────────────────────────────
/**
 * AAAAMM del PERÍODO FISCAL + el correlativo con ceros delante.
 * IVA 8 dígitos, ISLR 10. Medido sobre los comprobantes reales de Betangar:
 *   IVA  20260900000571   ISLR 2026100000000201
 */
function retNumComprobante(tipo, correlativo, fechaDoc) {
  var f = String(fechaDoc || '').slice(0, 7);          // 'AAAA-MM'
  var periodo = f.replace('-', '');
  var largo = (tipo === 'ISLR') ? 10 : 8;
  var n = String(correlativo);
  while (n.length < largo) n = '0' + n;
  return periodo + n;
}

// ── Formato venezolano: 1.234.567,89 ─────────────────────────────────────────
function retBs(n) {
  var v = Number(n || 0);
  var s = Math.abs(v).toFixed(2).split('.');
  s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '-' : '') + s[0] + ',' + s[1];
}

function retFecha(iso) {
  var p = String(iso || '').slice(0, 10).split('-');
  return p.length === 3 ? (p[2] + '/' + p[1] + '/' + p[0]) : String(iso || '');
}

var RET_MESES = ['', 'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO',
                 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

function retEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * ⛔ `retEsc` NO alcanza dentro de un atributo. Escapa `& < >`, que es lo que
 *    hace falta en el TEXTO de la página, pero no la comilla — y un valor que
 *    entra en `src="…"` con una comilla cierra el atributo y lo que sigue se
 *    lee como HTML. Lo encontró la prueba del sello el 05/11/2026: el valor
 *    `x" onerror="alert(1)` pasaba entero.
 *    Dos contextos distintos piden dos escapes distintos; usar el de texto en
 *    un atributo es el error que se ve igual que lo correcto.
 */
function retEscAttr(s) {
  return retEsc(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ── Lo que NO se puede emitir ────────────────────────────────────────────────
/**
 * Devuelve la lista de motivos por los que ESTE comprobante no se puede emitir.
 * Vacía = se puede. Un comprobante fiscal mal emitido es peor que no emitirlo:
 * ya tiene número, ya consumió correlativo y el proveedor ya lo recibió.
 */
function retProblemas(d, tipo) {
  var p = [];
  var rifProv = retRevisarRif(d.prov_rif);
  if (!rifProv.ok) p.push('El proveedor «' + (d.prov_nombre || '?') + '»: ' + rifProv.motivo +
                          (rifProv.sugerido ? ' (sería ' + rifProv.sugerido + ')' : ''));
  var rifAg = retRevisarRif(d.agente_rif);
  if (!rifAg.ok) p.push('El RIF de la empresa: ' + rifAg.motivo);
  if (!String(d.nro_factura || '').trim()) p.push('La factura no tiene número.');
  // ⛔ El número de control es obligatorio en el formulario: es lo que ata el
  //    comprobante a la factura impresa del proveedor.
  if (!String(d.num_control || '').trim()) p.push('Falta el número de control de la factura.');
  if (!String(d.agente_direccion || '').trim()) p.push('Falta la dirección fiscal de la empresa.');
  if (!d.fecha) p.push('La factura no tiene fecha.');
  if (tipo === 'IVA' && !(Number(d.ret_iva_bs) > 0)) p.push('Esta factura no tiene retención de IVA.');
  if (tipo === 'ISLR' && !(Number(d.ret_islr_bs) > 0)) p.push('Esta factura no tiene retención de ISLR.');
  return p;
}

// ── Estilos comunes a los dos formularios (Diseño Corporativo Marca Blanca) ──
var RET_CSS =
  '@page{size:letter landscape;margin:10mm}' +
  '*{box-sizing:border-box}' +
  'body{font-family:"Segoe UI",-apple-system,BlinkMacSystemFont,Arial,Helvetica,sans-serif;font-size:9px;color:#0f172a;background:#fff;margin:0;padding:10px 14px}' +
  '.top-bar{height:5px;border-radius:3px;background:linear-gradient(90deg,var(--corp) 0%,#0d7a8c 60%,var(--corp2) 100%);margin-bottom:12px;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '.hdr{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:10px}' +
  '.brand{display:flex;align-items:center;gap:12px;max-width:58%}' +
  '.brand img{height:50px;width:auto;object-fit:contain}' +
  '.brand-txt h1{font-size:13.5px;font-weight:800;color:var(--corp);margin:0 0 2px;letter-spacing:.3px}' +
  '.brand-txt .rif{font-family:"Consolas","Courier New",monospace;font-size:10px;font-weight:700;color:#1e293b}' +
  '.brand-txt .dir{font-size:8px;color:#475569;margin-top:2px;line-height:1.25}' +
  '.doc-box{border:1.5px solid var(--corp);border-radius:8px;overflow:hidden;min-width:340px;background:#fff}' +
  '.doc-box-hdr{background:var(--corp);color:#fff;padding:4px 10px;font-size:8.5px;font-weight:700;letter-spacing:.4px;text-align:center;text-transform:uppercase;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '.doc-num{text-align:center;padding:6px 10px 4px;font-family:"Consolas","Courier New",monospace;font-size:15px;font-weight:800;color:var(--corp);letter-spacing:1px;border-bottom:1px solid #cbd5e1;background:var(--tint);-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '.doc-meta{display:grid;grid-template-columns:1fr 1fr 1.15fr;font-size:8px}' +
  '.doc-meta>div{padding:4px 6px;text-align:center;border-right:1px solid #cbd5e1}' +
  '.doc-meta>div:last-child{border-right:none}' +
  '.doc-meta .k{display:block;color:#475569;text-transform:uppercase;font-size:6.8px;font-weight:600;margin-bottom:1px}' +
  '.doc-meta .v{font-weight:700;font-size:8.8px;color:#0f172a}' +
  '.legal{font-size:6.8px;color:#475569;text-align:justify;line-height:1.3;padding:4px 9px;background:#f8fafc;border-left:3px solid #cbd5e1;border-radius:0 4px 4px 0;margin:0 0 9px;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '.parties{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px}' +
  '.card{border:1px solid #cbd5e1;border-left:3.5px solid var(--corp);border-radius:6px;padding:7px 11px;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '.card.prov{border-left-color:var(--corp2)}' +
  '.card-title{font-size:7.2px;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:var(--corp);margin-bottom:4px}' +
  '.card.prov .card-title{color:#1b6e30}' +
  '.card-name{font-size:11px;font-weight:800;color:#0f172a;margin-bottom:2px}' +
  '.card-row{font-size:8.2px;color:#334155;line-height:1.3}' +
  '.card-row b{color:#0f172a}' +
  '.t{width:100%;border-collapse:collapse;table-layout:fixed;font-size:8.3px;margin-bottom:9px}' +
  '.t th{background:var(--tint);color:var(--corp);font-weight:700;font-size:7.2px;text-transform:uppercase;letter-spacing:.2px;border:1px solid #cbd5e1;padding:5px 4px;text-align:center;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '.t td{border:1px solid #cbd5e1;padding:5px 4px;vertical-align:middle;color:#0f172a}' +
  '.t tr.tot td{background:#f8fafc;font-weight:800;border-top:1.5px solid var(--corp);-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '.ret-col{background:var(--tint2)!important;color:#14532d!important;font-weight:800;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '.c{text-align:center}.r{text-align:right}.num{font-family:"Consolas","Courier New",monospace}' +
  '.summary-row{display:flex;justify-content:space-between;align-items:center;gap:14px;margin-bottom:10px}' +
  '.legal-foot{font-size:7px;color:#475569;line-height:1.35;max-width:66%}' +
  '.total-pill{border:1.5px solid var(--corp2);background:var(--tint2);border-radius:7px;padding:6px 14px;text-align:right;min-width:235px;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '.total-pill .lbl{font-size:7.2px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;color:#166534}' +
  '.total-pill .amt{font-family:"Consolas","Courier New",monospace;font-size:14px;font-weight:800;color:#14532d;margin-top:1px}' +
  // Aire sobre las firmas: ahí va el sello de la empresa, que se estampa encima de la raya.
  '.firmas{width:100%;margin-top:96px;border-collapse:collapse}' +
  '.firmas td{text-align:center;font-size:8px;padding-top:3px;width:50%;color:#1e293b;border:none}' +
  '.raya{border-top:1.2px solid #334155;width:62%;margin:0 auto 4px}' +
  '.firmas td.sellada{position:relative}' +
  '.sello{position:absolute;left:50%;top:-116px;transform:translateX(-50%);height:128px;width:auto;pointer-events:none}' +
  '.qr-auth{margin-top:14px;padding-top:8px;border-top:1px dashed #cbd5e1;display:flex;align-items:center;gap:10px;font-size:7.6px;color:#475569;page-break-inside:avoid}' +
  '.qr-auth .qr-box{width:54px;height:54px;flex:0 0 54px;background:#fff;padding:2px;border:1px solid #cbd5e1;border-radius:4px;overflow:hidden}' +
  '.qr-auth .qr-box svg{width:100%;height:auto;display:block}' +
  '.qr-auth .qr-cod{font-family:"Consolas","Courier New",monospace;font-size:10px;font-weight:800;color:#0f2544;letter-spacing:.8px}' +
  '@media print{body{margin:0;padding:0}.sello,.top-bar,.doc-box-hdr,.doc-num,.t th,.ret-col,.total-pill{-webkit-print-color-adjust:exact;print-color-adjust:exact}}';

function _retCorpVars(d) {
  var c1 = (d && d.color_primario) || '#12344d';
  var c2 = (d && d.color_secundario) || '#2e9e49';
  return '--corp:' + retEscAttr(c1) + ';--corp2:' + retEscAttr(c2) + ';--tint:#f1f6f9;--tint2:#eef8f1';
}

function retCabecera(d, titulo, numero, meta1Lbl, meta1Val, meta3Val, subProv) {
  var logoHtml = (d && d.logo) ? '<img src="' + retEscAttr(d.logo) + '" alt="">' : '';
  var rifAg = retRevisarRif(d.agente_rif).formateado || d.agente_rif;
  var rifPr = retRevisarRif(d.prov_rif).formateado || d.prov_rif;
  var fechaEnt = retFecha(d.fecha_entrega || d.fecha_emision || d.fecha);
  return '' +
  '<div class="top-bar"></div>' +
  '<div class="hdr">' +
    '<div class="brand">' + logoHtml +
      '<div class="brand-txt">' +
        '<h1>' + retEsc(d.agente_nombre) + '</h1>' +
        '<div class="rif">RIF: ' + retEsc(rifAg) + '</div>' +
        '<div class="dir">' + retEsc(d.agente_direccion) + (d.ciudad ? (' · ' + retEsc(d.ciudad.toUpperCase())) : '') + '</div>' +
      '</div>' +
    '</div>' +
    '<div class="doc-box">' +
      '<div class="doc-box-hdr">' + titulo + '</div>' +
      '<div class="doc-num">' + retEsc(numero) + '</div>' +
      '<div class="doc-meta">' +
        '<div><span class="k">' + meta1Lbl + '</span><span class="v">' + retEsc(meta1Val) + '</span></div>' +
        '<div><span class="k">Fecha Entrega</span><span class="v">' + retEsc(fechaEnt) + '</span></div>' +
        '<div><span class="k">Período Fiscal</span><span class="v">' + retEsc(meta3Val) + '</span></div>' +
      '</div>' +
    '</div>' +
  '</div>' +
  '<div class="parties">' +
    '<div class="card">' +
      '<div class="card-title">Agente de Retención</div>' +
      '<div class="card-name">' + retEsc(d.agente_nombre) + '</div>' +
      '<div class="card-row"><b>RIF:</b> <span class="num">' + retEsc(rifAg) + '</span></div>' +
      '<div class="card-row"><b>Domicilio Fiscal:</b> ' + retEsc(d.agente_direccion) + '</div>' +
    '</div>' +
    '<div class="card prov">' +
      '<div class="card-title">Sujeto Retenido (Proveedor)</div>' +
      '<div class="card-name">' + retEsc(d.prov_nombre) + '</div>' +
      '<div class="card-row"><b>RIF:</b> <span class="num">' + retEsc(rifPr) + '</span></div>' +
      '<div class="card-row">' + subProv + '</div>' +
    '</div>' +
  '</div>';
}

function retPieQR(d) {
  var cod = d && d.codigo_verificacion;
  var svg = d && d.qr_svg;
  if (!cod) return '';
  var host = (d && d.verificar_host) || 'betangar.com/verificar.html';
  return '<div class="qr-auth">' +
    (svg ? '<div class="qr-box">' + svg + '</div>' : '') +
    '<div><div class="qr-cod">' + retEsc(cod) + '</div>' +
      '<div><b>Verificación de autenticidad:</b> escanee el código QR o ingrese en ' + retEsc(host) + ' para confirmar vigencia y monto oficial.</div>' +
    '</div></div>';
}

function retFirmas(izq, der, sello) {
  var img = sello ? '<img class="sello" src="' + retEscAttr(sello) + '" alt="">' : '';
  return '<table class="firmas"><tr>' +
    '<td' + (sello ? ' class="sellada"' : '') + '>' + img + '<div class="raya"></div><b>' + izq + '</b></td>' +
    '<td><div class="raya"></div><b>' + der + '</b></td>' +
  '</tr></table>';
}

// ── Comprobante de retención de IVA ──────────────────────────────────────────
function retHtmlIVA(d, numero) {
  var tipoDoc = d.tipo_doc_fiscal || '01';
  var per = String(d.fecha || '').slice(0, 7).split('-');
  var base = Number(d.base_bs || 0), iva = Number(d.iva_bs || 0), ret = Number(d.ret_iva_bs || 0);
  var exento = Number(d.compras_sin_credito || d.exento_bs || 0);
  var total = Number(d.total_bs || 0) || (exento + base + iva);
  var retPct = Number(d.ret_iva_pct || (iva > 0 ? Math.round((ret / iva) * 100) : 75));
  return '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
  '<title>Retención IVA ' + retEsc(numero) + '</title><style>' + RET_CSS + '</style></head>' +
  '<body style="' + _retCorpVars(d) + '">' +
  retCabecera(
    d,
    'COMPROBANTE DE RETENCIÓN DEL IMPUESTO AL VALOR AGREGADO I.V.A.',
    numero,
    'Fecha Emisión',
    retFecha(d.fecha_emision || d.fecha),
    'AÑO: ' + per[0] + ' / MES: ' + (per[1] || ''),
    '<b>Tipo de Operación:</b> ' + retEsc(tipoDoc) + ' — Registro · Factura de Compra'
  ) +
  '<div class="legal">Decreto con Rango, Valor y Fuerza de Ley de Reforma de la Ley de Impuesto al Valor Agregado ' +
    '(<b>Artículo 11</b>) y <b>Providencia Administrativa N° SNAT/2025/000054</b> (Gaceta Oficial N° 43.171 del 16/07/2025, ' +
    'Art. 16), mediante la cual se designan a los Sujetos Pasivos Especiales como Agentes de Retención del I.V.A.</div>' +
  '<table class="t">' +
    '<tr>' +
      '<th style="width:3.5%">N°</th>' +
      '<th style="width:8.5%">Fecha Doc.</th>' +
      '<th style="width:9.5%">N° Factura</th>' +
      '<th style="width:10.5%">N° Control</th>' +
      '<th style="width:5.5%">N/D</th>' +
      '<th style="width:5.5%">N/C</th>' +
      '<th style="width:4.5%">Tipo</th>' +
      '<th style="width:11.5%">Total Compra c/IVA</th>' +
      '<th style="width:8%">Sin Crédito</th>' +
      '<th style="width:11%">Base Imponible</th>' +
      '<th style="width:5.5%">% Alíc.</th>' +
      '<th style="width:10%">Monto I.V.A.</th>' +
      '<th style="width:5.5%">% Ret.</th>' +
      '<th style="width:11%">I.V.A. Retenido</th>' +
    '</tr>' +
    '<tr>' +
      '<td class="c num">1</td>' +
      '<td class="c num">' + retFecha(d.fecha) + '</td>' +
      '<td class="c num">' + retEsc(d.nro_factura) + '</td>' +
      '<td class="c num">' + retEsc(d.num_control) + '</td>' +
      '<td class="c num">' + retEsc(d.num_nd || '—') + '</td>' +
      '<td class="c num">' + retEsc(d.num_nc || '—') + '</td>' +
      '<td class="c num">' + retEsc(tipoDoc) + '</td>' +
      '<td class="r num">' + retBs(total) + '</td>' +
      '<td class="r num">' + retBs(d.compras_sin_credito || 0) + '</td>' +
      '<td class="r num">' + retBs(base) + '</td>' +
      '<td class="c num">' + (Number(d.iva_pct || 0)) + '%</td>' +
      '<td class="r num">' + retBs(iva) + '</td>' +
      '<td class="c num">' + retPct + '%</td>' +
      '<td class="r num ret-col">' + retBs(ret) + '</td>' +
    '</tr>' +
    '<tr class="tot"><td colspan="7" class="r">TOTALES (Bs.)</td>' +
      '<td class="r num">' + retBs(total) + '</td>' +
      '<td class="r num">' + retBs(d.compras_sin_credito || 0) + '</td>' +
      '<td class="r num">' + retBs(base) + '</td>' +
      '<td class="c">—</td>' +
      '<td class="r num">' + retBs(iva) + '</td>' +
      '<td class="c">—</td>' +
      '<td class="r num ret-col">' + retBs(ret) + '</td></tr>' +
  '</table>' +
  '<div class="summary-row">' +
    '<div class="legal-foot"><b>Base Legal:</b> Comprobante emitido según lo establecido en el Artículo 16 de la ' +
      'Providencia Administrativa N° SNAT/2025/000054 (Gaceta Oficial N° 43.171 del 16/07/2025).</div>' +
    '<div class="total-pill"><div class="lbl">Total I.V.A. Retenido</div><div class="amt">Bs. ' + retBs(ret) + '</div></div>' +
  '</div>' +
  retFirmas('Agente de Retención (Fecha de Entrega)', 'Sujeto Retenido (Fecha de Recepción)', d.sello) +
  retPieQR(d) +
  '</body></html>';
}

// ── Comprobante de retención de ISLR ─────────────────────────────────────────
function retHtmlISLR(d, numero) {
  var per = String(d.fecha || '').slice(0, 7).split('-');
  var base = Number(d.base_bs || 0);
  var sus = Number(d.sustraendo_bs || 0);
  var ret = Number(d.ret_islr_bs || 0);
  return '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
  '<title>Retención ISLR ' + retEsc(numero) + '</title><style>' + RET_CSS + '</style></head>' +
  '<body style="' + _retCorpVars(d) + '">' +
  retCabecera(
    d,
    'COMPROBANTE DE RETENCIONES VARIAS DE I.S.L.R.',
    numero,
    'Lugar y Fecha',
    (d.ciudad ? (d.ciudad.toUpperCase() + ', ') : '') + retFecha(d.fecha_emision || d.fecha),
    'Año: ' + per[0] + ' / Mes: ' + (RET_MESES[Number(per[1])] || ''),
    '<b>Concepto:</b> Servicios / Contratación (Decreto N° 1.808)'
  ) +
  '<div class="legal">Comprobante emitido en cumplimiento del <b>Artículo 24 del Decreto N° 1.808</b> ' +
    '(Reglamento Parcial de la Ley de Impuesto Sobre la Renta en Materia de Retenciones).</div>' +
  '<table class="t">' +
    '<tr>' +
      '<th style="width:11%">Fecha Doc.</th>' +
      '<th style="width:12%">N° Factura</th>' +
      '<th style="width:10%">Nota Débito</th>' +
      '<th style="width:13%">N° Control</th>' +
      '<th style="width:10%">Tipo Doc.</th>' +
      '<th style="width:15%">Base Afectada</th>' +
      '<th style="width:8%">% Ret.</th>' +
      '<th style="width:10%">Sustraendo</th>' +
      '<th style="width:15%">I.S.L.R. Retenido</th>' +
    '</tr>' +
    '<tr>' +
      '<td class="c num">' + retFecha(d.fecha) + '</td>' +
      '<td class="c num">' + retEsc(d.nro_factura) + '</td>' +
      '<td class="c num">' + retEsc(d.num_nd || '—') + '</td>' +
      '<td class="c num">' + retEsc(d.num_control) + '</td>' +
      '<td class="c">' + retEsc(d.tipo_doc_texto || 'FACTURA') + '</td>' +
      '<td class="r num">' + retBs(base) + '</td>' +
      '<td class="c num">' + (Number(d.ret_islr_pct || 0)) + '%</td>' +
      '<td class="r num">' + retBs(sus) + '</td>' +
      '<td class="r num ret-col">' + retBs(ret) + '</td>' +
    '</tr>' +
    '<tr class="tot"><td colspan="5" class="r">Total I.S.L.R. Retenido</td>' +
      '<td class="r num">' + retBs(base) + '</td>' +
      '<td class="c">—</td>' +
      '<td class="r num">' + retBs(sus) + '</td>' +
      '<td class="r num ret-col">' + retBs(ret) + '</td></tr>' +
  '</table>' +
  '<div class="summary-row">' +
    '<div class="legal-foot"><b>Base Legal:</b> Decreto N° 1.808, Artículo 24. Este comprobante acredita el impuesto sobre la renta retenido y enterado al Fisco Nacional.</div>' +
    '<div class="total-pill"><div class="lbl">Total I.S.L.R. Retenido</div><div class="amt">Bs. ' + retBs(ret) + '</div></div>' +
  '</div>' +
  retFirmas('Firma y Sello<br>Agente de Retención', 'Firma<br>Sujeto Retenido', d.sello) +
  retPieQR(d) +
  '</body></html>';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { retRevisarRif: retRevisarRif, retDigitoVerificador: retDigitoVerificador,
                     retNumComprobante: retNumComprobante, retBs: retBs, retFecha: retFecha,
                     retProblemas: retProblemas, retHtmlIVA: retHtmlIVA, retHtmlISLR: retHtmlISLR,
                     retEsc: retEsc, retEscAttr: retEscAttr,
                     retRazonSocial: retRazonSocial };
}
