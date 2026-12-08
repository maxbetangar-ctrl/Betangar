// ============================================================================
// REPORTES EXCEL PARA SOCIOS — BETANGAR (100% AUTOMÁTICO CON TASA BCV DEL DÍA)
// Genera en 1 clic los 3 libros Excel profesionales desde datos vivos de BD:
//   1) 01_Informe_Gestion_Administrativa_Betangar.xlsx
//   2) 02_Cuentas_por_Pagar_y_Flujo_Caja_Betangar.xlsx
//   3) 03_Relacion_de_Viajes_Semanal_y_Nocturno_Betangar.xlsx
// Incluye además:
//   - Tasa BCV USD y BCV EURO del día automática (desde tasas_diarias)
//   - Reservas semanales configurables (configuracion.socios_reservas_semanales)
//   - Control de Aporte Social (3%) y Fiel Cumplimiento Betangar (7%-7,5%)
//   - Portada imprimible con el logo oficial de Betangar (logo.png)
//   - Instructivo Operativo colapsable (estándar GuiaModulo en localStorage)
// ============================================================================
(function () {
  var _RSE_TASAS = { fecha: '', bcv: 0, euro: 0 };
  var _RSE_RES = { nomina_usd: 16000, gasoil_usd: 4000, cuota_eur: 400, cuota_label: 'Cuota Especial' };
  var _RSE_COBROS = [];

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function _num(v) {
    var n = parseFloat(v);
    return isNaN(n) ? 0 : n;
  }
  function _fmt(n, d) {
    return _num(n).toLocaleString('es-VE', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d });
  }
  function _hoyISO() {
    if (typeof fechaVE === 'function') return fechaVE();
    return new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
  }
  function _toast(msg, tipo) {
    if (typeof mostrarToast === 'function') mostrarToast(msg, tipo || 'info');
    else console.log('[reportes-socios]', msg);
  }

  // ── Guía Operativa colapsable obligatoria (localStorage) ──────────────────
  window.rseToggleGuia = function () {
    var body = document.getElementById('rse-guia-body');
    var ico = document.getElementById('rse-guia-ico');
    if (!body) return;
    var abierto = body.style.display !== 'none';
    body.style.display = abierto ? 'none' : 'block';
    if (ico) ico.textContent = abierto ? '▸' : '▾';
    try { localStorage.setItem('guia_betangar_reportes_socios', abierto ? '0' : '1'); } catch (e) {}
  };

  function _initGuia() {
    var body = document.getElementById('rse-guia-body');
    var ico = document.getElementById('rse-guia-ico');
    if (!body) return;
    var saved = '0';
    try { saved = localStorage.getItem('guia_betangar_reportes_socios') || '0'; } catch (e) {}
    body.style.display = saved === '1' ? 'block' : 'none';
    if (ico) ico.textContent = saved === '1' ? '▾' : '▸';
  }

  // ── Cargar tasa BCV/EURO del día + reservas + cobros ──────────────────────
  window.rseInicializar = async function () {
    _initGuia();
    var hoy = _hoyISO();
    var mesInp = document.getElementById('rse-mes');
    if (mesInp && !mesInp.value) mesInp.value = hoy.slice(0, 7);
    var dInp = document.getElementById('rse-v-desde');
    var hInp = document.getElementById('rse-v-hasta');
    if (hInp && !hInp.value) hInp.value = hoy;

    if (!(typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase)) return;

    try {
      // 1. Última tasa BCV / EURO oficial
      var rt = await supabase.from('tasas_diarias')
        .select('fecha,bcv_dolar,bcv_euro')
        .order('fecha', { ascending: false })
        .limit(1);
      if (!rt.error && rt.data && rt.data[0]) {
        _RSE_TASAS = {
          fecha: rt.data[0].fecha || hoy,
          bcv: _num(rt.data[0].bcv_dolar),
          euro: _num(rt.data[0].bcv_euro),
        };
      }
      var badge = document.getElementById('rse-tasa-badge');
      if (badge) {
        badge.innerHTML = _RSE_TASAS.bcv > 0
          ? ('💱 <b>BCV del día (' + _esc(_RSE_TASAS.fecha) + '):</b> USD <b>Bs. ' + _fmt(_RSE_TASAS.bcv, 2) + '</b> · EURO <b>Bs. ' + _fmt(_RSE_TASAS.euro, 2) + '</b>')
          : '⚠️ Sin tasa BCV registrada hoy';
      }

      // 2. Reservas semanales guardadas
      var rc = await supabase.from('configuracion').select('valor').eq('clave', 'socios_reservas_semanales').maybeSingle();
      if (!rc.error && rc.data && rc.data.valor) {
        try { _RSE_RES = Object.assign(_RSE_RES, JSON.parse(rc.data.valor)); } catch (e) {}
      }
      var iNom = document.getElementById('rse-res-nomina');
      var iGas = document.getElementById('rse-res-gasoil');
      var iCuo = document.getElementById('rse-res-cuota');
      if (iNom) iNom.value = _RSE_RES.nomina_usd;
      if (iGas) iGas.value = _RSE_RES.gasoil_usd;
      if (iCuo) iCuo.value = _RSE_RES.cuota_eur;

      // 3. Cargar cobros para control de Aporte Social y Fiel Cumplimiento
      await rseCargarCobros();
    } catch (e) {
      console.log('[rseInicializar]', e && e.message);
    }
  };

  window.rseGuardarReservas = async function () {
    _RSE_RES.nomina_usd = _num(document.getElementById('rse-res-nomina')?.value);
    _RSE_RES.gasoil_usd = _num(document.getElementById('rse-res-gasoil')?.value);
    _RSE_RES.cuota_eur = _num(document.getElementById('rse-res-cuota')?.value);
    if (!(typeof DB_READY !== 'undefined' && DB_READY && supabase)) return;
    var r = await supabase.from('configuracion').upsert([{ clave: 'socios_reservas_semanales', valor: JSON.stringify(_RSE_RES) }]);
    if (r.error) _toast('No se pudieron guardar reservas: ' + r.error.message, 'error');
    else _toast('✅ Reservas semanales guardadas', 'exito');
  };

  window.rseCargarCobros = async function () {
    var tb = document.getElementById('rse-tb-cobros');
    if (!tb || !(typeof DB_READY !== 'undefined' && DB_READY && supabase)) return;
    var r = await supabase.from('cobros_factura')
      .select('id,fact,pata,fecha,monto_bs,obs,aporte_social_estado,aporte_social_nota,fiel_betangar_pct,fiel_betangar_estado')
      .order('fecha', { ascending: false })
      .limit(25);
    if (r.error) { tb.innerHTML = '<tr><td colspan="6" style="color:var(--red)">Error: ' + _esc(r.error.message) + '</td></tr>'; return; }
    _RSE_COBROS = r.data || [];
    if (!_RSE_COBROS.length) {
      tb.innerHTML = '<tr><td colspan="6" style="color:var(--text3);text-align:center">Sin cobros registrados</td></tr>';
      return;
    }
    tb.innerHTML = _RSE_COBROS.map(function (c) {
      var asEst = c.aporte_social_estado || 'Pendiente por pagar';
      var fcEst = c.fiel_betangar_estado || 'Pendiente por pagar al Sr. Máximo';
      return '<tr>' +
        '<td class="mono" style="font-size:11px">' + _esc(c.fecha || '') + '</td>' +
        '<td class="mono" style="font-weight:700">' + _esc(c.fact || '—') + '</td>' +
        '<td class="mono" style="text-align:right">Bs. ' + _fmt(c.monto_bs) + '</td>' +
        '<td><select class="fc" style="font-size:11px;padding:3px 6px" id="rse-as-' + _esc(c.id) + '">' +
          ['Pendiente por pagar', 'Cancelado a la Alcaldía', 'Pendiente devolución'].map(function (o) {
            return '<option' + (o === asEst ? ' selected' : '') + '>' + o + '</option>';
          }).join('') + '</select>' +
          '<input class="fc" style="font-size:10px;padding:3px 6px;margin-top:3px" id="rse-asn-' + _esc(c.id) + '" value="' + _esc(c.aporte_social_nota || '') + '" placeholder="Nota (ej: cama clínica)"></td>' +
        '<td><select class="fc" style="font-size:11px;padding:3px 6px" id="rse-fc-' + _esc(c.id) + '">' +
          ['Pendiente por pagar al Sr. Máximo', 'Cancelado'].map(function (o) {
            return '<option' + (o === fcEst ? ' selected' : '') + '>' + o + '</option>';
          }).join('') + '</select></td>' +
        '<td><button class="btn btn-g btn-xs" onclick="rseGuardarCobro(\'' + _esc(c.id) + '\')">💾</button></td>' +
      '</tr>';
    }).join('');
  };

  window.rseGuardarCobro = async function (id) {
    if (!(typeof DB_READY !== 'undefined' && DB_READY && supabase)) return;
    var asEst = document.getElementById('rse-as-' + id)?.value || '';
    var asNota = (document.getElementById('rse-asn-' + id)?.value || '').trim();
    var fcEst = document.getElementById('rse-fc-' + id)?.value || '';
    var r = await supabase.from('cobros_factura').update({
      aporte_social_estado: asEst,
      aporte_social_nota: asNota || null,
      fiel_betangar_estado: fcEst,
    }).eq('id', id).select();
    if (r.error) _toast('Error al guardar: ' + r.error.message, 'error');
    else _toast('✅ Estado de factura guardado', 'exito');
  };

  function _requireXLSX() {
    if (typeof XLSX === 'undefined') {
      alert('La librería Excel (XLSX) aún está cargando. Intente en unos segundos.');
      return false;
    }
    return true;
  }

  function _setColWidths(ws, widths) {
    ws['!cols'] = widths.map(function (w) { return { wch: w }; });
  }

  // ── EXCEL 1: INFORME DE GESTIÓN ADMINISTRATIVA ────────────────────────────
  window.rseDescargarInformeGestion = async function () {
    if (!_requireXLSX()) return;
    if (!(typeof DB_READY !== 'undefined' && DB_READY && supabase)) { _toast('Sin conexión a BD', 'error'); return; }
    var mes = document.getElementById('rse-mes')?.value || _hoyISO().slice(0, 7);
    _toast('⏳ Generando Informe de Gestión Administrativa (' + mes + ')...', 'info');

    try {
      var p1 = supabase.from('planillas').select('f,cam,d,n,t').order('f', { ascending: true }).limit(5000);
      var p2 = supabase.from('cobros_factura').select('*').order('fecha', { ascending: true }).limit(500);
      var p3 = supabase.from('btg_fondo_divisas').select('*').order('fecha', { ascending: true }).limit(500);
      var p4 = supabase.from('bnc_movimientos').select('fecha,descripcion,monto,tipo,cuenta,saldo_anterior').gte('fecha', mes + '-01').lte('fecha', mes + '-31').order('fecha', { ascending: true }).limit(2000);
      var res = await Promise.all([p1, p2, p3, p4]);
      var planillas = res[0].data || [];
      var cobros = res[1].data || [];
      var divisas = res[2].data || [];
      var banco = res[3].data || [];

      var wb = XLSX.utils.book_new();

      // 00_RESUMEN_EJECUTIVO
      var totViajes = planillas.reduce(function (a, x) { return a + _num(x.t || (_num(x.d) + _num(x.n))); }, 0);
      var totCobBs = cobros.reduce(function (a, x) { return a + _num(x.monto_bs); }, 0);
      var totDivUsd = divisas.reduce(function (a, x) { return a + _num(x.usd); }, 0);
      var totDivBs = divisas.reduce(function (a, x) { return a + _num(x.bs); }, 0);
      var wsRes = XLSX.utils.aoa_to_sheet([
        ['INVERSIONES BETANGAR C.A. — INFORME DE GESTIÓN ADMINISTRATIVA'],
        ['Generado automáticamente desde Betangar · Mes Banco: ' + mes + ' · Tasa BCV: Bs. ' + _fmt(_RSE_TASAS.bcv) + ' (' + _RSE_TASAS.fecha + ')'],
        [],
        ['INDICADOR', 'VALOR', 'UNIDAD / NOTA'],
        ['Total Viajes Registrados (Planillas)', totViajes, 'Viajes'],
        ['Total Cobros Factura Registrados', cobros.length, 'Registros'],
        ['Total Cobrado en Banco (Bs.)', totCobBs, 'Bs.'],
        ['Cambio de Moneda — Total USD', totDivUsd, 'USD'],
        ['Cambio de Moneda — Total Bs.', totDivBs, 'Bs.'],
        ['Movimientos Bancarios del Mes (' + mes + ')', banco.length, 'Movimientos BNC'],
      ]);
      _setColWidths(wsRes, [42, 22, 30]);
      XLSX.utils.book_append_sheet(wb, wsRes, '00_RESUMEN_EJECUTIVO');

      // 01_COBRANZA_Y_APORTES
      var aoaCob = [['Fecha', 'Factura', 'Pata', 'Banco', 'Referencia', 'Monto Bs.', 'Aporte Social (3%) Estado', 'Aporte Social Nota', 'Fiel Betangar Estado', 'Observación']];
      cobros.forEach(function (c) {
        aoaCob.push([c.fecha || '', c.fact || '', c.pata || '', c.banco || '', c.referencia || '', _num(c.monto_bs), c.aporte_social_estado || 'Pendiente por pagar', c.aporte_social_nota || '', c.fiel_betangar_estado || 'Pendiente por pagar al Sr. Máximo', c.obs || '']);
      });
      var wsCob = XLSX.utils.aoa_to_sheet(aoaCob);
      _setColWidths(wsCob, [12, 14, 14, 14, 18, 18, 24, 26, 30, 26]);
      XLSX.utils.book_append_sheet(wb, wsCob, '01_COBRANZA_Y_APORTES');

      // 02_CAMBIO_MONEDA
      var aoaDiv = [['Fecha', 'Tipo', 'Concepto', 'Monto Bs.', 'Monto USD ($)', 'Tasa']];
      divisas.forEach(function (d) {
        aoaDiv.push([d.fecha || '', d.tipo || '', d.concepto || '', _num(d.bs), _num(d.usd), _num(d.tasa)]);
      });
      var wsDiv = XLSX.utils.aoa_to_sheet(aoaDiv);
      _setColWidths(wsDiv, [12, 14, 34, 18, 16, 14]);
      XLSX.utils.book_append_sheet(wb, wsDiv, '02_CAMBIO_MONEDA');

      // 03_BANCO_MES
      var aoaBk = [['Fecha', 'Cuenta', 'Descripción BNC', 'Ingreso (Bs.)', 'Egreso (Bs.)', 'Saldo Ref. (Bs.)']];
      banco.forEach(function (b) {
        var esCred = /^(c|cred|ing)/i.test(String(b.tipo || ''));
        aoaBk.push([b.fecha || '', b.cuenta || '', b.descripcion || '', esCred ? _num(b.monto) : 0, esCred ? 0 : _num(b.monto), _num(b.saldo_anterior)]);
      });
      var wsBk = XLSX.utils.aoa_to_sheet(aoaBk);
      _setColWidths(wsBk, [12, 16, 52, 18, 18, 18]);
      XLSX.utils.book_append_sheet(wb, wsBk, '03_BANCO_' + mes.replace('-', '_'));

      XLSX.writeFile(wb, '01_Informe_Gestion_Administrativa_Betangar_' + mes + '.xlsx');
      _toast('✅ Informe de Gestión descargado', 'exito');
    } catch (e) {
      _toast('Error generando Informe de Gestión: ' + (e && e.message), 'error');
    }
  };

  // ── EXCEL 2: CUENTAS POR PAGAR, HISTORIAL DE PAGOS Y FLUJO DE CAJA ────────
  window.rseDescargarCxP = async function () {
    if (!_requireXLSX()) return;
    if (!(typeof DB_READY !== 'undefined' && DB_READY && supabase)) { _toast('Sin conexión a BD', 'error'); return; }
    _toast('⏳ Generando Cuentas por Pagar y Flujo de Caja con BCV del día...', 'info');

    try {
      var nomUsd = _num(document.getElementById('rse-res-nomina')?.value || _RSE_RES.nomina_usd);
      var gasUsd = _num(document.getElementById('rse-res-gasoil')?.value || _RSE_RES.gasoil_usd);
      var cuoEur = _num(document.getElementById('rse-res-cuota')?.value || _RSE_RES.cuota_eur);
      var bcv = _RSE_TASAS.bcv || 1;
      var eur = _RSE_TASAS.euro || bcv;

      var p1 = supabase.from('cxp').select('*').order('fecha', { ascending: false }).limit(1000);
      var p2 = supabase.from('cxp_pagos').select('*').order('fecha', { ascending: false }).limit(1000);
      var p3 = supabase.from('bnc_movimientos').select('saldo_anterior,fecha').order('fecha', { ascending: false }).limit(1);
      var res = await Promise.all([p1, p2, p3]);
      var cxps = res[0].data || [];
      var pagos = res[1].data || [];
      var saldoBanco = (res[2].data && res[2].data[0]) ? _num(res[2].data[0].saldo_anterior) : 0;

      // Abonos por cxp_id
      var abonadoPor = {};
      pagos.forEach(function (pg) {
        abonadoPor[pg.cxp_id] = (abonadoPor[pg.cxp_id] || 0) + _num(pg.monto_usd);
      });

      var wb = XLSX.utils.book_new();
      var pendUsd = 0;
      cxps.forEach(function (c) {
        if (String(c.estado || '').toLowerCase() === 'anulada') return;
        var neto = _num(c.neto_pagar || c.total_usd);
        var ab = abonadoPor[c.id] || 0;
        var s = Math.max(0, neto - ab);
        if (String(c.estado || '').toLowerCase() !== 'pagada') pendUsd += s;
      });
      var compBs = nomUsd * bcv + gasUsd * bcv + cuoEur * eur;
      var pendBs = pendUsd * bcv;
      var libreBs = saldoBanco - compBs - pendBs;

      // 00_RESUMEN_Y_FLUJO
      var wsRes = XLSX.utils.aoa_to_sheet([
        ['INVERSIONES BETANGAR C.A. — CUENTAS POR PAGAR Y DISPONIBILIDAD BANCARIA'],
        ['Tasa BCV del día (' + _RSE_TASAS.fecha + '): USD Bs. ' + _fmt(bcv) + ' · EURO Bs. ' + _fmt(eur)],
        [],
        ['PARÁMETRO / RESUMEN EXPLICATIVO', 'MONTO DIVISA', 'TASA', 'MONTO BS.'],
        ['Tasa BCV USD del día', '', 'BCV', bcv],
        ['Tasa BCV EURO del día', '', 'EURO', eur],
        ['Saldo Disponible en Banco (último BNC)', saldoBanco / bcv, 'BCV', saldoBanco],
        ['(-) Reserva Nómina Semanal', nomUsd, 'BCV', { f: 'B8*D5' }],
        ['(-) Reserva Gasoil Semanal', gasUsd, 'BCV', { f: 'B9*D5' }],
        ['(-) Cuota Especial', cuoEur, 'EURO', { f: 'B10*D6' }],
        ['(-) Cuentas por Pagar Pendientes a Proveedores', pendUsd, 'BCV', { f: 'B11*D5' }],
        ['(=) SALDO LIBRE RESTANTE EN BANCO', { f: 'D12/D5' }, 'BCV', { f: 'D7-SUM(D8:D11)' }],
      ]);
      _setColWidths(wsRes, [46, 18, 10, 22]);
      XLSX.utils.book_append_sheet(wb, wsRes, '00_RESUMEN_Y_FLUJO');

      // 01_REGISTRO_CXP
      var aoaCxp = [['ID CxP', 'Proveedor', 'Fecha', 'Orden #', 'Factura #', 'Descripción', 'Neto ($)', 'Abonado ($)', 'Saldo Pend. ($)', 'Equiv. Bs. (BCV)', 'Estado']];
      cxps.forEach(function (c, idx) {
        var rN = idx + 2;
        var neto = _num(c.neto_pagar || c.total_usd);
        var ab = abonadoPor[c.id] || 0;
        aoaCxp.push([
          c.id, c.prov_nombre || '', c.fecha || '', c.orden_id || '', c.factura || '', c.descripcion || c.nota || '',
          neto, ab, { f: 'MAX(0,G' + rN + '-H' + rN + ')' }, { f: 'I' + rN + "*'00_RESUMEN_Y_FLUJO'!$D$5" },
          c.estado || (neto - ab <= 0.01 ? 'LIQUIDADO' : (ab > 0 ? 'PARCIAL' : 'PENDIENTE')),
        ]);
      });
      var wsCxp = XLSX.utils.aoa_to_sheet(aoaCxp);
      _setColWidths(wsCxp, [14, 24, 12, 14, 14, 34, 14, 14, 15, 18, 14]);
      XLSX.utils.book_append_sheet(wb, wsCxp, '01_REGISTRO_CXP');

      // 02_HISTORIAL_PAGOS
      var aoaPg = [['Fecha Pago', 'ID CxP', 'Método', 'Banco', 'Referencia', 'Monto Pagado ($)', 'Tasa', 'Monto Pagado (Bs.)', 'Observación']];
      pagos.forEach(function (pg) {
        aoaPg.push([pg.fecha || '', pg.cxp_id || '', pg.metodo || '', pg.banco || '', pg.ref || '', _num(pg.monto_usd), _num(pg.tasa_val), _num(pg.monto_bs), pg.obs || '']);
      });
      var wsPg = XLSX.utils.aoa_to_sheet(aoaPg);
      _setColWidths(wsPg, [12, 14, 16, 14, 18, 16, 12, 18, 28]);
      XLSX.utils.book_append_sheet(wb, wsPg, '02_HISTORIAL_PAGOS');

      XLSX.writeFile(wb, '02_Cuentas_por_Pagar_y_Flujo_Caja_Betangar_' + _hoyISO() + '.xlsx');
      _toast('✅ Cuentas por Pagar y Flujo de Caja descargado', 'exito');
    } catch (e) {
      _toast('Error generando CxP: ' + (e && e.message), 'error');
    }
  };

  // ── EXCEL 3: RELACIÓN DE VIAJES (NUEVA GESTIÓN, GESTIÓN ANTERIOR Y GENERAL) ─
  window.rseDescargarViajes = async function () {
    if (!_requireXLSX()) return;
    if (!(typeof DB_READY !== 'undefined' && DB_READY && supabase)) { _toast('Sin conexión a BD', 'error'); return; }
    var corte = document.getElementById('rse-corte-gestion')?.value || '2026-10-05';
    var desde = document.getElementById('rse-v-desde')?.value || '';
    var hasta = document.getElementById('rse-v-hasta')?.value || _hoyISO();
    _toast('⏳ Generando Excel de Viajes (Nueva Gestión, Anterior y General)...', 'info');

    try {
      var q = supabase.from('planillas').select('f,cam,ch,r,par,d,n,t').order('f', { ascending: false }).limit(8000);
      if (desde) q = q.gte('f', desde);
      if (hasta) q = q.lte('f', hasta);
      var r = await q;
      var rows = r.data || [];
      var tarifaAnt = 316.88; // $39.61/ton x 8 ton (Gestión Anterior)
      var tarifaNue = 261.20; // $32.65/ton x 8 ton (Nueva Gestión)

      var rowsNue = rows.filter(function (x) { return String(x.f || '') >= corte; });
      var rowsAnt = rows.filter(function (x) { return String(x.f || '') < corte; });

      var wb = XLSX.utils.book_new();
      var unidades = ['JAC-B001', 'JAC-B002', 'JAC-B003', 'JAC-B004', 'JAC-B005', 'JAC-B006', 'JAC-B007', 'JAC-B008', 'JAC-B009', 'JAC-B010', 'JAC-B011', 'JAC-B012'];
      var lastGen = Math.max(2, rows.length + 1);
      var lastNue = Math.max(2, rowsNue.length + 1);
      var lastAnt = Math.max(2, rowsAnt.length + 1);

      // 00_RESUMEN_GESTIONES (Nueva Gestión vs Gestión Anterior vs General)
      var aoaGest = [
        ['INVERSIONES BETANGAR C.A. — COMPARATIVO DE VIAJES Y FACTURACIÓN POR GESTIÓN'],
        ['Corte Nueva Gestión: ' + corte + ' · Tarifa Anterior: $' + tarifaAnt.toFixed(2) + '/viaje · Tarifa Nueva: $' + tarifaNue.toFixed(2) + '/viaje · Hasta: ' + hasta],
        [],
        ['GESTIÓN', 'PERÍODO', 'TARIFA / VIAJE ($)', 'VIAJES DIURNOS', 'VIAJES NOCTURNOS', 'TOTAL VIAJES', 'FACTURACIÓN TOTAL ($)'],
        [
          'Gestión Anterior', 'Hasta antes del ' + corte, tarifaAnt,
          { f: "SUM('03_GESTION_ANTERIOR'!F2:F" + lastAnt + ')' },
          { f: "SUM('03_GESTION_ANTERIOR'!G2:G" + lastAnt + ')' },
          { f: 'D5+E5' },
          { f: "SUM('03_GESTION_ANTERIOR'!I2:I" + lastAnt + ')' },
        ],
        [
          'Nueva Gestión', 'Desde ' + corte + ' al ' + hasta, tarifaNue,
          { f: "SUM('02_NUEVA_GESTION'!F2:F" + lastNue + ')' },
          { f: "SUM('02_NUEVA_GESTION'!G2:G" + lastNue + ')' },
          { f: 'D6+E6' },
          { f: "SUM('02_NUEVA_GESTION'!I2:I" + lastNue + ')' },
        ],
        [
          'TOTAL GENERAL (AMBAS GESTIONES)', (desde || 'Inicio') + ' al ' + hasta, '',
          { f: 'D5+D6' }, { f: 'E5+E6' }, { f: 'F5+F6' }, { f: 'G5+G6' },
        ],
      ];
      var wsGest = XLSX.utils.aoa_to_sheet(aoaGest);
      _setColWidths(wsGest, [32, 26, 18, 16, 18, 15, 22]);
      XLSX.utils.book_append_sheet(wb, wsGest, '00_RESUMEN_GESTIONES');

      // 01_TABLERO_UNIDADES_NOCTURNO
      var aoaTab = [
        ['INVERSIONES BETANGAR C.A. — USO POR UNIDAD (DIURNO VS. NOCTURNO Y POR GESTIÓN)'],
        ['Período: ' + (desde || 'Inicio') + ' al ' + hasta + ' · Corte Nueva Gestión: ' + corte],
        [],
        ['Unidad', 'Diurno (Gral)', 'Nocturno (Gral)', 'Total (Gral)', '% Nocturno', 'Viajes Gest. Anterior', 'Viajes Nueva Gestión', 'Nocturnos Nueva Gest.', 'Facturación Total ($)'],
      ];
      unidades.forEach(function (u, idx) {
        var rN = idx + 5;
        aoaTab.push([
          u,
          { f: "SUMIF('04_BASE_GENERAL'!$C$2:$C$" + lastGen + ',A' + rN + ",'04_BASE_GENERAL'!$G$2:$G$" + lastGen + ')' },
          { f: "SUMIF('04_BASE_GENERAL'!$C$2:$C$" + lastGen + ',A' + rN + ",'04_BASE_GENERAL'!$H$2:$H$" + lastGen + ')' },
          { f: 'B' + rN + '+C' + rN },
          { f: 'IF(D' + rN + '>0,C' + rN + '/D' + rN + ',0)' },
          { f: "SUMIF('03_GESTION_ANTERIOR'!$B$2:$B$" + lastAnt + ',A' + rN + ",'03_GESTION_ANTERIOR'!$H$2:$H$" + lastAnt + ')' },
          { f: "SUMIF('02_NUEVA_GESTION'!$B$2:$B$" + lastNue + ',A' + rN + ",'02_NUEVA_GESTION'!$H$2:$H$" + lastNue + ')' },
          { f: "SUMIF('02_NUEVA_GESTION'!$B$2:$B$" + lastNue + ',A' + rN + ",'02_NUEVA_GESTION'!$G$2:$G$" + lastNue + ')' },
          { f: "SUMIF('04_BASE_GENERAL'!$C$2:$C$" + lastGen + ',A' + rN + ",'04_BASE_GENERAL'!$K$2:$K$" + lastGen + ')' },
        ]);
      });
      aoaTab.push([
        'TOTAL FLOTA',
        { f: 'SUM(B5:B16)' }, { f: 'SUM(C5:C16)' }, { f: 'SUM(D5:D16)' },
        { f: 'IF(D17>0,C17/D17,0)' }, { f: 'SUM(F5:F16)' },
        { f: 'SUM(G5:G16)' }, { f: 'SUM(H5:H16)' }, { f: 'SUM(I5:I16)' },
      ]);
      var wsTab = XLSX.utils.aoa_to_sheet(aoaTab);
      _setColWidths(wsTab, [14, 14, 15, 13, 12, 20, 20, 20, 20]);
      XLSX.utils.book_append_sheet(wb, wsTab, '01_TABLERO_UNIDADES_NOCTURNO');

      function _buildSheetViajes(lista, tarifa) {
        var aoa = [['Fecha', 'Unidad', 'Chofer', 'Ruta', 'Parroquia', 'Diurno', 'Nocturno', 'Total Viajes', 'Monto ($)']];
        lista.forEach(function (x, idx) {
          var rN = idx + 2;
          aoa.push([
            x.f || '', x.cam || '', x.ch || '', x.r || '', x.par || '',
            _num(x.d), _num(x.n),
            { f: 'F' + rN + '+G' + rN },
            { f: 'H' + rN + '*' + tarifa },
          ]);
        });
        var ws = XLSX.utils.aoa_to_sheet(aoa);
        _setColWidths(ws, [12, 12, 32, 24, 24, 10, 10, 12, 14]);
        return ws;
      }

      XLSX.utils.book_append_sheet(wb, _buildSheetViajes(rowsNue, tarifaNue), '02_NUEVA_GESTION');
      XLSX.utils.book_append_sheet(wb, _buildSheetViajes(rowsAnt, tarifaAnt), '03_GESTION_ANTERIOR');

      // 04_BASE_GENERAL (Ambas gestiones unificadas)
      var aoaGen = [['Fecha', 'Gestión', 'Unidad', 'Chofer', 'Ruta', 'Parroquia', 'Diurno', 'Nocturno', 'Total Viajes', 'Tarifa ($)', 'Monto ($)']];
      rows.forEach(function (x, idx) {
        var rN = idx + 2;
        var esNue = String(x.f || '') >= corte;
        aoaGen.push([
          x.f || '', esNue ? 'Nueva Gestión' : 'Gestión Anterior', x.cam || '', x.ch || '', x.r || '', x.par || '',
          _num(x.d), _num(x.n),
          { f: 'G' + rN + '+H' + rN },
          esNue ? tarifaNue : tarifaAnt,
          { f: 'I' + rN + '*J' + rN },
        ]);
      });
      var wsGen = XLSX.utils.aoa_to_sheet(aoaGen);
      _setColWidths(wsGen, [12, 18, 12, 32, 24, 24, 10, 10, 12, 12, 14]);
      XLSX.utils.book_append_sheet(wb, wsGen, '04_BASE_GENERAL');

      XLSX.writeFile(wb, '03_Relacion_de_Viajes_Gestiones_y_Nocturno_Betangar_' + hasta + '.xlsx');
      _toast('✅ Excel de Viajes (Nueva Gestión, Anterior y General) descargado', 'exito');
    } catch (e) {
      _toast('Error generando Relación de Viajes: ' + (e && e.message), 'error');
    }
  };

  // ── PORTADA IMPRIMIBLE CON LOGO OFICIAL DE BETANGAR ───────────────────────
  window.rseImprimirPortada = function () {
    if (typeof abrirImpresionPremium !== 'function') { window.print(); return; }
    var mes = document.getElementById('rse-mes')?.value || _hoyISO().slice(0, 7);
    var desde = document.getElementById('rse-v-desde')?.value || '';
    var hasta = document.getElementById('rse-v-hasta')?.value || _hoyISO();
    var body =
      '<div style="display:flex;align-items:center;gap:14px;padding:12px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;margin-bottom:14px">' +
        '<img src="logo.png" alt="Betangar" style="height:56px;width:auto;object-fit:contain">' +
        '<div><div style="font-size:16px;font-weight:800;color:#0f2340">INVERSIONES BETANGAR C.A.</div>' +
        '<div style="font-size:12px;color:#475569">Paquete Ejecutivo para Socios · Tasa BCV (' + _esc(_RSE_TASAS.fecha || _hoyISO()) + '): USD Bs. ' + _fmt(_RSE_TASAS.bcv) + ' · EURO Bs. ' + _fmt(_RSE_TASAS.euro) + '</div></div>' +
      '</div>' +
      '<table><thead><tr><th>Reporte Excel</th><th>Período</th><th>Contenido</th></tr></thead><tbody>' +
        '<tr><td><b>1. Informe de Gestión Administrativa</b></td><td>Mes ' + _esc(mes) + '</td><td>Resumen Ejecutivo, Cobranza, Aporte Social (3%), Fiel Cumplimiento (10% / 7%–7,5%), Cambio de Moneda y Banco BNC.</td></tr>' +
        '<tr><td><b>2. Cuentas por Pagar y Flujo de Caja</b></td><td>Al ' + _esc(_hoyISO()) + '</td><td>Disponibilidad BNC, Reservas Semanales (Nómina $' + _fmt(_RSE_RES.nomina_usd, 0) + ', Gasoil $' + _fmt(_RSE_RES.gasoil_usd, 0) + ', Cuota €' + _fmt(_RSE_RES.cuota_eur, 0) + '), Registro CxP e Historial de Pagos.</td></tr>' +
        '<tr><td><b>3. Relación de Viajes y Turno Nocturno</b></td><td>' + _esc(desde) + ' al ' + _esc(hasta) + '</td><td>Tablero por Unidad (JAC-B001 a JAC-B012) separando Diurno vs. Nocturno y Base Única de Viajes.</td></tr>' +
      '</tbody></table>';
    abrirImpresionPremium('Reportes Ejecutivos para Socios', 'Inversiones Betangar C.A. · Generado el ' + _hoyISO(), '', body);
  };
})();
