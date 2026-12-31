// ═══════════════════════════════════════════════════════════════════════════════
// MÓDULO INTEGRAL DE PORTERÍA, CONTROL DE PLANTA Y SEGURIDAD FÍSICA (P.C.P.)
// Interconectado en vivo con Flota, Checklist, Taller/Mecánico, Compras y Combustible.
// 100% marca blanca, retrocompatible con registros históricos y seguro sin conexión.
// ═══════════════════════════════════════════════════════════════════════════════
(function () {
  'use strict';

  var PCP = {
    iniciado: false,
    tab: 'vivo',
    vista: 'tabla',
    pag: 1,
    porPag: 50,
    filas: [],
    cargando: false,
    truncado: false,
    abiertos: [],
    hoyFilas: [],
    personas: [],
    proveedores: [],
    erp: {
      rango: '',
      checklists: [],
      comprasComb: [],
      ordenes: [],
      anomalias: []
    },
    cfg: {
      metaSalida: '07:30',
      silencioMin: 120,
      lphPlanta: 12
    },
    modalAccionFlota: 'salio',
    modalTipoAcceso: 'visita',
    modalSentidoAcceso: 'llego',
    modalEventoPlanta: 'corte_inicio',
    modalNivelNov: 'info'
  };

  try {
    var savedCfg = JSON.parse(localStorage.getItem('btg_pcp_cfg') || '{}');
    if (savedCfg.metaSalida) PCP.cfg.metaSalida = savedCfg.metaSalida;
    if (Number(savedCfg.silencioMin) > 0) PCP.cfg.silencioMin = Number(savedCfg.silencioMin);
    if (Number(savedCfg.lphPlanta) >= 0) PCP.cfg.lphPlanta = Number(savedCfg.lphPlanta);
  } catch (e) {}

  function guardarCfgLocal() {
    try { localStorage.setItem('btg_pcp_cfg', JSON.stringify(PCP.cfg)); } catch (e) {}
  }

  function esc(s) {
    if (typeof _mEsc === 'function') return _mEsc(s);
    if (typeof _escHtml === 'function') return _escHtml(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function hoyISO() {
    return (typeof fechaVE === 'function') ? fechaVE() : new Date().toISOString().slice(0, 10);
  }

  function horaActualTxt() {
    return new Date().toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' });
  }

  function sumarDiasISO(iso, delta) {
    try {
      var p = String(iso || hoyISO()).split('-');
      var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
      d.setDate(d.getDate() + delta);
      var y = d.getFullYear();
      var m = String(d.getMonth() + 1).padStart(2, '0');
      var day = String(d.getDate()).padStart(2, '0');
      return y + '-' + m + '-' + day;
    } catch (e) {
      return hoyISO();
    }
  }

  function fmtFechaCorta(iso) {
    if (!iso) return '—';
    if (typeof formatFecha === 'function') return formatFecha(iso);
    var p = String(iso).slice(0, 10).split('-');
    return p.length === 3 ? (p[2] + '/' + p[1] + '/' + p[0]) : String(iso);
  }

  function fmtDuracion(min) {
    var m = Math.max(0, Math.round(Number(min) || 0));
    if (!m) return '0m';
    var h = Math.floor(m / 60);
    var r = m % 60;
    return h > 0 ? (h + 'h ' + (r ? r + 'm' : '')).trim() : (r + 'm');
  }

  function usuarioActual() {
    return (typeof SESION !== 'undefined' && SESION && SESION.nombre) ? SESION.nombre : 'Vigilancia';
  }

  function rolActual() {
    return (typeof SESION !== 'undefined' && SESION && SESION.rol) ? String(SESION.rol).toLowerCase() : '';
  }

  function listaUnidades() {
    if (typeof PORT_CAMS_LISTA === 'function') return PORT_CAMS_LISTA() || [];
    if (typeof _unidadesTodas === 'function') return _unidadesTodas() || [];
    if (typeof FLOTA !== 'undefined' && FLOTA) return Object.keys(FLOTA);
    return [];
  }

  function mapaUnidadesSet() {
    var m = {};
    listaUnidades().forEach(function (u) {
      m[String(u || '').trim().toUpperCase()] = u;
    });
    return m;
  }

  // ── CATÁLOGO DE CATEGORÍAS OPERATIVAS Y RETROCOMPATIBILIDAD ─────────────────
  var CATS = {
    flota:            { lbl: 'Flota propia',          ico: '🚛', col: '#f59e0b', bg: 'rgba(245,158,11,.15)' },
    personal:         { lbl: 'Personal interno',      ico: '👷', col: '#10b981', bg: 'rgba(16,185,129,.15)' },
    visita:           { lbl: 'Visita / Cliente',      ico: '👤', col: '#3b82f6', bg: 'rgba(59,130,246,.15)' },
    contratista:      { lbl: 'Proveedor / Servicio',  ico: '🏢', col: '#6366f1', bg: 'rgba(99,102,241,.15)' },
    cisterna:         { lbl: 'Cisterna / Suministro', ico: '⛽', col: '#06b6d4', bg: 'rgba(6,182,212,.15)' },
    energia:          { lbl: 'Energía y Plantas',     ico: '⚡', col: '#eab308', bg: 'rgba(234,179,8,.16)' },
    perimetro:        { lbl: 'Cercado y Perímetro',   ico: '🛡️', col: '#8b5cf6', bg: 'rgba(139,92,246,.16)' },
    alarma_ci:        { lbl: 'Alarmas / Bombas CI',   ico: '🔥', col: '#ef4444', bg: 'rgba(239,68,68,.16)' },
    ronda:            { lbl: 'Ronda / Relevo PCP',    ico: '🔦', col: '#14b8a6', bg: 'rgba(20,184,166,.15)' },
    incidente_chofer: { lbl: 'Reporte de Chofer',     ico: '🚨', col: '#dc2626', bg: 'rgba(220,38,38,.16)' },
    novedad:          { lbl: 'Novedad general',       ico: '⚠️', col: '#64748b', bg: 'rgba(100,116,139,.16)' }
  };

  // Extrae minutos del día (0..1439) en zona America/Caracas sin ordenar texto 12h
  function minDelDia(r) {
    if (r && r.hora) {
      var s = String(r.hora).trim().toLowerCase();
      var m12 = s.match(/(\d{1,2})\s*:\s*(\d{2})\s*([ap])\.?\s*m\.?/i);
      if (m12) {
        var h = parseInt(m12[1], 10);
        var mi = parseInt(m12[2], 10);
        var esPm = m12[3].toLowerCase() === 'p';
        if (esPm && h < 12) h += 12;
        if (!esPm && h === 12) h = 0;
        return h * 60 + mi;
      }
      var m24 = s.match(/^(\d{1,2})\s*:\s*(\d{2})/);
      if (m24) {
        return (parseInt(m24[1], 10) % 24) * 60 + parseInt(m24[2], 10);
      }
    }
    if (r && r.created_at) {
      try {
        var d = new Date(r.created_at);
        var parts = new Intl.DateTimeFormat('en-US', {
          timeZone: 'America/Caracas',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        }).formatToParts(d);
        var hh = 0, mm = 0;
        parts.forEach(function (p) {
          if (p.type === 'hour') hh = parseInt(p.value, 10) % 24;
          if (p.type === 'minute') mm = parseInt(p.value, 10) || 0;
        });
        return hh * 60 + mm;
      } catch (e) {}
    }
    return -1;
  }

  function turnoDeMin(min) {
    if (min < 0) return 'manana';
    if (min >= 360 && min < 840) return 'manana';   // 06:00 - 13:59
    if (min >= 840 && min < 1320) return 'tarde';   // 14:00 - 21:59
    return 'noche';                                 // 22:00 - 05:59
  }

  function hora24Txt(min, fallback) {
    if (min < 0) return fallback || '--:--';
    var h = Math.floor(min / 60) % 24;
    var m = min % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }

  // Clasifica cualquier fila (nueva o histórica sin columna categoria)
  function enriquecerFila(r, setUnidades, setPersonal) {
    if (!r) return r;
    var cat = r.categoria && CATS[r.categoria] ? r.categoria : '';
    var txt = (String(r.nombre || '') + ' ' + String(r.detalle || '') + ' ' + String(r.subtipo || '')).toLowerCase();
    var nomUp = String(r.nombre || '').trim().toUpperCase();
    var unidadDetectada = '';

    if (setUnidades[nomUp]) {
      unidadDetectada = setUnidades[nomUp];
    } else {
      var mFall = nomUp.match(/FALLA\/NOVEDAD\s*[—\-:]\s*([A-Z0-9\-]+)/);
      if (mFall && setUnidades[mFall[1]]) unidadDetectada = setUnidades[mFall[1]];
    }

    if (!cat) {
      if (r.tipo === 'incidencia') {
        cat = 'incidente_chofer';
      } else if (r.tipo === 'galpon') {
        if (/cisterna|gasoil|diesel|combustible|glp|gas\b/i.test(txt) && !unidadDetectada) cat = 'cisterna';
        else if (/repuesto|proveedor|herramienta|material/i.test(txt) && !unidadDetectada) cat = 'contratista';
        else cat = 'flota';
      } else if (/cercado|per[ií]metro|cerco|concertina|port[oó]n\s+abierto|puerta\s+perimetral/i.test(txt)) {
        cat = 'perimetro';
      } else if (/alarma|delta\s*fire|bomba\s*ci|contra\s*incendio|incendio|humo|extintor|zona\s*z?\d/i.test(txt)) {
        cat = 'alarma_ci';
      } else if (/corte\s+el[eé]ctrico|sin\s+energ[ií]a|corpoelec|energ[ií]a\s+comercial|planta\s+el[eé]ctrica|planta\s+verde|planta\s+blanca|generador|restablec/i.test(txt)) {
        cat = 'energia';
      } else if (/ronda|recorrido|relevo|entrega\s+de\s+(?:turno|guardia)|cambio\s+de\s+turno|sin\s+novedad/i.test(txt)) {
        cat = 'ronda';
      } else if (/cisterna|descarga\s+de\s+(?:combustible|gasoil|glp)/i.test(txt)) {
        cat = 'cisterna';
      } else if (r.tipo === 'entrada_salida') {
        if (setPersonal && setPersonal[nomUp]) cat = 'personal';
        else if (/contratista|proveedor|t[eé]cnico|mantenimiento\s+externo/i.test(txt)) cat = 'contratista';
        else cat = 'visita';
      } else if (unidadDetectada) {
        cat = 'flota';
      } else {
        cat = 'novedad';
      }
    }

    var sub = String(r.subtipo || '');
    var direccion = '';
    if (/lleg|entr|ingres/i.test(sub)) direccion = 'ingreso';
    else if (/sali/i.test(sub)) direccion = 'salida';
    else if (/taller/i.test(sub)) direccion = 'taller';

    var esCritico = /urgente|accidente|alarma|disparo|corte|falla/i.test(sub + ' ' + String(r.alerta_erp || '')) ||
                    cat === 'alarma_ci' || cat === 'incidente_chofer';

    var estadoGest = r.estado_gestion || '';
    if (!estadoGest && (r.tipo === 'incidencia' || /^FALLA\/NOVEDAD/i.test(String(r.nombre || '')) || String(r.subtipo || '').toLowerCase() === 'urgente')) {
      estadoGest = 'abierta';
    }

    var min = minDelDia(r);
    return Object.assign({}, r, {
      _cat: cat,
      _catInfo: CATS[cat] || CATS.novedad,
      _unidad: unidadDetectada || (cat === 'flota' || cat === 'incidente_chofer' ? String(r.nombre || '').trim() : ''),
      _dir: direccion,
      _crit: esCritico,
      _estadoGest: estadoGest,
      _min: min,
      _hora24: hora24Txt(min, r.hora),
      _turno: turnoDeMin(min)
    });
  }

  function mapaPersonalSet() {
    var m = {};
    (PCP.personas || []).forEach(function (p) {
      if (p && p.nombre) m[String(p.nombre).trim().toUpperCase()] = p.cargo || 'Personal';
    });
    if (typeof EMPLEADOS !== 'undefined' && Array.isArray(EMPLEADOS)) {
      EMPLEADOS.forEach(function (e) {
        if (e && e.activo !== false && e.nombre) m[String(e.nombre).trim().toUpperCase()] = e.cargo || 'Personal';
      });
    }
    return m;
  }

  // ── CARGA DE CATÁLOGOS SEGUROS Y CONTEXTO ERP ───────────────────────────────
  async function cargarCatalogosGarita() {
    if (!(typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase)) return;
    try {
      var rp = await supabase.rpc('porteria_personas');
      if (rp && !rp.error && Array.isArray(rp.data)) PCP.personas = rp.data;
    } catch (e) {}
    try {
      var rpv = await supabase.rpc('porteria_proveedores');
      if (rpv && !rpv.error && Array.isArray(rpv.data)) PCP.proveedores = rpv.data;
    } catch (e) {}
    poblarDatalistsGarita();
  }

  function poblarDatalistsGarita() {
    var empDl = document.getElementById('pcp-dl-personas');
    if (empDl) {
      var setP = mapaPersonalSet();
      empDl.innerHTML = Object.keys(setP).sort().map(function (n) {
        return '<option value="' + esc(n) + '">' + esc(setP[n] || '') + '</option>';
      }).join('');
    }
    var provDl = document.getElementById('pcp-dl-proveedores');
    if (provDl) {
      var lst = (PCP.proveedores || []).map(function (p) { return p.nombre; });
      if (!lst.length && typeof PROVEEDORES !== 'undefined' && Array.isArray(PROVEEDORES)) {
        lst = PROVEEDORES.filter(function (p) { return p && p.activo !== false && p.nombre; }).map(function (p) { return p.nombre; });
      }
      provDl.innerHTML = lst.map(function (n) {
        return '<option value="' + esc(n) + '">';
      }).join('');
    }
  }

  async function asegurarContextoERP(desde, hasta) {
    if (!(typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase)) return;
    var clave = desde + '|' + hasta;
    var desdeMargen = sumarDiasISO(desde, -1);
    var hastaMargen = sumarDiasISO(hasta, 1);
    try {
      var promesas = [
        supabase.from('checklist').select('id,fecha,cam,conductor,hora_salida,hora_entrada,km_salida,km_entrada,estado_vehiculo,created_at').gte('fecha', desde).lte('fecha', hasta).limit(3000),
        supabase.from('combustible_compras').select('id,fecha,proveedor,litros,factura,nota,created_at').gte('fecha', desdeMargen).lte('fecha', hastaMargen).limit(1000),
        supabase.from('anomalias').select('id,cam,label,critico,detalle,origen,fecha_reporte,estado,resuelta_at').gte('fecha_reporte', desde).lte('fecha_reporte', hasta).limit(1000)
      ];
      var rol = rolActual();
      var puedeOrdenes = rol && rol !== 'vigilante' && rol !== 'asistencia';
      if (puedeOrdenes) {
        promesas.push(supabase.from('ordenes_servicio').select('id,numero,fecha,proveedor,unidad,tipo,estado,descripcion').gte('fecha', desdeMargen).lte('fecha', hastaMargen).limit(1000));
      }
      var res = await Promise.all(promesas);
      PCP.erp.rango = clave;
      PCP.erp.checklists = (res[0] && !res[0].error && res[0].data) ? res[0].data : [];
      PCP.erp.comprasComb = (res[1] && !res[1].error && res[1].data) ? res[1].data : [];
      PCP.erp.anomalias = (res[2] && !res[2].error && res[2].data) ? res[2].data : [];
      PCP.erp.ordenes = (puedeOrdenes && res[3] && !res[3].error && res[3].data) ? res[3].data : [];
    } catch (e) {}
  }

  // ── INTERCONEXIÓN REAL CON TALLER / MECÁNICO Y ANOMALÍAS ────────────────────
  async function sincronizarUnidadConTaller(cam, motivo, fotoUrl) {
    if (!cam) return;
    var hoy = hoyISO();
    var quien = usuarioActual();
    var nota = (motivo ? ('[Portería] ' + motivo) : '[Portería] Ingreso a taller reportado en portón');
    if (typeof KM_DATA !== 'undefined' && KM_DATA) {
      if (!KM_DATA[cam]) KM_DATA[cam] = { mant: [] };
      KM_DATA[cam].estado = 'taller';
      KM_DATA[cam].nota_estado = nota;
      KM_DATA[cam].estado_desde = KM_DATA[cam].estado_desde || hoy;
      KM_DATA[cam].estado_confirmado = true;
    }
    var cambios = {
      estado: 'taller',
      nota_estado: nota,
      estado_desde: hoy,
      estado_confirmado: true,
      updated_by: quien
    };
    var okKm = false;
    if (typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase) {
      try {
        var rk = await supabase.from('km_data').update(cambios).eq('cam', cam).select();
        if (rk && !rk.error && rk.data && rk.data.length) okKm = true;
      } catch (e) {}
    }
    if (!okKm && typeof guardarEnCola === 'function') {
      guardarEnCola('km_data', Object.assign({ cam: cam }, cambios));
    }

    // Abrir anomalía en Taller para que el mecánico la vea y pueda pedir repuesto o cerrarla
    var detAnom = (motivo || 'Enviado a taller desde Portería') + (fotoUrl ? ' (con evidencia fotográfica en Portería)' : '');
    if (typeof anomAbrirDesdeOficina === 'function') {
      try {
        await anomAbrirDesdeOficina(cam, [{
          item: 'porteria_' + hoy,
          label: 'Reporte en portón: ' + (motivo ? motivo.slice(0, 60) : 'Ingreso a taller'),
          critico: true
        }], detAnom, quien);
      } catch (e) {}
    }
    try { if (typeof renderFlotaDash === 'function') renderFlotaDash(); } catch (e) {}
    try { if (typeof renderChecklistAnomalias === 'function') renderChecklistAnomalias(); } catch (e) {}
  }

  // Inyecta en #sec-mecanico los reportes en ruta de choferes y fallas abiertas de portería
  async function renderBandejaPorteriaEnMecanico() {
    var secMec = document.getElementById('sec-mecanico');
    var cardAnom = document.getElementById('mec-anomalias');
    if (!secMec || !cardAnom || !(typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase)) return;
    var host = document.getElementById('mec-porteria-pendientes');
    if (!host) {
      var parentCard = cardAnom.closest('.card');
      if (!parentCard || !parentCard.parentNode) return;
      host = document.createElement('div');
      host.id = 'mec-porteria-pendientes';
      host.className = 'card';
      host.style.marginBottom = '12px';
      parentCard.parentNode.insertBefore(host, parentCard.nextSibling);
    }
    try {
      var desde30 = sumarDiasISO(hoyISO(), -30);
      var r = await supabase.from('porteria')
        .select('*')
        .gte('fecha', desde30)
        .in('tipo', ['incidencia', 'novedad', 'galpon'])
        .order('created_at', { ascending: false })
        .limit(300);
      if (!r || r.error) { host.style.display = 'none'; return; }
      var setU = mapaUnidadesSet();
      var abiertas = (r.data || []).map(function (x) { return enriquecerFila(x, setU, {}); }).filter(function (x) {
        if (x.estado_gestion === 'resuelta' || x.estado_gestion === 'descartada') return false;
        if (x.tipo === 'incidencia') return true;
        if (x._unidad && (x.estado_gestion === 'abierta' || /^FALLA\/NOVEDAD/i.test(String(x.nombre || '')))) return true;
        return false;
      });
      if (!abiertas.length) {
        host.style.display = 'none';
        return;
      }
      host.style.display = 'block';
      host.innerHTML =
        '<div class="sh" style="display:flex;justify-content:space-between;align-items:center">' +
          '<div class="st">🚨 Reportes en Ruta y Portón (' + abiertas.length + ')</div>' +
          '<div style="font-size:10px;color:var(--text3)">choferes y portería</div>' +
        '</div>' +
        '<div style="margin-top:6px">' +
        abiertas.slice(0, 25).map(function (x) {
          var idEsc = esc(x.id);
          var camEsc = esc(x._unidad || x.nombre || '');
          var fotoBtn = x.foto_url
            ? '<button class="btn btn-s btn-xs" data-r="' + esc(x.foto_url) + '" onclick="verFotoPrivada(\'insumos\',this.getAttribute(\'data-r\'))">📷 Foto</button>'
            : '';
          var reqBtn = (x._unidad && typeof reqNuevo === 'function')
            ? '<button class="btn btn-s btn-xs" onclick="window.PCP_pedirRepuestoDesdeReporte(\'' + camEsc + '\',\'' + esc(String(x.detalle || x.subtipo || '').replace(/'/g, '')) + '\')">📋 Pedir repuesto</button>'
            : '';
          return '<div style="padding:8px 0;border-bottom:1px dashed var(--border);display:flex;justify-content:space-between;gap:8px;align-items:flex-start;flex-wrap:wrap">' +
            '<div style="flex:1;min-width:190px">' +
              '<div style="font-size:12px;font-weight:700;color:#ef4444">' + esc(x._unidad || x.nombre || 'Unidad') +
                ' <span style="font-size:10px;color:var(--text2);font-weight:600">· ' + esc(x.tipo === 'incidencia' ? ('Chofer: ' + (x.subtipo || 'incidencia')) : 'Portería') + '</span></div>' +
              '<div style="font-size:11px;color:var(--text1);margin-top:2px">' + esc(x.detalle || x.nombre || '') + '</div>' +
              '<div style="font-size:10px;color:var(--text3);margin-top:2px">' + fmtFechaCorta(x.fecha) + ' · ' + esc(x.hora || '') + (x.vigilante ? (' · ' + esc(x.vigilante)) : '') + '</div>' +
            '</div>' +
            '<div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">' +
              fotoBtn + reqBtn +
              '<button class="btn btn-g btn-xs" onclick="window.PCP_resolverEvento(\'' + idEsc + '\')">✅ Atendido</button>' +
            '</div>' +
          '</div>';
        }).join('') +
        '</div>';
    } catch (e) {
      host.style.display = 'none';
    }
  }

  // ── MONTAJE DE LA INTERFAZ DE 3 PESTAÑAS EN #sec-porteria ───────────────────
  function montarEstructuraPorteria() {
    var sec = document.getElementById('sec-porteria');
    if (!sec || document.getElementById('pcp-root')) return;

    var marcaTxt = (typeof brandNom === 'function' ? brandNom() : 'FLOTAMAX') + ' · PORTERÍA';
    var oldMarca = sec.querySelector('[data-marca-kiosco]');
    if (oldMarca && oldMarca.textContent) marcaTxt = oldMarca.textContent;

    sec.innerHTML =
      '<div id="pcp-root" style="max-width:1240px;margin:0 auto;padding:6px">' +
        '<datalist id="pcp-dl-personas"></datalist>' +
        '<datalist id="pcp-dl-proveedores"></datalist>' +
        '<div class="card" style="background:linear-gradient(135deg,#1e3a5f 0%,#152944 100%);border:none;margin-bottom:12px;padding:15px 20px">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">' +
            '<div>' +
              '<div style="color:#7dc941;font-size:11px;font-weight:800;letter-spacing:1px" data-marca-kiosco="PORTERÍA">' + esc(marcaTxt) + '</div>' +
              '<div style="color:#fff;font-size:16px;font-weight:800;margin-top:2px">Control de Planta, Portón y Seguridad Física (P.C.P.)</div>' +
              '<div id="port-fecha-hdr" style="color:rgba(255,255,255,.78);font-size:12px;margin-top:2px"></div>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">' +
              '<button class="btn btn-s btn-sm" onclick="window.PCP_abrirModalInformes()" style="background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);color:#fff;font-weight:700;padding:8px 13px">🖨️ Informes PDF / Excel</button>' +
              '<div style="text-align:right">' +
                '<div style="color:rgba(255,255,255,.55);font-size:10px;text-transform:uppercase">Hora local</div>' +
                '<div id="port-hora-hdr" style="color:#7dc941;font-size:20px;font-weight:800;font-family:var(--m)"></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        // Navegación de 3 pestañas
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;border-bottom:1px solid var(--border);padding-bottom:10px">' +
          '<button id="pcp-tab-btn-vivo" class="btn btn-g btn-sm" onclick="window.PCP_irTab(\'vivo\')" style="padding:9px 15px;font-size:12.5px;font-weight:800">🟢 En Planta Ahora (1 Toque)</button>' +
          '<button id="pcp-tab-btn-bitacora" class="btn btn-s btn-sm" onclick="window.PCP_irTab(\'bitacora\')" style="padding:9px 15px;font-size:12.5px;font-weight:700">🔎 Bitácora y Filtros</button>' +
          '<button id="pcp-tab-btn-analisis" class="btn btn-s btn-sm" onclick="window.PCP_irTab(\'analisis\')" style="padding:9px 15px;font-size:12.5px;font-weight:700">📊 Análisis Operativo, Cruces ERP e Informes</button>' +
        '</div>' +

        // PESTAÑA 1: EN PLANTA AHORA
        '<div id="pcp-pane-vivo">' +
          '<div id="pcp-contingencias-box"></div>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:10px;margin-bottom:12px">' +
            '<div class="card" onclick="window.PCP_abrirFlota()" style="cursor:pointer;padding:16px;border-left:4px solid #f59e0b">' +
              '<div style="display:flex;align-items:center;gap:10px">' +
                '<span style="font-size:28px">🚛</span>' +
                '<div><div style="font-size:14px;font-weight:800;color:var(--text1)">Movimiento de Flota</div>' +
                '<div style="font-size:11px;color:var(--text3)">Salida, ingreso o paso a taller</div></div>' +
              '</div>' +
            '</div>' +
            '<div class="card" onclick="window.PCP_abrirAcceso()" style="cursor:pointer;padding:16px;border-left:4px solid #3b82f6">' +
              '<div style="display:flex;align-items:center;gap:10px">' +
                '<span style="font-size:28px">🚶</span>' +
                '<div><div style="font-size:14px;font-weight:800;color:var(--text1)">Personas / Terceros</div>' +
                '<div style="font-size:11px;color:var(--text3)">Visitas, proveedores, cisternas</div></div>' +
              '</div>' +
            '</div>' +
            '<div class="card" onclick="window.PCP_abrirPlanta()" style="cursor:pointer;padding:16px;border-left:4px solid #eab308">' +
              '<div style="display:flex;align-items:center;gap:10px">' +
                '<span style="font-size:28px">⚡</span>' +
                '<div><div style="font-size:14px;font-weight:800;color:var(--text1)">Energía, Cercado y CI</div>' +
                '<div style="font-size:11px;color:var(--text3)">Cortes, plantas, cercado, alarmas</div></div>' +
              '</div>' +
            '</div>' +
            '<div class="card" onclick="window.PCP_abrirNovedad()" style="cursor:pointer;padding:16px;border-left:4px solid #ef4444">' +
              '<div style="display:flex;align-items:center;gap:10px">' +
                '<span style="font-size:28px">⚠️</span>' +
                '<div><div style="font-size:14px;font-weight:800;color:var(--text1)">Novedad / Relevo</div>' +
                '<div style="font-size:11px;color:var(--text3)">Entrega de guardia o incidente</div></div>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="card" style="margin-bottom:12px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;background:var(--bg2)">' +
            '<div style="font-size:12px;color:var(--text2)">🔦 <b>Control rápido de ronda:</b> deja constancia inmediata del recorrido perimetral con tu usuario y hora exacta.</div>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
              '<button class="btn btn-g btn-xs" onclick="window.PCP_registrarRondaRapida(\'Perímetro y galpón sin novedad\')" style="padding:7px 12px;font-size:12px">✅ Ronda sin novedad (1 toque)</button>' +
              '<button class="btn btn-s btn-xs" onclick="window.PCP_abrirNovedad(\'ronda\')" style="padding:7px 11px;font-size:12px">📝 Ronda con observación</button>' +
            '</div>' +
          '</div>' +

          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px">' +
            '<div class="card">' +
              '<div class="sh" style="display:flex;justify-content:space-between;align-items:center">' +
                '<div class="st">🏢 En planta ahora (salida en 1 clic)</div>' +
                '<span id="pcp-adentro-cnt" style="font-size:11px;color:var(--text3)">0 adentro</span>' +
              '</div>' +
              '<div id="pcp-adentro-lista" style="margin-top:8px;font-size:12px;color:var(--text3)">Cargando…</div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="sh" style="display:flex;justify-content:space-between;align-items:center">' +
                '<div class="st">🚛 Estado físico de Flota hoy</div>' +
                '<span id="pcp-flota-hoy-res" style="font-size:11px;color:var(--text3)"></span>' +
              '</div>' +
              '<div id="pcp-flota-hoy-box" style="margin-top:8px;font-size:12px;color:var(--text3)">Cargando…</div>' +
            '</div>' +
          '</div>' +

          '<div class="card" style="margin-top:12px">' +
            '<div class="sh" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">' +
              '<div class="st">📋 Últimos movimientos registrados hoy</div>' +
              '<button class="btn btn-s btn-xs" onclick="window.PCP_irTab(\'bitacora\',true)">🔎 Abrir bitácora completa con filtros →</button>' +
            '</div>' +
            '<div id="pcp-ultimos-hoy" style="margin-top:8px;font-size:12px;color:var(--text3)">Cargando…</div>' +
          '</div>' +
        '</div>' +

        // PESTAÑA 2: BITÁCORA Y FILTROS
        '<div id="pcp-pane-bitacora" style="display:none"></div>' +

        // PESTAÑA 3: ANÁLISIS ERP E INFORMES
        '<div id="pcp-pane-analisis" style="display:none"></div>' +
      '</div>';

    montarPaneBitacora();
    montarPaneAnalisis();
    if (typeof window.BTG_refrescarGuia === 'function') {
      try { window.BTG_refrescarGuia(); } catch (e) {}
    }
  }

  function actualizarRelojHeader() {
    var now = new Date();
    var h = document.getElementById('port-hora-hdr');
    var f = document.getElementById('port-fecha-hdr');
    if (h) h.textContent = now.toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' });
    if (f) f.textContent = (typeof fmtFechaDow === 'function') ? fmtFechaDow(now) : fmtFechaCorta(hoyISO());
  }

  window.PCP_irTab = function (tab, forzarHoy) {
    PCP.tab = tab;
    ['vivo', 'bitacora', 'analisis'].forEach(function (t) {
      var pane = document.getElementById('pcp-pane-' + t);
      var btn = document.getElementById('pcp-tab-btn-' + t);
      if (pane) pane.style.display = (t === tab) ? 'block' : 'none';
      if (btn) {
        btn.className = (t === tab) ? 'btn btn-g btn-sm' : 'btn btn-s btn-sm';
        btn.style.fontWeight = (t === tab) ? '800' : '700';
      }
    });
    if (tab === 'vivo') {
      cargarPanelVivo();
    } else if (tab === 'bitacora') {
      if (forzarHoy) aplicarPresetFechas('hoy', true);
      else consultarBitacora();
    } else if (tab === 'analisis') {
      cargarYRenderAnalisis();
    }
  };

  // ── PESTAÑA 1: CARGA Y ACCIONES EN 1 TOQUE ──────────────────────────────────
  async function cargarPanelVivo() {
    if (!(typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase)) {
      var u = document.getElementById('pcp-ultimos-hoy');
      if (u) u.innerHTML = 'Sin conexión activa con la base de datos.';
      return;
    }
    var hoy = hoyISO();
    var ayer = sumarDiasISO(hoy, -2);
    try {
      var res = await Promise.all([
        supabase.from('porteria').select('*').eq('fecha', hoy).order('created_at', { ascending: false }).limit(400),
        supabase.from('porteria').select('*').eq('ciclo_abierto', true).gte('fecha', ayer).order('created_at', { ascending: false }).limit(100),
        supabase.from('checklist').select('cam,conductor,hora_salida,hora_entrada,estado_vehiculo').eq('fecha', hoy).limit(300)
      ]);
      var setU = mapaUnidadesSet();
      var setP = mapaPersonalSet();
      PCP.hoyFilas = ((res[0] && res[0].data) || []).map(function (x) { return enriquecerFila(x, setU, setP); });
      PCP.abiertos = ((res[1] && res[1].data) || []).map(function (x) { return enriquecerFila(x, setU, setP); });
      var clHoy = (res[2] && res[2].data) || [];
      pintarContingenciasActivas();
      pintarPersonasAdentro();
      pintarResumenFlotaHoy(clHoy);
      pintarUltimosHoy();
    } catch (e) {}
  }

  function minutosDesdeApertura(r) {
    if (r && r.created_at) {
      var diff = Math.round((Date.now() - new Date(r.created_at).getTime()) / 60000);
      if (diff >= 0 && diff < 43200) return diff;
    }
    var mNow = minDelDia({ created_at: new Date().toISOString() });
    var mRow = minDelDia(r);
    if (mNow >= 0 && mRow >= 0) return Math.max(1, mNow >= mRow ? (mNow - mRow) : (1440 - mRow + mNow));
    return 0;
  }

  function pintarContingenciasActivas() {
    var box = document.getElementById('pcp-contingencias-box');
    if (!box) return;
    var conts = (PCP.abiertos || []).filter(function (x) {
      return x._cat === 'energia' || x._cat === 'perimetro' || x._cat === 'alarma_ci';
    });
    if (!conts.length) { box.innerHTML = ''; return; }
    box.innerHTML = conts.map(function (c) {
      var mins = minutosDesdeApertura(c);
      var col = c._cat === 'alarma_ci' ? '#ef4444' : (c._cat === 'perimetro' ? '#8b5cf6' : '#eab308');
      return '<div class="card" style="margin-bottom:10px;padding:11px 14px;border:1px solid ' + col + ';background:rgba(239,68,68,.08);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<div>' +
          '<div style="font-size:12.5px;font-weight:800;color:' + col + '">' + c._catInfo.ico + ' CONTINGENCIA ACTIVA: ' + esc(c.nombre || c.subtipo) + ' · <span style="font-family:var(--m)">' + fmtDuracion(mins) + ' en curso</span></div>' +
          '<div style="font-size:11px;color:var(--text2);margin-top:2px">Inicio: ' + fmtFechaCorta(c.fecha) + ' ' + esc(c.hora || '') + (c.detalle ? (' · ' + esc(c.detalle)) : '') + '</div>' +
        '</div>' +
        '<button class="btn btn-g btn-xs" onclick="window.PCP_cerrarCiclo(\'' + esc(c.id) + '\',\'contingencia\')" style="padding:7px 12px;font-weight:800">✅ Marcar restablecido / Cerrar (' + fmtDuracion(mins) + ')</button>' +
      '</div>';
    }).join('');
  }

  function pintarPersonasAdentro() {
    var cont = document.getElementById('pcp-adentro-lista');
    var cnt = document.getElementById('pcp-adentro-cnt');
    if (!cont) return;
    var adentro = (PCP.abiertos || []).filter(function (x) {
      return x._cat === 'visita' || x._cat === 'contratista' || x._cat === 'cisterna' || x._cat === 'personal';
    });
    if (cnt) cnt.textContent = adentro.length + ' en sede';
    if (!adentro.length) {
      cont.innerHTML = '<div style="padding:10px 0;color:var(--text3)">No hay visitas, proveedores ni cisternas con permanencia abierta en este momento.</div>';
      return;
    }
    var hoyStr = (typeof fechaVE === 'function') ? fechaVE() : new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
    var viejos = adentro.filter(function (x) { return x.fecha && String(x.fecha).slice(0, 10) < hoyStr; }).length;
    var avisoViejos = viejos > 0
      ? '<div style="background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.4);border-radius:8px;padding:7px 10px;margin-bottom:8px;font-size:11.5px;color:#fbbf24;font-weight:700">⚠️ Hay ' + viejos + ' ingreso(s) de días anteriores todavía abiertos sin marcar salida.</div>'
      : '';
    cont.innerHTML = avisoViejos + adentro.map(function (x) {
      var mins = minutosDesdeApertura(x);
      var fIso = String(x.fecha || '').slice(0, 10);
      var esAnterior = !!(fIso && fIso < hoyStr);
      var fCorta = fIso.length === 10 ? (fIso.slice(8, 10) + '/' + fIso.slice(5, 7)) : '';
      var badgeFecha = esAnterior
        ? ('<span style="background:rgba(245,158,11,.18);color:#fbbf24;border:1px solid rgba(245,158,11,.4);border-radius:5px;padding:1px 6px;font-weight:800;margin-right:4px">' + esc(fCorta) + '</span>')
        : (fCorta ? (esc(fCorta) + ' · ') : '');
      var alertaTiempo = mins >= 180 ? 'color:#f59e0b;font-weight:800' : 'color:var(--text2)';
      return '<div style="padding:8px 0;border-bottom:1px dashed var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
        '<div style="flex:1;min-width:170px">' +
          '<div style="font-size:12.5px;font-weight:700;color:var(--text1)">' + x._catInfo.ico + ' ' + esc(x.nombre) +
            (x.empresa_ext ? (' <span style="color:var(--teal);font-size:11px">· ' + esc(x.empresa_ext) + '</span>') : '') + '</div>' +
          '<div style="font-size:11px;color:var(--text3)">Entró ' + badgeFecha + esc(x.hora || '') +
            (x.placa_ext ? (' · Placa ' + esc(x.placa_ext)) : '') +
            (x.ref_doc ? (' · Guía/Ref ' + esc(x.ref_doc)) : '') +
            ' · <span style="' + alertaTiempo + '">⏱ ' + fmtDuracion(mins) + '</span></div>' +
        '</div>' +
        '<button class="btn btn-s btn-xs" onclick="window.PCP_cerrarCiclo(\'' + esc(x.id) + '\',\'salida\')" style="border-color:#f59e0b;color:#f59e0b;font-weight:700;padding:6px 10px">🚪 Dar salida</button>' +
      '</div>';
    }).join('');
  }

  function pintarResumenFlotaHoy(clHoy) {
    var box = document.getElementById('pcp-flota-hoy-box');
    var resLbl = document.getElementById('pcp-flota-hoy-res');
    if (!box) return;
    var cams = listaUnidades();
    if (!cams.length) {
      box.innerHTML = '<div style="padding:10px 0;color:var(--text3)">Sin unidades configuradas.</div>';
      return;
    }
    var clMap = {};
    (clHoy || []).forEach(function (c) { if (c.cam) clMap[String(c.cam).trim().toUpperCase()] = c; });
    var ultMov = {};
    // PCP.hoyFilas viene descendente por created_at -> la primera aparición de cada unidad es su último estado
    (PCP.hoyFilas || []).forEach(function (r) {
      if (r._cat === 'flota' && r._unidad) {
        var k = String(r._unidad).trim().toUpperCase();
        if (!ultMov[k]) ultMov[k] = r;
      }
    });
    var enRuta = 0, enPatio = 0, enTaller = 0, alertas = 0;
    var chips = cams.map(function (cam) {
      var k = String(cam).trim().toUpperCase();
      var mov = ultMov[k];
      var estErp = (typeof _estadoCamReal === 'function') ? _estadoCamReal(cam) : 'operativo';
      var tieneCl = !!clMap[k];
      var col = '#64748b', txt = 'En patio';
      if (estErp === 'taller' || (mov && mov._dir === 'taller')) {
        enTaller++; col = '#f59e0b'; txt = 'Taller';
      } else if (mov && mov._dir === 'salida') {
        enRuta++; col = '#3b82f6'; txt = 'En calle ' + (mov.hora || '');
        if (!tieneCl) { alertas++; col = '#ef4444'; txt += ' ⚠️ s/CL'; }
      } else {
        enPatio++; col = '#10b981'; txt = mov ? ('En galpón ' + (mov.hora || '')) : 'En patio';
      }
      return '<button type="button" onclick="window.PCP_abrirFlota(\'' + esc(cam) + '\')" style="cursor:pointer;text-align:left;padding:6px 8px;border-radius:8px;background:var(--bg3);border:1px solid ' + col + '55;display:flex;justify-content:space-between;align-items:center;gap:6px">' +
        '<span style="font-family:var(--m);font-size:11.5px;font-weight:800;color:var(--text1)">' + esc(cam) + '</span>' +
        '<span style="font-size:10px;color:' + col + ';font-weight:700;white-space:nowrap">' + esc(txt) + '</span>' +
      '</button>';
    });
    if (resLbl) resLbl.innerHTML = '🔵 ' + enRuta + ' en calle · 🟢 ' + enPatio + ' patio · 🔧 ' + enTaller + ' taller' + (alertas ? (' · <b style="color:#ef4444">⚠️ ' + alertas + ' s/checklist</b>') : '');
    box.innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:6px;max-height:220px;overflow-y:auto">' + chips.join('') + '</div>';
  }

  function pintarUltimosHoy() {
    var box = document.getElementById('pcp-ultimos-hoy');
    if (!box) return;
    var filas = (PCP.hoyFilas || []).slice(0, 8);
    if (!filas.length) {
      box.innerHTML = '<div style="padding:10px 0;color:var(--text3)">Aún no hay movimientos registrados hoy (' + fmtFechaCorta(hoyISO()) + ').</div>';
      return;
    }
    var rest = Math.max(0, (PCP.hoyFilas || []).length - filas.length);
    box.innerHTML = renderTablaCompactaHTML(filas) +
      (rest > 0 ? '<div style="margin-top:8px;text-align:center"><button class="btn btn-s btn-xs" onclick="window.PCP_irTab(\'bitacora\',true)">Ver los ' + rest + ' registros restantes de hoy en Bitácora →</button></div>' : '');
  }

  // ── GUARDADO CENTRALIZADO, CIERRE DE CICLOS Y MODALES EN 1 TOQUE ────────────
  async function guardarFilaPorteria(reg, msgOk) {
    if (typeof portGuardarRegistro === 'function') {
      return await portGuardarRegistro(reg, msgOk);
    }
    if (typeof dbIn === 'function') {
      var r = await dbIn('porteria', reg);
      return (r && r.length) ? 'guardado' : 'encolado';
    }
    return 'rechazado';
  }

  window.PCP_registrarRondaRapida = async function (detalle) {
    var hoy = hoyISO();
    var hora = horaActualTxt();
    var reg = {
      tipo: 'novedad',
      categoria: 'ronda',
      entidad_tipo: 'planta',
      fecha: hoy,
      hora: hora,
      nombre: 'Ronda P.C.P.',
      subtipo: 'Ronda sin novedad',
      detalle: detalle || 'Recorrido perimetral y control de instalaciones sin novedad.',
      vigilante: usuarioActual(),
      estado_gestion: 'resuelta'
    };
    var res = await guardarFilaPorteria(reg, 'Ronda P.C.P. registrada (' + hora + ')');
    if (res !== 'rechazado') cargarPanelVivo();
  };

  window.PCP_cerrarCiclo = async function (id, modo) {
    var item = (PCP.abiertos || []).find(function (x) { return String(x.id) === String(id); }) ||
               (PCP.filas || []).find(function (x) { return String(x.id) === String(id); });
    if (!item) return;
    var mins = minutosDesdeApertura(item);
    var horaFin = horaActualTxt();
    var quien = usuarioActual();
    var hoy = hoyISO();

    if (typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase) {
      try {
        var upd = {
          ciclo_abierto: false,
          cerrado_at: new Date().toISOString(),
          hora_fin: horaFin,
          cerrado_por: quien,
          duracion_min: mins
        };
        if (modo === 'contingencia') {
          upd.estado_gestion = 'resuelta';
          upd.resuelto_at = new Date().toISOString();
          upd.resuelto_por = quien;
        }
        var ru = await supabase.from('porteria').update(upd).eq('id', id).select();
        if (ru && ru.error) {
          alert('No se pudo cerrar el ciclo: ' + ru.error.message);
          return;
        }
      } catch (e) {
        alert('Sin conexión para cerrar el ciclo en este instante.');
        return;
      }
    }

    // Dejar constancia cronológica del evento de salida / restablecimiento
    var regCierre = {
      tipo: item.tipo === 'entrada_salida' ? 'entrada_salida' : 'novedad',
      categoria: item._cat,
      entidad_tipo: item.entidad_tipo || (modo === 'salida' ? 'tercero' : 'planta'),
      fecha: hoy,
      hora: horaFin,
      nombre: item.nombre,
      empresa_ext: item.empresa_ext || null,
      placa_ext: item.placa_ext || null,
      ref_doc: item.ref_doc || null,
      subtipo: modo === 'salida' ? 'Salió' : 'Restablecido',
      detalle: (modo === 'salida' ? 'Salida registrada. Permanencia en planta: ' : 'Contingencia normalizada. Duración total: ') + fmtDuracion(mins),
      vigilante: quien,
      duracion_min: mins,
      padre_id: item.id,
      ciclo_abierto: false,
      estado_gestion: 'resuelta'
    };
    await dbIn('porteria', regCierre);
    if (typeof mostrarToast === 'function') mostrarToast((modo === 'salida' ? 'Salida registrada: ' : 'Restablecido: ') + item.nombre + ' (' + fmtDuracion(mins) + ')');
    cargarPanelVivo();
    if (PCP.tab === 'bitacora') consultarBitacora();
  };

  window.PCP_resolverEvento = async function (id) {
    var ev = (PCP.hoyFilas || []).concat(PCP.bitFilas || []).concat(PCP.abiertos || []).find(function (x) { return String(x.id) === String(id); });
    var ctxTxt = ev
      ? ((ev.nombre || '') + (ev.subtipo ? (' · ' + ev.subtipo) : '') + ' (' + (ev.fecha || '') + ' ' + (ev.hora || '') + ')' +
          (ev.detalle ? ('\nDetalle: ' + ev.detalle) : '\nDetalle: (sin descripción registrada por portería)') +
          (ev.alerta_erp ? ('\nAlerta ERP: ' + ev.alerta_erp) : '') + '\n\n')
      : '';
    var nota = prompt(ctxTxt + 'Describe brevemente la atención o solución aplicada:');
    if (nota === null) return;
    nota = String(nota).trim();
    if (!nota) { alert('Escribe la nota de resolución para dejar constancia.'); return; }
    if (!(typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase)) {
      alert('Sin conexión activa.'); return;
    }
    var upd = {
      estado_gestion: 'resuelta',
      resuelto_at: new Date().toISOString(),
      resuelto_por: usuarioActual(),
      resuelto_nota: nota,
      ciclo_abierto: false
    };
    var r = await supabase.from('porteria').update(upd).eq('id', id).select();
    if (r && r.error) { alert('Error al cerrar: ' + r.error.message); return; }
    if (typeof mostrarToast === 'function') mostrarToast('Reporte marcado como atendido');
    try { renderBandejaPorteriaEnMecanico(); } catch (e) {}
    if (PCP.tab === 'vivo') cargarPanelVivo();
    else if (PCP.tab === 'bitacora') consultarBitacora();
    else if (PCP.tab === 'analisis') cargarYRenderAnalisis();
  };

  window.PCP_pedirRepuestoDesdeReporte = function (cam, detalle) {
    if (typeof reqNuevo === 'function') {
      reqNuevo({ label: 'Reporte en ruta/portón', cam: cam, detalle: detalle });
      return;
    }
    if (typeof sp === 'function') sp('requisitorio');
  };

  // ── EVALUACIÓN DE CICLO DE CHECKLIST (APERTURA vs CIERRE DE TURNO) ──────────
  function _pcpEvalChecklist(cl) {
    if (!cl) {
      return {
        ok: false,
        tipo: 'sin_checklist',
        tag: ' [Sin checklist]',
        texto: 'NO tiene apertura de checklist vigente.'
      };
    }
    var cerrado = !!(String(cl.hora_entrada || '').trim() || (cl.km_entrada != null && String(cl.km_entrada).trim() !== ''));
    if (cerrado) {
      return {
        ok: false,
        tipo: 'turno_cerrado',
        tag: ' [Turno cerrado]',
        texto: 'El turno anterior ya CERRÓ su checklist' + (cl.hora_entrada ? (' (' + cl.hora_entrada + ')') : '') + ' — falta nueva APERTURA de checklist.'
      };
    }
    if (cl.created_at) {
      var edadMs = Date.now() - new Date(cl.created_at).getTime();
      if (isFinite(edadMs) && edadMs > 24 * 3600 * 1000) {
        return {
          ok: false,
          tipo: 'vencido',
          tag: ' [Checklist vencido]',
          texto: 'Tiene un checklist abierto de hace más de 24 h sin cerrar — requiere nueva APERTURA.'
        };
      }
    }
    return {
      ok: true,
      tipo: 'abierto',
      tag: ' [Checklist abierto]',
      texto: 'Checklist ABIERTO (' + (cl.conductor || 'chofer') + (cl.hora_salida ? (' · ' + cl.hora_salida) : '') + ')'
    };
  }

  // ── MODAL 1: MOVIMIENTO UNIFICADO DE FLOTA (CON SEMÁFORO ERP Y COLA OFFLINE) ─
  window.PCP_abrirFlota = async function (camPre) {
    if (typeof _unidadesAsegurar === 'function' && !listaUnidades().length) {
      try { await _unidadesAsegurar(); } catch (e) {}
    }
    var cams = listaUnidades();
    var hoy = hoyISO();
    var ayer = sumarDiasISO(hoy, -1);
    var clMap = {};
    if (typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase) {
      try {
        var rc = await supabase
          .from('checklist')
          .select('cam,conductor,fecha,hora_salida,hora_entrada,km_entrada,created_at')
          .gte('fecha', ayer)
          .order('created_at', { ascending: false })
          .limit(200);
        ((rc && rc.data) || []).forEach(function (c) {
          if (!c.cam) return;
          var k = String(c.cam).trim().toUpperCase();
          if (!clMap[k]) clMap[k] = c; // el más reciente manda
        });
      } catch (e) {}
    }
    PCP.modalAccionFlota = 'salio';
    var selCam = camPre || (cams[0] || '');
    var opts = cams.map(function (c) {
      var k = String(c).trim().toUpperCase();
      var est = (typeof _estadoCamReal === 'function') ? _estadoCamReal(c) : 'operativo';
      var evCl = _pcpEvalChecklist(clMap[k]);
      var lbl = (typeof camLabel === 'function') ? camLabel(c) : c;
      var tag = est === 'taller' ? ' [EN TALLER]' : evCl.tag;
      return '<option value="' + esc(c) + '"' + (c === selCam ? ' selected' : '') + '>' + esc(lbl + tag) + '</option>';
    }).join('');

    var html =
      '<div class="fg"><label>Unidad de la flota</label>' +
        '<select class="fc" id="pcp-flota-cam" onchange="window.PCP_actualizarSemaforoFlota()" style="font-size:15px;padding:10px;font-weight:700">' + opts + '</select>' +
        '<div id="pcp-flota-sem" style="margin-top:6px;font-size:11.5px"></div>' +
      '</div>' +
      '<div class="fg"><label>Movimiento en portón</label>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:4px">' +
          '<button type="button" id="pcp-bf-salio" class="btn btn-g" onclick="window.PCP_selAccionFlota(\'salio\')" style="padding:11px 6px;font-weight:800">📤 Salió</button>' +
          '<button type="button" id="pcp-bf-entro" class="btn btn-s" onclick="window.PCP_selAccionFlota(\'entro\')" style="padding:11px 6px;font-weight:700">📥 Entró</button>' +
          '<button type="button" id="pcp-bf-taller" class="btn btn-s" onclick="window.PCP_selAccionFlota(\'taller\')" style="padding:11px 6px;font-weight:700">🔧 A Taller</button>' +
        '</div>' +
      '</div>' +
      '<div id="pcp-flota-sincl-box" class="fg" style="display:none;background:rgba(239,68,68,.10);padding:11px;border-radius:10px;border:1.5px solid #ef4444">' +
        '<div id="pcp-flota-sincl-aviso" style="color:#ef4444;font-weight:800;font-size:12.5px;margin-bottom:8px"></div>' +
        '<label style="font-size:11.5px;font-weight:700;color:#fca5a5;margin-bottom:4px;display:block">Motivo obligatorio si igual autorizas la salida sin checklist (avisará a Gerencia con tu nombre):</label>' +
        '<input class="fc" id="pcp-flota-sincl-motivo" placeholder="Ej: Autorizado por Operaciones, emergencia en ruta..." style="border-color:#ef4444">' +
        '<div id="pcp-flota-sincl-err" style="display:none;color:#ef4444;font-size:11.5px;font-weight:700;margin-top:5px"></div>' +
      '</div>' +
      '<div class="fg"><label>Observación / Destino / Carga (opcional)</label>' +
        '<input class="fc" id="pcp-flota-det" placeholder="Ej: Salida a ruta, retorno vacío, traslado...">' +
      '</div>' +
      '<div class="fg" style="background:var(--bg3);padding:10px;border-radius:10px;border:1px solid var(--border)">' +
        '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin:0;font-size:12.5px;font-weight:700;color:var(--text1)">' +
          '<input type="checkbox" id="pcp-flota-falla-chk" onchange="document.getElementById(\'pcp-flota-falla-box\').style.display=this.checked?\'block\':\'none\'"> ⚠️ Reportar falla mecánica o golpe en esta unidad (avisa a Taller)' +
        '</label>' +
        '<div id="pcp-flota-falla-box" style="display:none;margin-top:8px">' +
          '<textarea class="fc" id="pcp-flota-falla-txt" rows="2" placeholder="Describe la falla o daño observado en portón..." style="width:100%;box-sizing:border-box"></textarea>' +
        '</div>' +
      '</div>' +
      '<div class="fg"><label>📷 Evidencia fotográfica (opcional)</label>' +
        '<input class="fc" type="file" id="pcp-flota-foto" accept="image/*" capture="environment">' +
      '</div>' +
      '<button class="btn btn-g" style="width:100%;padding:13px;font-size:14px;font-weight:800" onclick="window.PCP_guardarFlota()">✅ Registrar Movimiento de Flota</button>';

    PCP._clMapModal = clMap;
    openModal('🚛 Movimiento de Flota en Portón', html);
    window.PCP_actualizarSemaforoFlota();
  };

  window.PCP_selAccionFlota = function (acc) {
    PCP.modalAccionFlota = acc;
    ['salio', 'entro', 'taller'].forEach(function (k) {
      var b = document.getElementById('pcp-bf-' + k);
      if (b) b.className = (k === acc) ? 'btn btn-g' : 'btn btn-s';
    });
    if (acc === 'taller') {
      var chk = document.getElementById('pcp-flota-falla-chk');
      var box = document.getElementById('pcp-flota-falla-box');
      if (chk && !chk.checked) { chk.checked = true; if (box) box.style.display = 'block'; }
    }
    window.PCP_actualizarSemaforoFlota();
  };

  window.PCP_actualizarSemaforoFlota = function () {
    var sel = document.getElementById('pcp-flota-cam');
    var sem = document.getElementById('pcp-flota-sem');
    var boxSinCl = document.getElementById('pcp-flota-sincl-box');
    var avisoSinCl = document.getElementById('pcp-flota-sincl-aviso');
    var errSinCl = document.getElementById('pcp-flota-sincl-err');
    if (!sel || !sem) return;
    var cam = sel.value;
    var k = String(cam || '').trim().toUpperCase();
    var est = (typeof _estadoCamReal === 'function') ? _estadoCamReal(cam) : 'operativo';
    var evCl = _pcpEvalChecklist((PCP._clMapModal || {})[k]);
    var avisos = [];
    if (est !== 'operativo') {
      avisos.push('<span style="color:#ef4444;font-weight:800">🔧 Figura ' + esc(est.toUpperCase()) + ' en sistema</span>');
    } else {
      avisos.push('<span style="color:#10b981;font-weight:700">🟢 Operativa en ERP</span>');
    }
    if (evCl.ok) {
      avisos.push('<span style="color:#10b981;font-weight:700">✅ ' + esc(evCl.texto) + '</span>');
    } else if (PCP.modalAccionFlota !== 'salio') {
      avisos.push('<span style="color:#94a3b8">' + esc(evCl.texto) + '</span>');
    }
    sem.innerHTML = avisos.join(' &nbsp;·&nbsp; ');

    if (boxSinCl) {
      if (PCP.modalAccionFlota === 'salio' && !evCl.ok) {
        boxSinCl.style.display = 'block';
        if (avisoSinCl) avisoSinCl.textContent = '🚫 ALTO — ' + evCl.texto + ' NO DEJAR SALIR hasta que el chofer abra su checklist.';
        if (errSinCl) errSinCl.style.display = 'none';
      } else {
        boxSinCl.style.display = 'none';
      }
    }
  };

  window.PCP_guardarFlota = async function () {
    if (PCP._guardandoFlota) return;
    var cam = (document.getElementById('pcp-flota-cam') || {}).value || '';
    if (!cam) { alert('Selecciona una unidad.'); return; }
    var acc = PCP.modalAccionFlota || 'salio';
    var det = ((document.getElementById('pcp-flota-det') || {}).value || '').trim();
    var conFalla = !!((document.getElementById('pcp-flota-falla-chk') || {}).checked);
    var fallaTxt = ((document.getElementById('pcp-flota-falla-txt') || {}).value || '').trim();
    var textoFalla = fallaTxt || det;
    if (acc === 'taller' && !textoFalla) {
      alert('Indica el motivo por el que la unidad pasa a Taller.'); return;
    }
    if (conFalla && !textoFalla) {
      alert('Marcaste que la unidad presenta una falla o novedad. Describe brevemente qué observaste (o desmarca la casilla si sale normal).'); return;
    }

    PCP._guardandoFlota = true;
    var btnSave = document.querySelector('#modal button[onclick*="PCP_guardarFlota"]');
    if (btnSave) btnSave.disabled = true;
    try {

    var hoy = hoyISO();
    var ayer = sumarDiasISO(hoy, -1);
    var hora = horaActualTxt();
    var subMap = { salio: 'Salió del galpón', entro: 'Entró al galpón', taller: 'Enviado a taller' };
    var sub = subMap[acc] || 'Salió del galpón';

    // Candado anti-doble-toque idéntico al estándar de garita
    if (typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase && typeof portUltimoEstadoPorUnidad === 'function') {
      try {
        var estados = await portUltimoEstadoPorUnidad(hoy);
        if (typeof portConfirmarRepetido === 'function' && !portConfirmarRepetido(estados[cam.trim().toUpperCase()], cam, sub)) return;
      } catch (e) {}
    }

    var estErp = (typeof _estadoCamReal === 'function') ? _estadoCamReal(cam) : 'operativo';
    var clUltimo = (PCP._clMapModal || {})[cam.trim().toUpperCase()] || null;
    // Re-consultar en vivo el último checklist de la unidad (por si el chofer lo acaba de abrir o cerrar en portón)
    if (acc === 'salio' && typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase) {
      try {
        var rcLive = await supabase
          .from('checklist')
          .select('cam,conductor,fecha,hora_salida,hora_entrada,km_entrada,created_at')
          .eq('cam', cam)
          .gte('fecha', ayer)
          .order('created_at', { ascending: false })
          .limit(1);
        if (rcLive && !rcLive.error) {
          clUltimo = (rcLive.data && rcLive.data.length) ? rcLive.data[0] : null;
          if (PCP._clMapModal) PCP._clMapModal[cam.trim().toUpperCase()] = clUltimo;
          window.PCP_actualizarSemaforoFlota();
        }
      } catch (e) {}
    }
    var evCl = _pcpEvalChecklist(clUltimo);

    var alertasErp = [];
    if (acc === 'salio' && estErp !== 'operativo') {
      if (!confirm('⚠️ ATENCIÓN: La unidad ' + cam + ' figura como ' + estErp.toUpperCase() + ' en el sistema.\n\n¿Confirmas que está saliendo por portón? Quedará alerta para Operaciones y Gerencia.')) return;
      alertasErp.push('salida_en_taller');
    }

    var motivoSinCl = '';
    if (acc === 'salio' && !evCl.ok) {
      var inpMot = document.getElementById('pcp-flota-sincl-motivo');
      var errMot = document.getElementById('pcp-flota-sincl-err');
      motivoSinCl = ((inpMot && inpMot.value) || '').trim();
      if (motivoSinCl.length < 5) {
        if (errMot) {
          errMot.textContent = '⛔ NO DEJAR SALIR sin checklist. Pídele al chofer que lo abra primero, o escribe el motivo obligatorio (mín. 5 letras) si igual autorizas la salida.';
          errMot.style.display = 'block';
        }
        if (inpMot) inpMot.focus();
        if (typeof mostrarToast === 'function') mostrarToast('Unidad sin apertura de checklist — detén la salida o indica el motivo.', 'warn');
        return;
      }
      alertasErp.push('salida_sin_checklist');
      if (evCl.tipo === 'turno_cerrado') alertasErp.push('turno_cerrado');
    }

    var fotoUrl = (typeof _portSubirFoto === 'function') ? await _portSubirFoto('pcp-flota-foto') : null;
    var reg = {
      tipo: 'galpon',
      categoria: 'flota',
      entidad_tipo: 'unidad',
      fecha: hoy,
      hora: hora,
      nombre: cam,
      subtipo: sub,
      detalle: [det, (motivoSinCl ? ('Sin checklist: ' + motivoSinCl) : ''), (conFalla && fallaTxt ? ('Falla: ' + fallaTxt) : '')].filter(Boolean).join(' · '),
      vigilante: usuarioActual(),
      foto_url: fotoUrl || null,
      alerta_erp: alertasErp.length ? alertasErp.join(',') : null,
      estado_gestion: (acc === 'taller' || (conFalla && !!(fallaTxt || det))) ? 'abierta' : null
    };

    var res = await guardarFilaPorteria(reg, cam + ' — ' + sub);
    if (res === 'rechazado') return;
    // Nota: el aviso por WhatsApp de salida_sin_checklist sale desde el trigger SQL
    // trg_porteria_salida_sin_checklist en Postgres directo al responsable de la empresa
    // (a prueba de offline y sin enviar copia a socios).

    if (acc === 'taller' || (conFalla && textoFalla)) {
      await sincronizarUnidadConTaller(cam, textoFalla, fotoUrl);
      if (conFalla && textoFalla && typeof sendWA === 'function' && typeof brandTag === 'function') {
        try {
          sendWA(brandTag() + ' - REPORTE FLOTA EN PORTERIA\n\nUnidad: ' + cam + '\nAcción: ' + sub + '\nDetalle: ' + textoFalla + '\nRegistró: ' + usuarioActual(), 'mecanica');
        } catch (e) {}
      }
    }

    var pf = document.getElementById('pcp-flota-foto'); if (pf) pf.value = '';
    closeModal();
    cargarPanelVivo();
    } finally {
      PCP._guardandoFlota = false;
      if (btnSave) btnSave.disabled = false;
    }
  };

  // ── MODAL 2: ACCESO DE PERSONAS, VISITAS, CONTRATISTAS Y CISTERNAS ──────────
  window.PCP_abrirAcceso = function () {
    PCP.modalTipoAcceso = 'visita';
    PCP.modalSentidoAcceso = 'llego';
    poblarDatalistsGarita();
    var html =
      '<div class="fg"><label>Tipo de ingreso / salida</label>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px">' +
          '<button type="button" id="pcp-ta-visita" class="btn btn-g btn-sm" onclick="window.PCP_selTipoAcceso(\'visita\')">👤 Visita / Cliente</button>' +
          '<button type="button" id="pcp-ta-contratista" class="btn btn-s btn-sm" onclick="window.PCP_selTipoAcceso(\'contratista\')">🏢 Proveedor / Técnico</button>' +
          '<button type="button" id="pcp-ta-cisterna" class="btn btn-s btn-sm" onclick="window.PCP_selTipoAcceso(\'cisterna\')">⛽ Cisterna / Suministro</button>' +
          '<button type="button" id="pcp-ta-personal" class="btn btn-s btn-sm" onclick="window.PCP_selTipoAcceso(\'personal\')">👷 Personal interno</button>' +
        '</div>' +
      '</div>' +
      '<div class="fg"><label>Acción</label>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
          '<button type="button" id="pcp-sa-llego" class="btn btn-g" onclick="window.PCP_selSentidoAcceso(\'llego\')" style="padding:10px;font-weight:800">🟢 Ingresó a planta</button>' +
          '<button type="button" id="pcp-sa-salio" class="btn btn-s" onclick="window.PCP_selSentidoAcceso(\'salio\')" style="padding:10px;font-weight:700">🟠 Salió de planta</button>' +
        '</div>' +
      '</div>' +
      '<div class="fg"><label id="pcp-acc-nom-lbl">Nombre de la persona o conductor</label>' +
        '<input class="fc" id="pcp-acc-nombre" list="pcp-dl-personas" placeholder="Nombre y apellido...">' +
      '</div>' +
      '<div id="pcp-acc-ext-box">' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
          '<div class="fg"><label>Empresa / Proveedor</label><input class="fc" id="pcp-acc-emp" list="pcp-dl-proveedores" placeholder="Ej: Empresa externa..."></div>' +
          '<div class="fg"><label>Placa vehículo (opc.)</label><input class="fc" id="pcp-acc-placa" placeholder="Ej: A12BC3D" style="text-transform:uppercase;font-family:var(--m)"></div>' +
        '</div>' +
        '<div class="fg"><label id="pcp-acc-ref-lbl">N° Guía / Factura / Cantidad declarada (opc.)</label>' +
          '<input class="fc" id="pcp-acc-ref" placeholder="Ej: Guía 00451 o 6.000 L combustible">' +
        '</div>' +
      '</div>' +
      '<div class="fg"><label>Motivo / Área que visita / Observación</label>' +
        '<input class="fc" id="pcp-acc-det" placeholder="Ej: Reunión administración, entrega de repuestos, recarga...">' +
      '</div>' +
      '<div class="fg"><label>📷 Foto de soporte / guía / vehículo (opcional)</label>' +
        '<input class="fc" type="file" id="pcp-acc-foto" accept="image/*" capture="environment">' +
      '</div>' +
      '<button class="btn btn-g" style="width:100%;padding:13px;font-size:14px;font-weight:800" onclick="window.PCP_guardarAcceso()">✅ Registrar Control de Acceso</button>';
    openModal('🚶 Control de Acceso y Suministros', html);
  };

  window.PCP_selTipoAcceso = function (t) {
    PCP.modalTipoAcceso = t;
    ['visita', 'contratista', 'cisterna', 'personal'].forEach(function (k) {
      var b = document.getElementById('pcp-ta-' + k);
      if (b) b.className = (k === t) ? 'btn btn-g btn-sm' : 'btn btn-s btn-sm';
    });
    var extBox = document.getElementById('pcp-acc-ext-box');
    var refLbl = document.getElementById('pcp-acc-ref-lbl');
    if (extBox) extBox.style.display = (t === 'personal') ? 'none' : 'block';
    if (refLbl) refLbl.textContent = (t === 'cisterna') ? 'Litros / Cantidad declarada y N° Guía (para cruce con Compras)' : 'N° Guía / Orden / Documento (opcional)';
  };

  window.PCP_selSentidoAcceso = function (s) {
    PCP.modalSentidoAcceso = s;
    ['llego', 'salio'].forEach(function (k) {
      var b = document.getElementById('pcp-sa-' + k);
      if (b) b.className = (k === s) ? 'btn btn-g' : 'btn btn-s';
    });
  };

  window.PCP_guardarAcceso = async function () {
    var nombre = ((document.getElementById('pcp-acc-nombre') || {}).value || '').trim();
    var emp = ((document.getElementById('pcp-acc-emp') || {}).value || '').trim();
    var placa = ((document.getElementById('pcp-acc-placa') || {}).value || '').trim().toUpperCase();
    var ref = ((document.getElementById('pcp-acc-ref') || {}).value || '').trim();
    var det = ((document.getElementById('pcp-acc-det') || {}).value || '').trim();
    var cat = PCP.modalTipoAcceso || 'visita';
    var sen = PCP.modalSentidoAcceso || 'llego';

    if (!nombre && !emp) { alert('Indica el nombre de la persona o la empresa.'); return; }
    var titular = nombre || emp;
    var fotoUrl = (typeof _portSubirFoto === 'function') ? await _portSubirFoto('pcp-acc-foto') : null;
    var abreCiclo = (sen === 'llego' && cat !== 'personal');

    var partesDet = [];
    if (emp && emp !== titular) partesDet.push('Empresa: ' + emp);
    if (placa) partesDet.push('Placa: ' + placa);
    if (ref) partesDet.push('Ref/Guía: ' + ref);
    if (det) partesDet.push(det);

    var reg = {
      tipo: cat === 'cisterna' ? 'galpon' : 'entrada_salida',
      categoria: cat,
      entidad_tipo: cat === 'personal' ? 'empleado' : 'tercero',
      fecha: hoyISO(),
      hora: horaActualTxt(),
      nombre: titular,
      empresa_ext: (cat !== 'personal' && emp) ? emp : null,
      placa_ext: (cat !== 'personal' && placa) ? placa : null,
      ref_doc: (cat !== 'personal' && ref) ? ref : null,
      subtipo: sen === 'llego' ? 'Llegó' : 'Salió',
      detalle: partesDet.join(' · '),
      vigilante: usuarioActual(),
      foto_url: fotoUrl || null,
      ciclo_abierto: abreCiclo
    };

    var res = await guardarFilaPorteria(reg, titular + ' — ' + reg.subtipo);
    if (res === 'rechazado') return;
    var pf = document.getElementById('pcp-acc-foto'); if (pf) pf.value = '';
    closeModal();
    cargarPanelVivo();
  };

  // ── MODAL 3: ENERGÍA, PLANTAS ELÉCTRICAS, CERCADO Y ALARMAS CI ──────────────
  var EVENTOS_PLANTA = {
    corte_inicio:    { cat: 'energia',   nom: 'Corte eléctrico comercial',        sub: 'alerta',  ciclo: true,  lblZona: 'Sector / Red afectada' },
    planta_on:       { cat: 'energia',   nom: 'Planta eléctrica encendida',       sub: 'alerta',  ciclo: true,  lblZona: '¿Qué planta / generador encendió?' },
    cercado_falla:   { cat: 'perimetro', nom: 'Cercado eléctrico: disparo/falla', sub: 'urgente', ciclo: true,  lblZona: 'Tramo / Zona perimetral' },
    cercado_off_aut: { cat: 'perimetro', nom: 'Cercado apagado autorizado',       sub: 'info',    ciclo: true,  lblZona: 'Autorizado por / Motivo' },
    alarma_prueba:   { cat: 'alarma_ci', nom: 'Prueba programada Alarma / Bomba CI', sub: 'info', ciclo: false, lblZona: 'Sistema / Zona (ej: Panel, Bomba CI, Z1..Z4)' },
    alarma_activa:   { cat: 'alarma_ci', nom: 'Activación de Alarma / Bomba CI',  sub: 'urgente', ciclo: true,  lblZona: 'Zona activada (ej: Zona 1, Bomba CI)' }
  };

  window.PCP_abrirPlanta = function () {
    PCP.modalEventoPlanta = 'corte_inicio';
    var btns = Object.keys(EVENTOS_PLANTA).map(function (k, idx) {
      var e = EVENTOS_PLANTA[k];
      var ico = CATS[e.cat].ico;
      return '<button type="button" id="pcp-ep-' + k + '" class="' + (idx === 0 ? 'btn btn-g btn-sm' : 'btn btn-s btn-sm') + '" onclick="window.PCP_selEventoPlanta(\'' + k + '\')" style="text-align:left;padding:9px 10px">' + ico + ' ' + esc(e.nom) + '</button>';
    }).join('');

    var html =
      '<div class="fg"><label>Selecciona el evento de infraestructura o seguridad</label>' +
        '<div style="display:grid;grid-template-columns:1fr;gap:6px;margin-top:4px">' + btns + '</div>' +
      '</div>' +
      '<div class="fg"><label id="pcp-ep-zona-lbl">Sector / Planta / Zona</label>' +
        '<input class="fc" id="pcp-ep-zona" placeholder="Ej: Planta Principal, Generador 1, Zona Norte, Z1...">' +
      '</div>' +
      '<div class="fg"><label>Detalle adicional (opcional)</label>' +
        '<textarea class="fc" id="pcp-ep-det" rows="2" placeholder="Observaciones, causa (ej: lluvia, caída de fase, prueba semanal)..." style="width:100%;box-sizing:border-box"></textarea>' +
      '</div>' +
      '<div class="fg"><label>📷 Foto de respaldo / tablero (opcional)</label>' +
        '<input class="fc" type="file" id="pcp-ep-foto" accept="image/*" capture="environment">' +
      '</div>' +
      '<button class="btn btn-g" style="width:100%;padding:13px;font-size:14px;font-weight:800" onclick="window.PCP_guardarPlanta()">✅ Registrar Evento de Planta</button>';
    openModal('⚡🛡️ Energía, Plantas, Cercado y Sistemas CI', html);
  };

  window.PCP_selEventoPlanta = function (k) {
    PCP.modalEventoPlanta = k;
    Object.keys(EVENTOS_PLANTA).forEach(function (id) {
      var b = document.getElementById('pcp-ep-' + id);
      if (b) b.className = (id === k) ? 'btn btn-g btn-sm' : 'btn btn-s btn-sm';
    });
    var ev = EVENTOS_PLANTA[k];
    var lbl = document.getElementById('pcp-ep-zona-lbl');
    if (lbl && ev) lbl.textContent = ev.lblZona;
  };

  window.PCP_guardarPlanta = async function () {
    var ev = EVENTOS_PLANTA[PCP.modalEventoPlanta] || EVENTOS_PLANTA.corte_inicio;
    var zona = ((document.getElementById('pcp-ep-zona') || {}).value || '').trim();
    var det = ((document.getElementById('pcp-ep-det') || {}).value || '').trim();
    var fotoUrl = (typeof _portSubirFoto === 'function') ? await _portSubirFoto('pcp-ep-foto') : null;
    var hora = horaActualTxt();
    var titulo = ev.nom + (zona ? (' · ' + zona) : '');

    var reg = {
      tipo: 'novedad',
      categoria: ev.cat,
      entidad_tipo: 'planta',
      fecha: hoyISO(),
      hora: hora,
      nombre: titulo,
      ref_doc: zona || null,
      subtipo: ev.sub,
      detalle: det || titulo,
      vigilante: usuarioActual(),
      foto_url: fotoUrl || null,
      ciclo_abierto: !!ev.ciclo,
      estado_gestion: ev.ciclo ? 'abierta' : 'resuelta'
    };

    var res = await guardarFilaPorteria(reg, titulo);
    if (res === 'rechazado') return;
    if (ev.sub === 'urgente' && typeof sendWA === 'function' && typeof brandTag === 'function') {
      try {
        sendWA(brandTag() + ' - ALERTA SEGURIDAD PLANTA\n\nHora: ' + hora + '\nEvento: ' + titulo + (det ? ('\nDetalle: ' + det) : '') + '\nRegistró: ' + usuarioActual(), 'socios');
      } catch (e) {}
    }
    var pf = document.getElementById('pcp-ep-foto'); if (pf) pf.value = '';
    closeModal();
    cargarPanelVivo();
  };

  // ── MODAL 4: NOVEDAD GENERAL, RONDA CON HALLAZGO Y RELEVO DE GUARDIA ────────
  window.PCP_abrirNovedad = function (modoPre) {
    PCP.modalNivelNov = 'info';
    var catInicial = modoPre === 'ronda' ? 'ronda' : 'novedad';
    var html =
      '<div class="fg"><label>Tipo de registro</label>' +
        '<select class="fc" id="pcp-nov-cat">' +
          '<option value="novedad"' + (catInicial === 'novedad' ? ' selected' : '') + '>⚠️ Novedad / Incidente general</option>' +
          '<option value="ronda"' + (catInicial === 'ronda' ? ' selected' : '') + '>🔦 Ronda P.C.P. / Entrega o Relevo de Guardia</option>' +
          '<option value="perimetro">🛡️ Observación de Perímetro / Puertas / Iluminación</option>' +
        '</select>' +
      '</div>' +
      '<div class="fg"><label>Nivel de prioridad</label>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px">' +
          '<button type="button" id="pcp-nv-info" class="btn btn-g btn-sm" onclick="window.PCP_selNivelNov(\'info\')">ℹ Informativo</button>' +
          '<button type="button" id="pcp-nv-alerta" class="btn btn-s btn-sm" onclick="window.PCP_selNivelNov(\'alerta\')">⚠ Alerta</button>' +
          '<button type="button" id="pcp-nv-urgente" class="btn btn-s btn-sm" onclick="window.PCP_selNivelNov(\'urgente\')">🚨 Urgente</button>' +
        '</div>' +
      '</div>' +
      '<div class="fg"><label>Descripción detallada</label>' +
        '<textarea class="fc" id="pcp-nov-txt" rows="4" placeholder="Escribe qué ocurrió, quién recibe/entrega guardia o hallazgo encontrado..." style="width:100%;box-sizing:border-box"></textarea>' +
      '</div>' +
      '<label style="display:flex;align-items:center;gap:8px;font-size:12px;margin-bottom:10px;cursor:pointer">' +
        '<input type="checkbox" id="pcp-nov-seguimiento"> Dejar abierta pendiente de revisión / cierre por Supervisión' +
      '</label>' +
      '<div class="fg"><label>📷 Foto adjunta (opcional)</label>' +
        '<input class="fc" type="file" id="pcp-nov-foto" accept="image/*" capture="environment">' +
      '</div>' +
      '<button class="btn btn-g" style="width:100%;padding:13px;font-size:14px;font-weight:800" onclick="window.PCP_guardarNovedad()">✅ Guardar en Bitácora</button>';
    openModal('⚠️ Registrar Novedad o Relevo P.C.P.', html);
  };

  window.PCP_selNivelNov = function (nv) {
    PCP.modalNivelNov = nv;
    ['info', 'alerta', 'urgente'].forEach(function (k) {
      var b = document.getElementById('pcp-nv-' + k);
      if (b) b.className = (k === nv) ? 'btn btn-g btn-sm' : 'btn btn-s btn-sm';
    });
    if (nv === 'urgente') {
      var chk = document.getElementById('pcp-nov-seguimiento');
      if (chk) chk.checked = true;
    }
  };

  window.PCP_guardarNovedad = async function () {
    var cat = (document.getElementById('pcp-nov-cat') || {}).value || 'novedad';
    var txt = ((document.getElementById('pcp-nov-txt') || {}).value || '').trim();
    var nv = PCP.modalNivelNov || 'info';
    var seg = !!((document.getElementById('pcp-nov-seguimiento') || {}).checked);
    if (!txt || txt.length < 4) { alert('Escribe el detalle de la novedad.'); return; }

    var fotoUrl = (typeof _portSubirFoto === 'function') ? await _portSubirFoto('pcp-nov-foto') : null;
    var hora = horaActualTxt();
    var titulo = cat === 'ronda' ? 'Ronda / Relevo P.C.P.' : ('Novedad ' + nv.toUpperCase());

    var reg = {
      tipo: 'novedad',
      categoria: cat,
      entidad_tipo: 'planta',
      fecha: hoyISO(),
      hora: hora,
      nombre: titulo,
      subtipo: nv,
      detalle: txt,
      vigilante: usuarioActual(),
      foto_url: fotoUrl || null,
      estado_gestion: (seg || nv === 'urgente') ? 'abierta' : 'resuelta'
    };

    var res = await guardarFilaPorteria(reg, titulo + ' registrada');
    if (res === 'rechazado') return;
    if (nv === 'urgente' && typeof sendWA === 'function' && typeof brandTag === 'function') {
      try {
        sendWA(brandTag() + ' - URGENTE PORTERIA\n\nHora: ' + hora + '\nReporte: ' + txt + '\nVigilante: ' + usuarioActual(), 'socios');
      } catch (e) {}
    }
    var pf = document.getElementById('pcp-nov-foto'); if (pf) pf.value = '';
    closeModal();
    cargarPanelVivo();
  };

  // ── PESTAÑA 2: EXPLORADOR DE ALTA DENSIDAD, FILTROS Y MATRIZ DIARIA ─────────
  function montarPaneBitacora() {
    var pane = document.getElementById('pcp-pane-bitacora');
    if (!pane) return;
    var hoy = hoyISO();
    var optsCat =
      '<option value="">Todas las categorías (Garita + Choferes)</option>' +
      '<option value="__garita__">🏠 Solo registros de Garita / P.C.P.</option>' +
      Object.keys(CATS).map(function (k) {
        return '<option value="' + k + '">' + CATS[k].ico + ' ' + esc(CATS[k].lbl) + '</option>';
      }).join('');

    var optsCams = '<option value="">Todas las unidades</option>' +
      listaUnidades().map(function (c) {
        var lbl = (typeof camLabel === 'function') ? camLabel(c) : c;
        return '<option value="' + esc(c) + '">' + esc(lbl) + '</option>';
      }).join('');

    pane.innerHTML =
      '<div class="card" style="margin-bottom:10px;padding:12px 14px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">' +
          '<div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">' +
            '<span style="font-size:11px;font-weight:700;color:var(--text3);margin-right:2px">PERÍODO:</span>' +
            '<button type="button" class="btn btn-g btn-xs" id="pcp-pr-hoy" onclick="window.PCP_presetFechas(\'hoy\')">Hoy</button>' +
            '<button type="button" class="btn btn-s btn-xs" id="pcp-pr-ayer" onclick="window.PCP_presetFechas(\'ayer\')">Ayer</button>' +
            '<button type="button" class="btn btn-s btn-xs" id="pcp-pr-7d" onclick="window.PCP_presetFechas(\'7d\')">7 días</button>' +
            '<button type="button" class="btn btn-s btn-xs" id="pcp-pr-mes" onclick="window.PCP_presetFechas(\'mes\')">Este mes</button>' +
            '<button type="button" class="btn btn-s btn-xs" id="pcp-pr-30d" onclick="window.PCP_presetFechas(\'30d\')">30 días</button>' +
            '<input type="date" class="fc" id="pcp-f-desde" value="' + hoy + '" onchange="window.PCP_consultarBitacora()" style="width:132px;padding:4px 7px;font-size:12px">' +
            '<span style="color:var(--text3);font-size:11px">a</span>' +
            '<input type="date" class="fc" id="pcp-f-hasta" value="' + hoy + '" onchange="window.PCP_consultarBitacora()" style="width:132px;padding:4px 7px;font-size:12px">' +
          '</div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
            '<button type="button" id="pcp-v-tabla" class="btn btn-g btn-xs" onclick="window.PCP_cambiarVista(\'tabla\')">📋 Tabla compacta</button>' +
            '<button type="button" id="pcp-v-matriz" class="btn btn-s btn-xs" onclick="window.PCP_cambiarVista(\'matriz\')">🗓️ Matriz diaria</button>' +
            '<button type="button" id="pcp-v-tarjetas" class="btn btn-s btn-xs" onclick="window.PCP_cambiarVista(\'tarjetas\')">📱 Tarjetas</button>' +
            '<button type="button" class="btn btn-s btn-xs" onclick="window.PCP_abrirModalInformes(true)" style="border-color:var(--teal);color:var(--teal);font-weight:800">🖨️ Imprimir / Excel filtrado</button>' +
          '</div>' +
        '</div>' +

        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:7px;align-items:end">' +
          '<div style="grid-column:span 2;min-width:200px"><label style="font-size:10px;color:var(--text3)">Buscar texto (unidad, persona, proveedor, placa, guía, detalle)</label>' +
            '<input type="search" class="fc" id="pcp-f-q" placeholder="🔎 Escribe para filtrar al instante..." oninput="window.PCP_aplicarFiltrosLocal(1)" style="padding:6px 9px;font-size:12px"></div>' +
          '<div><label style="font-size:10px;color:var(--text3)">Categoría</label>' +
            '<select class="fc" id="pcp-f-cat" data-no-buscador="1" onchange="window.PCP_aplicarFiltrosLocal(1)" style="padding:6px 8px;font-size:12px">' + optsCat + '</select></div>' +
          '<div><label style="font-size:10px;color:var(--text3)">Movimiento / Nivel</label>' +
            '<select class="fc" id="pcp-f-dir" data-no-buscador="1" onchange="window.PCP_aplicarFiltrosLocal(1)" style="padding:6px 8px;font-size:12px">' +
              '<option value="">Todos</option>' +
              '<option value="ingreso">🟢 Solo Ingresos / Entradas</option>' +
              '<option value="salida">🟠 Solo Salidas</option>' +
              '<option value="taller">🔧 Enviados a Taller</option>' +
              '<option value="critico">🚨 Urgentes / Críticos</option>' +
              '<option value="alerta_erp">⚠️ Con descuadre / Alerta ERP</option>' +
            '</select></div>' +
          '<div><label style="font-size:10px;color:var(--text3)">Turno / Franja</label>' +
            '<select class="fc" id="pcp-f-turno" data-no-buscador="1" onchange="window.PCP_aplicarFiltrosLocal(1)" style="padding:6px 8px;font-size:12px">' +
              '<option value="">24 horas (todos)</option>' +
              '<option value="manana">☀️ Mañana (06:00–13:59)</option>' +
              '<option value="tarde">🌤️ Tarde (14:00–21:59)</option>' +
              '<option value="noche">🌙 Noche/Madrug. (22:00–05:59)</option>' +
            '</select></div>' +
          '<div><label style="font-size:10px;color:var(--text3)">Unidad</label>' +
            '<select class="fc" id="pcp-f-cam" data-no-buscador="1" onchange="window.PCP_aplicarFiltrosLocal(1)" style="padding:6px 8px;font-size:12px">' + optsCams + '</select></div>' +
          '<div><label style="font-size:10px;color:var(--text3)">Vigilante / Reportó</label>' +
            '<select class="fc" id="pcp-f-vig" data-no-buscador="1" onchange="window.PCP_aplicarFiltrosLocal(1)" style="padding:6px 8px;font-size:12px"><option value="">Todos</option></select></div>' +
          '<div><label style="font-size:10px;color:var(--text3)">Estado gestión</label>' +
            '<select class="fc" id="pcp-f-est" data-no-buscador="1" onchange="window.PCP_aplicarFiltrosLocal(1)" style="padding:6px 8px;font-size:12px">' +
              '<option value="">Todos</option>' +
              '<option value="abiertos">🔴 Abiertos / En planta</option>' +
              '<option value="cerrados">✅ Cerrados / Resueltos</option>' +
            '</select></div>' +
        '</div>' +

        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:8px;padding-top:8px;border-top:1px dashed var(--border)">' +
          '<div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">' +
            '<label style="display:flex;align-items:center;gap:5px;font-size:11.5px;cursor:pointer;margin:0"><input type="checkbox" id="pcp-f-foto" onchange="window.PCP_aplicarFiltrosLocal(1)"> 📷 Solo con foto adjunta</label>' +
            '<button type="button" class="btn btn-s btn-xs" onclick="window.PCP_limpiarFiltros()">↺ Limpiar filtros</button>' +
          '</div>' +
          '<div style="display:flex;gap:6px;align-items:center;font-size:11px;color:var(--text3)">' +
            '<span>Filas por página:</span>' +
            '<select class="fc" id="pcp-f-pp" data-no-buscador="1" onchange="window.PCP_cambiarPorPag(this.value)" style="width:68px;padding:3px 6px;font-size:11px">' +
              '<option value="25">25</option><option value="50" selected>50</option><option value="100">100</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div id="pcp-bit-kpis" style="margin-bottom:10px"></div>' +
      '<div class="card" style="padding:12px 14px">' +
        '<div id="pcp-bit-meta" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;font-size:11.5px;color:var(--text2)"></div>' +
        '<div id="pcp-bit-resultados"></div>' +
        '<div id="pcp-bit-paginacion" style="margin-top:10px"></div>' +
      '</div>';
  }

  function aplicarPresetFechas(preset, consultar) {
    var hoy = hoyISO();
    var d = hoy, h = hoy;
    if (preset === 'ayer') { d = sumarDiasISO(hoy, -1); h = d; }
    else if (preset === '7d') { d = sumarDiasISO(hoy, -6); }
    else if (preset === 'mes') { d = hoy.slice(0, 8) + '01'; }
    else if (preset === '30d') { d = sumarDiasISO(hoy, -29); }
    var elD = document.getElementById('pcp-f-desde');
    var elH = document.getElementById('pcp-f-hasta');
    if (elD) elD.value = d;
    if (elH) elH.value = h;
    ['hoy', 'ayer', '7d', 'mes', '30d'].forEach(function (k) {
      var b = document.getElementById('pcp-pr-' + k);
      if (b) b.className = (k === preset) ? 'btn btn-g btn-xs' : 'btn btn-s btn-xs';
    });
    if (consultar) consultarBitacora();
  }

  window.PCP_presetFechas = function (preset) { aplicarPresetFechas(preset, true); };
  window.PCP_consultarBitacora = function () { consultarBitacora(); };

  window.PCP_cambiarVista = function (v) {
    PCP.vista = v;
    ['tabla', 'matriz', 'tarjetas'].forEach(function (k) {
      var b = document.getElementById('pcp-v-' + k);
      if (b) b.className = (k === v) ? 'btn btn-g btn-xs' : 'btn btn-s btn-xs';
    });
    pintarBitacoraFiltrada();
  };

  window.PCP_cambiarPorPag = function (val) {
    PCP.porPag = Math.max(10, parseInt(val, 10) || 50);
    PCP.pag = 1;
    pintarBitacoraFiltrada();
  };

  window.PCP_limpiarFiltros = function () {
    ['pcp-f-q', 'pcp-f-cat', 'pcp-f-dir', 'pcp-f-turno', 'pcp-f-cam', 'pcp-f-vig', 'pcp-f-est'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.value = '';
    });
    var chk = document.getElementById('pcp-f-foto');
    if (chk) chk.checked = false;
    PCP.pag = 1;
    pintarBitacoraFiltrada();
  };

  window.PCP_filtrarKpiRapido = function (tipoKpi) {
    window.PCP_limpiarFiltros();
    var cEl = document.getElementById('pcp-f-cat');
    var dEl = document.getElementById('pcp-f-dir');
    var eEl = document.getElementById('pcp-f-est');
    var fEl = document.getElementById('pcp-f-foto');
    if (tipoKpi === 'flota' && cEl) cEl.value = 'flota';
    else if (tipoKpi === 'accesos' && cEl) cEl.value = '__accesos__';
    else if (tipoKpi === 'energia' && cEl) cEl.value = 'energia';
    else if (tipoKpi === 'seguridad' && cEl) cEl.value = '__seguridad__';
    else if (tipoKpi === 'ronda' && cEl) cEl.value = 'ronda';
    else if (tipoKpi === 'abiertos' && eEl) eEl.value = 'abiertos';
    else if (tipoKpi === 'alerta_erp' && dEl) dEl.value = 'alerta_erp';
    else if (tipoKpi === 'foto' && fEl) fEl.checked = true;
    pintarBitacoraFiltrada();
  };

  // Descarga paginada por bloques de 1.000 para no sufrir truncamiento silencioso de PostgREST
  async function traerFilasRango(desde, hasta) {
    var out = [];
    var trunc = false;
    var bloque = 1000;
    var maxTotal = 5000;
    for (var offset = 0; offset < maxTotal; offset += bloque) {
      var r = await supabase.from('porteria')
        .select('*')
        .gte('fecha', desde)
        .lte('fecha', hasta)
        .order('fecha', { ascending: false })
        .order('created_at', { ascending: false })
        .range(offset, offset + bloque - 1);
      if (r.error) throw new Error(r.error.message);
      var chunk = r.data || [];
      out = out.concat(chunk);
      if (chunk.length < bloque) break;
      if (offset + bloque >= maxTotal) trunc = true;
    }
    var setU = mapaUnidadesSet();
    var setP = mapaPersonalSet();
    return {
      filas: out.map(function (x) { return enriquecerFila(x, setU, setP); }),
      truncado: trunc
    };
  }

  async function consultarBitacora() {
    var cont = document.getElementById('pcp-bit-resultados');
    if (!cont) return;
    if (!(typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase)) {
      cont.innerHTML = '<div style="padding:14px;color:var(--text3)">Sin conexión activa.</div>';
      return;
    }
    var desde = ((document.getElementById('pcp-f-desde') || {}).value) || hoyISO();
    var hasta = ((document.getElementById('pcp-f-hasta') || {}).value) || hoyISO();
    if (desde > hasta) {
      cont.innerHTML = '<div style="padding:14px;color:#ef4444">La fecha «Desde» no puede ser mayor que «Hasta».</div>';
      return;
    }
    cont.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text3)">Consultando registros de portería (' + fmtFechaCorta(desde) + ' al ' + fmtFechaCorta(hasta) + ')…</div>';
    try {
      var res = await traerFilasRango(desde, hasta);
      PCP.filas = res.filas;
      PCP.truncado = res.truncado;
      PCP.pag = 1;
      actualizarSelectoresDinamicosBitacora(PCP.filas);
      pintarBitacoraFiltrada();
    } catch (e) {
      cont.innerHTML = '<div style="padding:14px;color:#ef4444">Error al consultar: ' + esc(e && e.message || e) + '</div>';
    }
  }

  function actualizarSelectoresDinamicosBitacora(filas) {
    var vigEl = document.getElementById('pcp-f-vig');
    if (vigEl) {
      var prev = vigEl.value;
      var vigs = {};
      (filas || []).forEach(function (r) {
        var v = String(r.vigilante || '').trim();
        if (v) vigs[v] = (vigs[v] || 0) + 1;
      });
      var opts = '<option value="">Todos (' + Object.keys(vigs).length + ')</option>' +
        Object.keys(vigs).sort().map(function (v) {
          return '<option value="' + esc(v) + '"' + (v === prev ? ' selected' : '') + '>' + esc(v) + ' (' + vigs[v] + ')</option>';
        }).join('');
      vigEl.innerHTML = opts;
    }
    var catEl = document.getElementById('pcp-f-cat');
    if (catEl && !catEl.querySelector('option[value="__accesos__"]')) {
      var extra = document.createElement('option');
      extra.value = '__accesos__';
      extra.textContent = '🚶 Todos los Accesos (Personal + Visitas + Proveedores)';
      catEl.insertBefore(extra, catEl.children[2] || null);
      var extra2 = document.createElement('option');
      extra2.value = '__seguridad__';
      extra2.textContent = '🛡️🔥 Cercado + Alarmas / Bombas CI';
      catEl.insertBefore(extra2, catEl.children[3] || null);
    }
  }

  function obtenerFilasFiltradas() {
    var q = String(((document.getElementById('pcp-f-q') || {}).value) || '').trim().toLowerCase();
    var cat = ((document.getElementById('pcp-f-cat') || {}).value) || '';
    var dir = ((document.getElementById('pcp-f-dir') || {}).value) || '';
    var turno = ((document.getElementById('pcp-f-turno') || {}).value) || '';
    var cam = String(((document.getElementById('pcp-f-cam') || {}).value) || '').trim().toUpperCase();
    var vig = ((document.getElementById('pcp-f-vig') || {}).value) || '';
    var est = ((document.getElementById('pcp-f-est') || {}).value) || '';
    var soloFoto = !!((document.getElementById('pcp-f-foto') || {}).checked);

    return (PCP.filas || []).filter(function (r) {
      if (cat === '__garita__' && r.tipo === 'incidencia') return false;
      else if (cat === '__accesos__' && ['personal', 'visita', 'contratista', 'cisterna'].indexOf(r._cat) < 0) return false;
      else if (cat === '__seguridad__' && ['perimetro', 'alarma_ci'].indexOf(r._cat) < 0) return false;
      else if (cat && cat.indexOf('__') !== 0 && r._cat !== cat) return false;

      if (dir === 'ingreso' && r._dir !== 'ingreso') return false;
      else if (dir === 'salida' && r._dir !== 'salida') return false;
      else if (dir === 'taller' && r._dir !== 'taller') return false;
      else if (dir === 'critico' && !r._crit) return false;
      else if (dir === 'alerta_erp' && !r.alerta_erp) return false;

      if (turno && r._turno !== turno) return false;
      if (cam && String(r._unidad || r.nombre || '').trim().toUpperCase() !== cam) return false;
      if (vig && String(r.vigilante || '').trim() !== vig) return false;

      var estaAbierto = !!r.ciclo_abierto || r._estadoGest === 'abierta';
      if (est === 'abiertos' && !estaAbierto) return false;
      if (est === 'cerrados' && estaAbierto) return false;

      if (soloFoto && !r.foto_url) return false;

      if (q) {
        var blob = [r.nombre, r.detalle, r.subtipo, r.vigilante, r.empresa_ext, r.placa_ext, r.ref_doc, r._catInfo.lbl, r.alerta_erp].join(' ').toLowerCase();
        if (blob.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  window.PCP_aplicarFiltrosLocal = function (pag) {
    if (pag) PCP.pag = pag;
    pintarBitacoraFiltrada();
  };

  function pintarKpisBitacora(base, filtradas) {
    var box = document.getElementById('pcp-bit-kpis');
    if (!box) return;
    var nFlota = 0, nAcc = 0, nEne = 0, nSeg = 0, nRon = 0, nAb = 0, nFoto = 0;
    base.forEach(function (r) {
      if (r._cat === 'flota') nFlota++;
      if (['personal', 'visita', 'contratista', 'cisterna'].indexOf(r._cat) >= 0) nAcc++;
      if (r._cat === 'energia') nEne++;
      if (r._cat === 'perimetro' || r._cat === 'alarma_ci') nSeg++;
      if (r._cat === 'ronda') nRon++;
      if (r.ciclo_abierto || r._estadoGest === 'abierta' || r.alerta_erp) nAb++;
      if (r.foto_url) nFoto++;
    });
    function pill(k, ico, lbl, n, col) {
      return '<button type="button" onclick="window.PCP_filtrarKpiRapido(\'' + k + '\')" style="cursor:pointer;padding:8px 10px;border-radius:10px;background:var(--bg2);border:1px solid var(--border);border-left:3px solid ' + col + ';text-align:left">' +
        '<div style="font-size:10px;color:var(--text3)">' + ico + ' ' + esc(lbl) + '</div>' +
        '<div style="font-size:16px;font-weight:800;color:var(--text1);font-family:var(--m);margin-top:2px">' + n + '</div>' +
      '</button>';
    }
    box.innerHTML =
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(122px,1fr));gap:7px">' +
        pill('', '📊', 'Total período', base.length, '#38bdf8') +
        pill('flota', '🚛', 'Mov. Flota', nFlota, '#f59e0b') +
        pill('accesos', '🚶', 'Accesos / Terc.', nAcc, '#3b82f6') +
        pill('energia', '⚡', 'Energía / Planta', nEne, '#eab308') +
        pill('seguridad', '🛡️', 'Cercado / CI', nSeg, '#ef4444') +
        pill('ronda', '🔦', 'Rondas / Relevos', nRon, '#14b8a6') +
        pill('abiertos', '🔴', 'Abiertos / Alerta', nAb, nAb ? '#ef4444' : '#10b981') +
        pill('foto', '📷', 'Con evidencia', nFoto, '#0ea5e9') +
      '</div>';
  }

  function renderTablaCompactaHTML(filas) {
    var rowsHtml = filas.map(function (r) {
      var ci = r._catInfo || CATS.novedad;
      var badgeMov = r._dir === 'ingreso'
        ? '<span style="padding:2px 7px;border-radius:99px;font-size:10px;font-weight:800;background:rgba(34,197,94,.16);color:#22c55e">🟢 INGRESO</span>'
        : (r._dir === 'salida'
          ? '<span style="padding:2px 7px;border-radius:99px;font-size:10px;font-weight:800;background:rgba(245,158,11,.16);color:#f59e0b">🟠 SALIDA</span>'
          : (r._dir === 'taller'
            ? '<span style="padding:2px 7px;border-radius:99px;font-size:10px;font-weight:800;background:rgba(239,68,68,.16);color:#ef4444">🔧 TALLER</span>'
            : '<span style="padding:2px 7px;border-radius:99px;font-size:10px;font-weight:700;background:' + ci.bg + ';color:' + ci.col + '">' + esc(r.subtipo || ci.lbl) + '</span>'));

      var extras = [];
      if (r.empresa_ext) extras.push('🏢 ' + esc(r.empresa_ext));
      if (r.placa_ext) extras.push('Placa ' + esc(r.placa_ext));
      if (r.ref_doc) extras.push('Ref ' + esc(r.ref_doc));
      if (r.duracion_min) extras.push('⏱ ' + fmtDuracion(r.duracion_min));

      var alertaTag = '';
      if (r.alerta_erp) {
        var lblA = String(r.alerta_erp).indexOf('salida_en_taller') >= 0 ? '⚠️ Salió figurando en TALLER' : '⚠️ Salió SIN checklist';
        alertaTag = '<div style="margin-top:3px"><span style="padding:2px 6px;border-radius:5px;font-size:10px;font-weight:800;background:rgba(239,68,68,.16);color:#ef4444">' + lblA + '</span></div>';
      }
      var resueltoTag = r.resuelto_nota
        ? '<div style="margin-top:3px;font-size:10.5px;color:#10b981">✓ Atendido por ' + esc(r.resuelto_por || '') + ': ' + esc(r.resuelto_nota) + '</div>'
        : '';

      var acciones = [];
      if (r.foto_url) {
        acciones.push('<button type="button" class="btn btn-s btn-xs" data-r="' + esc(r.foto_url) + '" onclick="verFotoPrivada(\'insumos\',this.getAttribute(\'data-r\'))" title="Ver imagen adjunta">📷</button>');
      }
      if (r.ciclo_abierto) {
        var modoC = (r._cat === 'energia' || r._cat === 'perimetro' || r._cat === 'alarma_ci') ? 'contingencia' : 'salida';
        acciones.push('<button type="button" class="btn btn-s btn-xs" style="border-color:#f59e0b;color:#f59e0b" onclick="window.PCP_cerrarCiclo(\'' + esc(r.id) + '\',\'' + modoC + '\')">' + (modoC === 'salida' ? '🚪 Salida' : '✅ Cerrar') + '</button>');
      } else if (r._estadoGest === 'abierta') {
        acciones.push('<button type="button" class="btn btn-g btn-xs" onclick="window.PCP_resolverEvento(\'' + esc(r.id) + '\')">✅ Resolver</button>');
      }

      var detTexto = (r.detalle && r.detalle !== r.nombre) ? r.detalle : '';
      var sinDescAbierta = (!detTexto && !r.alerta_erp && r._estadoGest === 'abierta')
        ? '<span style="padding:2px 6px;border-radius:5px;font-size:10px;font-weight:700;background:rgba(245,158,11,.15);color:#f59e0b">⚠️ Marcada con novedad (sin descripción)</span>'
        : '';

      return '<tr style="border-bottom:1px solid var(--border)' + (r._crit ? ';background:rgba(239,68,68,.04)' : '') + '">' +
        '<td style="padding:6px 6px;white-space:nowrap;font-family:var(--m);font-size:11px">' +
          '<div style="font-weight:700;color:var(--text1)">' + fmtFechaCorta(r.fecha) + '</div>' +
          '<div style="color:var(--text3)">' + esc(r.hora || r._hora24) + (r.hora_fin ? (' → ' + esc(r.hora_fin)) : '') + '</div>' +
        '</td>' +
        '<td style="padding:6px 6px;white-space:nowrap;font-size:11px">' +
          '<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:6px;background:' + ci.bg + ';color:' + ci.col + ';font-weight:700">' + ci.ico + ' ' + esc(ci.lbl) + '</span>' +
        '</td>' +
        '<td style="padding:6px 8px;font-size:11.5px;max-width:210px;white-space:normal;word-break:break-word">' +
          '<div style="font-weight:800;color:var(--text1)">' + esc(r.nombre || '—') + '</div>' +
          (extras.length ? '<div style="font-size:10.5px;color:var(--teal);margin-top:2px">' + extras.join(' · ') + '</div>' : '') +
        '</td>' +
        '<td style="padding:6px 8px;white-space:nowrap">' + badgeMov + '</td>' +
        '<td style="padding:6px 8px;font-size:11.5px;color:var(--text2);max-width:270px;white-space:normal;word-break:break-word">' +
          (detTexto ? esc(detTexto) : (sinDescAbierta || '—')) + alertaTag + resueltoTag +
        '</td>' +
        '<td style="padding:6px 6px;font-size:11px;color:var(--text3);white-space:nowrap">' +
          (r.tipo === 'incidencia' ? '🚛 ' : '👮 ') + esc(r.vigilante || '—') +
        '</td>' +
        '<td style="padding:6px 6px;white-space:nowrap;text-align:right">' +
          '<div style="display:inline-flex;gap:4px">' + (acciones.join('') || '<span style="color:var(--text3);font-size:11px">—</span>') + '</div>' +
        '</td>' +
      '</tr>';
    }).join('');

    return '<div style="overflow-x:auto">' +
      '<table style="width:100%;border-collapse:collapse;text-align:left">' +
        '<thead><tr style="border-bottom:2px solid var(--border);font-size:10.5px;text-transform:uppercase;color:var(--text3)">' +
          '<th style="padding:7px 8px">Fecha / Hora</th>' +
          '<th style="padding:7px 8px">Categoría</th>' +
          '<th style="padding:7px 8px">Unidad / Persona / Evento</th>' +
          '<th style="padding:7px 8px">Estado</th>' +
          '<th style="padding:7px 8px">Detalle y Cruce ERP</th>' +
          '<th style="padding:7px 8px">Registró</th>' +
          '<th style="padding:7px 8px;text-align:right">Acción</th>' +
        '</tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table></div>';
  }

  // Construye resumen agrupado día por día (Matriz Ejecutiva Diaria PCP)
  function construirMatrizDiaria(filas) {
    var map = {};
    (filas || []).forEach(function (r) {
      var f = r.fecha || 'Sin fecha';
      if (!map[f]) {
        map[f] = {
          fecha: f, total: 0, minFirst: 9999, minLast: -1, hFirst: '', hLast: '',
          flotaSal: 0, flotaEnt: 0, accesos: 0, cisternas: 0,
          cercado: [], alarmas: [], cortes: 0, minEnergia: 0, rondas: 0, alertasErp: 0, abiertos: 0
        };
      }
      var d = map[f];
      d.total++;
      if (r._min >= 0 && r._min < d.minFirst) { d.minFirst = r._min; d.hFirst = r.hora || r._hora24; }
      if (r._min >= 0 && r._min > d.minLast) { d.minLast = r._min; d.hLast = r.hora || r._hora24; }
      if (r._cat === 'flota') {
        if (r._dir === 'salida') d.flotaSal++;
        else d.flotaEnt++;
      } else if (r._cat === 'cisterna') {
        d.cisternas++;
      } else if (['personal', 'visita', 'contratista'].indexOf(r._cat) >= 0) {
        d.accesos++;
      } else if (r._cat === 'perimetro') {
        d.cercado.push((r.hora || r._hora24) + ' ' + (r.detalle || r.nombre).slice(0, 45));
      } else if (r._cat === 'alarma_ci') {
        d.alarmas.push((r.hora || r._hora24) + ' ' + (r.detalle || r.nombre).slice(0, 50));
      } else if (r._cat === 'energia') {
        if (!r.padre_id) d.cortes++;
        if (r.duracion_min) d.minEnergia += Number(r.duracion_min) || 0;
      } else if (r._cat === 'ronda') {
        d.rondas++;
      }
      if (r.alerta_erp) d.alertasErp++;
      if (r.ciclo_abierto || r._estadoGest === 'abierta') d.abiertos++;
    });

    return Object.keys(map).sort().reverse().map(function (k) {
      var d = map[k];
      var sint = [];
      if (d.flotaSal || d.flotaEnt) sint.push('Flota: ' + d.flotaSal + ' salidas / ' + d.flotaEnt + ' ingresos');
      if (d.cisternas) sint.push(d.cisternas + ' mov. cisterna/suministro');
      if (d.cortes) sint.push(d.cortes + ' evento(s) energía' + (d.minEnergia ? ' (' + fmtDuracion(d.minEnergia) + ')' : ''));
      if (d.alarmas.length) sint.push(d.alarmas.length + ' evento(s) alarma/CI');
      if (d.rondas) sint.push(d.rondas + ' ronda(s)');
      if (d.alertasErp) sint.push(d.alertasErp + ' alerta(s) ERP');
      d.sintesis = sint.join(' · ') || (d.total + ' registros generales');
      return d;
    });
  }

  function renderMatrizDiariaHTML(filas) {
    var dias = construirMatrizDiaria(filas);
    var trs = dias.map(function (d) {
      var bgAlarma = d.alarmas.length ? 'background:rgba(234,179,8,.18);color:#eab308;font-weight:800' : 'color:var(--text3)';
      var bgCerc = d.cercado.length ? 'color:#a78bfa;font-weight:700' : 'color:var(--text3)';
      var bgEne = d.cortes ? 'color:#f59e0b;font-weight:700' : 'color:var(--text3)';
      return '<tr style="border-bottom:1px solid var(--border);cursor:pointer" onclick="window.PCP_abrirDiaMatriz(\'' + esc(d.fecha) + '\')" title="Clic para ver el detalle de este día">' +
        '<td style="padding:8px;font-weight:800;font-family:var(--m);white-space:nowrap">' + fmtFechaCorta(d.fecha) + '</td>' +
        '<td style="padding:8px;font-family:var(--m);font-size:11.5px"><b>' + d.total + '</b> <span style="color:var(--text3);font-size:10.5px">(' + esc(d.hFirst || '--') + '–' + esc(d.hLast || '--') + ')</span></td>' +
        '<td style="padding:8px;font-size:11.5px">📤 ' + d.flotaSal + ' · 📥 ' + d.flotaEnt + '</td>' +
        '<td style="padding:8px;font-size:11.5px">' + d.accesos + (d.cisternas ? (' · ⛽ ' + d.cisternas) : '') + '</td>' +
        '<td style="padding:8px;font-size:11px;max-width:190px;white-space:normal;word-break:break-word;' + bgCerc + '">' + (d.cercado.length ? esc(d.cercado.slice(0, 2).join(' | ')) : 'Normal') + '</td>' +
        '<td style="padding:8px;font-size:11px;max-width:210px;white-space:normal;word-break:break-word;' + bgAlarma + '">' + (d.alarmas.length ? ('🔥 ' + esc(d.alarmas.slice(0, 2).join(' | '))) : 'Sin activaciones') + '</td>' +
        '<td style="padding:8px;font-size:11px;white-space:nowrap;' + bgEne + '">' + (d.cortes ? (d.cortes + ' ev.' + (d.minEnergia ? ' · ' + fmtDuracion(d.minEnergia) : '')) : 'Continua') + '</td>' +
        '<td style="padding:8px;font-size:11.5px;text-align:center">' + d.rondas + '</td>' +
        '<td style="padding:8px;font-size:11px;max-width:240px;white-space:normal;word-break:break-word">' + esc(d.sintesis) + '</td>' +
      '</tr>';
    }).join('');

    return '<div style="overflow-x:auto">' +
      '<table style="width:100%;border-collapse:collapse;text-align:left">' +
        '<thead><tr style="border-bottom:2px solid var(--border);font-size:10.5px;text-transform:uppercase;color:var(--text3)">' +
          '<th style="padding:8px">Fecha</th>' +
          '<th style="padding:8px">Novedades (Inicio–Fin)</th>' +
          '<th style="padding:8px">Flota (S/E)</th>' +
          '<th style="padding:8px">Accesos</th>' +
          '<th style="padding:8px">Cercado Eléctrico</th>' +
          '<th style="padding:8px">Alarmas / Bombas CI</th>' +
          '<th style="padding:8px">Energía / Plantas</th>' +
          '<th style="padding:8px;text-align:center">Rondas</th>' +
          '<th style="padding:8px">Síntesis Operativa</th>' +
        '</tr></thead><tbody>' + trs + '</tbody></table></div>';
  }

  window.PCP_abrirDiaMatriz = function (iso) {
    var elD = document.getElementById('pcp-f-desde');
    var elH = document.getElementById('pcp-f-hasta');
    if (elD) elD.value = iso;
    if (elH) elH.value = iso;
    PCP.vista = 'tabla';
    ['tabla', 'matriz', 'tarjetas'].forEach(function (k) {
      var b = document.getElementById('pcp-v-' + k);
      if (b) b.className = (k === 'tabla') ? 'btn btn-g btn-xs' : 'btn btn-s btn-xs';
    });
    consultarBitacora();
  };

  function pintarBitacoraFiltrada() {
    var cont = document.getElementById('pcp-bit-resultados');
    var meta = document.getElementById('pcp-bit-meta');
    var pagBox = document.getElementById('pcp-bit-paginacion');
    if (!cont) return;

    var filtradas = obtenerFilasFiltradas();
    pintarKpisBitacora(PCP.filas || [], filtradas);

    if (!filtradas.length) {
      if (meta) meta.innerHTML = '<span>0 coincidencias</span>';
      cont.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text3)">No hay registros que coincidan con los filtros seleccionados.</div>';
      if (pagBox) pagBox.innerHTML = '';
      return;
    }

    if (PCP.vista === 'matriz') {
      if (meta) meta.innerHTML = '<span><b>' + filtradas.length + '</b> eventos consolidados por día (clic en una fila para ver su detalle minuto a minuto)</span>';
      cont.innerHTML = renderMatrizDiariaHTML(filtradas);
      if (pagBox) pagBox.innerHTML = '';
      return;
    }

    var totalPag = Math.max(1, Math.ceil(filtradas.length / PCP.porPag));
    if (PCP.pag > totalPag) PCP.pag = totalPag;
    if (PCP.pag < 1) PCP.pag = 1;
    var ini = (PCP.pag - 1) * PCP.porPag;
    var pagina = filtradas.slice(ini, ini + PCP.porPag);

    var avisoTope = PCP.truncado
      ? ' · <span style="color:#f59e0b;font-weight:700">⚠️ Rango muy amplio (> 5.000 filas): acota fechas para mayor precisión</span>'
      : '';
    if (meta) {
      meta.innerHTML =
        '<span>Mostrando <b>' + (ini + 1) + '–' + (ini + pagina.length) + '</b> de <b>' + filtradas.length + '</b> registros filtrados (total período: ' + (PCP.filas || []).length + ')' + avisoTope + '</span>' +
        '<span>Página ' + PCP.pag + ' de ' + totalPag + '</span>';
    }

    if (PCP.vista === 'tarjetas') {
      cont.innerHTML = pagina.map(function (r) {
        return (typeof _portRenderItem === 'function') ? _portRenderItem(r) : '';
      }).join('');
    } else {
      cont.innerHTML = renderTablaCompactaHTML(pagina);
    }

    if (pagBox) {
      if (totalPag <= 1) {
        pagBox.innerHTML = '';
      } else {
        pagBox.innerHTML =
          '<div style="display:flex;justify-content:center;align-items:center;gap:6px;flex-wrap:wrap">' +
            '<button class="btn btn-s btn-xs" ' + (PCP.pag <= 1 ? 'disabled' : '') + ' onclick="window.PCP_aplicarFiltrosLocal(1)">« Primera</button>' +
            '<button class="btn btn-s btn-xs" ' + (PCP.pag <= 1 ? 'disabled' : '') + ' onclick="window.PCP_aplicarFiltrosLocal(' + (PCP.pag - 1) + ')">‹ Anterior</button>' +
            '<span style="font-size:12px;font-weight:700;padding:0 10px">Página ' + PCP.pag + ' / ' + totalPag + '</span>' +
            '<button class="btn btn-s btn-xs" ' + (PCP.pag >= totalPag ? 'disabled' : '') + ' onclick="window.PCP_aplicarFiltrosLocal(' + (PCP.pag + 1) + ')">Siguiente ›</button>' +
            '<button class="btn btn-s btn-xs" ' + (PCP.pag >= totalPag ? 'disabled' : '') + ' onclick="window.PCP_aplicarFiltrosLocal(' + totalPag + ')">Última »</button>' +
          '</div>';
      }
    }
  }

  // ── PESTAÑA 3: MOTOR DE ANÁLISIS GERENCIAL Y CRUCES VIVOS CON EL ERP ────────
  function parseHoraMetaMin(hhmm) {
    var m = String(hhmm || '07:30').match(/^(\d{1,2}):(\d{2})/);
    if (!m) return 450;
    return (parseInt(m[1], 10) % 24) * 60 + (parseInt(m[2], 10) || 0);
  }

  function calcularAnaliticaIntegral(filas, desde, hasta) {
    var metaMin = parseHoraMetaMin(PCP.cfg.metaSalida);
    var umbralSilencio = Math.max(30, Number(PCP.cfg.silencioMin) || 120);
    var lph = Math.max(0, Number(PCP.cfg.lphPlanta) || 0);

    // 1. Cruce Flota: Garita vs Checklist
    var clSet = {};
    (PCP.erp.checklists || []).forEach(function (c) {
      if (c.fecha >= desde && c.fecha <= hasta && c.cam) {
        var k = c.fecha + '|' + String(c.cam).trim().toUpperCase();
        clSet[k] = c;
      }
    });

    var primeraSalida = {};
    var salidasGaritaSet = {};
    var descuadresFlota = [];

    (filas || []).forEach(function (r) {
      if (r._cat === 'flota' && r._unidad && r._dir === 'salida') {
        var camUp = String(r._unidad).trim().toUpperCase();
        var k = r.fecha + '|' + camUp;
        salidasGaritaSet[k] = r;
        if (r._min >= 0 && (!primeraSalida[k] || r._min < primeraSalida[k]._min)) {
          primeraSalida[k] = r;
        }
        if (!clSet[k] || (r.alerta_erp && String(r.alerta_erp).indexOf('salida_sin_checklist') >= 0)) {
          descuadresFlota.push({
            fecha: r.fecha, unidad: r._unidad, hora: r.hora || r._hora24,
            tipo: 'Salió por portón SIN checklist', severidad: 'alta',
            detalle: r.detalle || ('Registró: ' + (r.vigilante || 'Garita'))
          });
        }
        if (r.alerta_erp && String(r.alerta_erp).indexOf('salida_en_taller') >= 0) {
          descuadresFlota.push({
            fecha: r.fecha, unidad: r._unidad, hora: r.hora || r._hora24,
            tipo: 'Salió figurando EN TALLER', severidad: 'alta',
            detalle: r.detalle || 'Estado no actualizado antes de despachar'
          });
        }
      }
    });

    Object.keys(clSet).forEach(function (k) {
      if (!salidasGaritaSet[k]) {
        var c = clSet[k];
        descuadresFlota.push({
          fecha: c.fecha, unidad: c.cam, hora: c.hora_salida || '—',
          tipo: 'Checklist lleno SIN salida en garita', severidad: 'media',
          detalle: 'Conductor: ' + (c.conductor || '—')
        });
      }
    });

    var sumaMinSalida = 0, cntSalidasMedibles = 0, minPerdidosPatio = 0, salidasTarde = 0;
    Object.keys(primeraSalida).forEach(function (k) {
      var r = primeraSalida[k];
      if (r._min >= 240 && r._min <= 1080) { // ventana operativa matutina/diurna 04:00-18:00
        sumaMinSalida += r._min;
        cntSalidasMedibles++;
        if (r._min > metaMin) {
          salidasTarde++;
          minPerdidosPatio += (r._min - metaMin);
        }
      }
    });
    var promSalidaMin = cntSalidasMedibles ? Math.round(sumaMinSalida / cntSalidasMedibles) : -1;

    // 2. Cruce Cisternas / Suministros vs Compras Combustible + Permanencia Terceros
    var compras = PCP.erp.comprasComb || [];
    var crucesCisternas = [];
    var tercerosMap = {};

    (filas || []).forEach(function (r) {
      if (r._cat === 'cisterna' && r._dir !== 'salida') {
        var fAnt = sumarDiasISO(r.fecha, -1), fSig = sumarDiasISO(r.fecha, 1);
        var matchCompra = compras.find(function (c) {
          return c.fecha >= fAnt && c.fecha <= fSig;
        });
        crucesCisternas.push({
          fecha: r.fecha,
          hora: r.hora || r._hora24,
          proveedor: r.empresa_ext || r.nombre || 'Cisterna',
          refGarita: r.ref_doc || r.detalle || 'Sin guía declarada',
          conciliada: !!matchCompra,
          compraDetalle: matchCompra ? ((matchCompra.litros || 0) + ' L · Fact. ' + (matchCompra.factura || 's/n')) : '⚠️ Sin compra registrada en Combustible (±1 día)'
        });
      }
      if (['contratista', 'visita', 'cisterna'].indexOf(r._cat) >= 0 && !r.padre_id) {
        var nomEmp = String(r.empresa_ext || r.nombre || 'Tercero').trim();
        if (!tercerosMap[nomEmp]) {
          tercerosMap[nomEmp] = { nombre: nomEmp, cat: r._catInfo.lbl, ingresos: 0, minTotal: 0, conDuracion: 0, abiertos: 0 };
        }
        var tm = tercerosMap[nomEmp];
        if (r._dir !== 'salida') tm.ingresos++;
        if (Number(r.duracion_min) > 0) { tm.minTotal += Number(r.duracion_min); tm.conDuracion++; }
        if (r.ciclo_abierto) tm.abiertos++;
      }
    });

    var tercerosLista = Object.keys(tercerosMap).map(function (k) { return tercerosMap[k]; })
      .sort(function (a, b) { return (b.minTotal - a.minTotal) || (b.ingresos - a.ingresos); });

    // 3. Continuidad Eléctrica y Plantas
    var cortesCnt = 0, minSinRed = 0, plantaEncendidos = 0, minPlanta = 0;
    (filas || []).forEach(function (r) {
      if (r._cat === 'energia' && !r.padre_id) {
        var nomLow = String(r.nombre || '').toLowerCase();
        var detLow = String(r.detalle || '').toLowerCase();
        var t = nomLow + ' ' + detLow;
        var dur = Number(r.duracion_min) || (r.ciclo_abierto ? minutosDesdeApertura(r) : 0);
        var esPlantaEvento = /^planta\b|generador/i.test(nomLow);
        var mencionaPlanta = esPlantaEvento || /planta\s+(?:el[eé]ctrica|principal|verde|blanca|\d)|generador|encendid[ao]\s+planta/i.test(t);
        var esCorte = !esPlantaEvento && (/corte|sin\s+energ[ií]a|ca[ií]da|falla\s+el[eé]ctrica|corpoelec/i.test(t) || !mencionaPlanta);
        if (esCorte) {
          cortesCnt++;
          minSinRed += dur;
        }
        if (mencionaPlanta) {
          plantaEncendidos++;
          minPlanta += dur;
        }
      }
    });
    var litrosEstimadosPlanta = Math.round(((minPlanta / 60) * lph) * 10) / 10;

    // 4. Vulnerabilidad Perimetral, Sistemas CI y MTTR
    var cercadoEventos = 0, minCercadoCaido = 0, alarmasPruebas = 0, alarmasReales = 0;
    var incAbiertos = 0, incResueltos = 0, sumaMttr = 0, cntMttr = 0;
    (filas || []).forEach(function (r) {
      if (r._cat === 'perimetro' && !r.padre_id) {
        cercadoEventos++;
        minCercadoCaido += Number(r.duracion_min) || (r.ciclo_abierto ? minutosDesdeApertura(r) : 0);
      }
      if (r._cat === 'alarma_ci' && !r.padre_id) {
        if (/prueba/i.test(String(r.nombre || '') + ' ' + String(r.detalle || ''))) alarmasPruebas++;
        else alarmasReales++;
      }
      if (r._estadoGest === 'abierta') incAbiertos++;
      else if (r.estado_gestion === 'resuelta' && (r.resuelto_at || r.duracion_min)) {
        incResueltos++;
        if (r.resuelto_at && r.created_at) {
          var dm = Math.round((new Date(r.resuelto_at).getTime() - new Date(r.created_at).getTime()) / 60000);
          if (dm >= 0 && dm < 43200) { sumaMttr += dm; cntMttr++; }
        }
      }
    });

    // 5. Auditoría de Guardia 24h y Huecos de Silencio
    var hist24 = [];
    for (var h = 0; h < 24; h++) hist24.push(0);
    var guardiasMap = {};
    var cronos = [];

    (filas || []).forEach(function (r) {
      if (r.tipo === 'incidencia') return; // evaluar cobertura de garita
      if (r._min >= 0) {
        var hh = Math.floor(r._min / 60) % 24;
        hist24[hh]++;
      }
      var g = String(r.vigilante || 'Sin identificar').trim();
      if (!guardiasMap[g]) guardiasMap[g] = { nombre: g, total: 0, rondas: 0, fotos: 0, dias: {} };
      guardiasMap[g].total++;
      if (r._cat === 'ronda') guardiasMap[g].rondas++;
      if (r.foto_url) guardiasMap[g].fotos++;
      if (r.fecha) guardiasMap[g].dias[r.fecha] = 1;

      if (r.created_at) {
        var ts = new Date(r.created_at).getTime();
        if (!isNaN(ts)) cronos.push({ ts: ts, fecha: r.fecha, hora: r.hora || r._hora24, vig: g });
      }
    });

    cronos.sort(function (a, b) { return a.ts - b.ts; });
    var huecos = [];
    for (var i = 1; i < cronos.length; i++) {
      var gapMin = Math.round((cronos[i].ts - cronos[i - 1].ts) / 60000);
      if (gapMin >= umbralSilencio && gapMin <= 1440) {
        huecos.push({
          fechaIni: cronos[i - 1].fecha,
          horaIni: cronos[i - 1].hora,
          fechaFin: cronos[i].fecha,
          horaFin: cronos[i].hora,
          gapMin: gapMin,
          vigAntes: cronos[i - 1].vig,
          vigDespues: cronos[i].vig
        });
      }
    }
    huecos.sort(function (a, b) { return b.gapMin - a.gapMin; });

    var guardiasLista = Object.keys(guardiasMap).map(function (k) {
      var x = guardiasMap[k];
      return { nombre: x.nombre, total: x.total, rondas: x.rondas, fotos: x.fotos, dias: Object.keys(x.dias).length };
    }).sort(function (a, b) { return b.total - a.total; });

    return {
      desde: desde,
      hasta: hasta,
      totalEventos: (filas || []).length,
      flota: {
        salidasMedibles: cntSalidasMedibles,
        promSalidaTxt: promSalidaMin >= 0 ? hora24Txt(promSalidaMin) : '—',
        metaSalida: PCP.cfg.metaSalida,
        salidasTarde: salidasTarde,
        minPerdidosPatio: minPerdidosPatio,
        descuadres: descuadresFlota
      },
      suministros: {
        cisternas: crucesCisternas,
        cisternasSinCompra: crucesCisternas.filter(function (c) { return !c.conciliada; }).length,
        terceros: tercerosLista
      },
      energia: {
        cortesCnt: cortesCnt,
        minSinRed: minSinRed,
        plantaEncendidos: plantaEncendidos,
        minPlanta: minPlanta,
        lph: lph,
        litrosEstimados: litrosEstimadosPlanta
      },
      seguridad: {
        cercadoEventos: cercadoEventos,
        minCercadoCaido: minCercadoCaido,
        alarmasPruebas: alarmasPruebas,
        alarmasReales: alarmasReales,
        incAbiertos: incAbiertos,
        mttrMin: cntMttr ? Math.round(sumaMttr / cntMttr) : 0
      },
      guardia: {
        hist24: hist24,
        guardias: guardiasLista,
        huecos: huecos,
        umbralSilencio: umbralSilencio
      }
    };
  }

  function montarPaneAnalisis() {
    var pane = document.getElementById('pcp-pane-analisis');
    if (!pane) return;
    var hoy = hoyISO();
    var hace7 = sumarDiasISO(hoy, -6);

    pane.innerHTML =
      '<div class="card" style="margin-bottom:12px;padding:12px 14px">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:10px;flex-wrap:wrap">' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">' +
            '<div><label style="font-size:10px;color:var(--text3)">Desde</label><input type="date" class="fc" id="pcp-an-desde" value="' + hace7 + '" style="padding:5px 8px;font-size:12px"></div>' +
            '<div><label style="font-size:10px;color:var(--text3)">Hasta</label><input type="date" class="fc" id="pcp-an-hasta" value="' + hoy + '" style="padding:5px 8px;font-size:12px"></div>' +
            '<div><label style="font-size:10px;color:var(--text3)">Meta salida flota</label><input type="time" class="fc" id="pcp-an-meta" value="' + esc(PCP.cfg.metaSalida) + '" style="padding:5px 8px;font-size:12px"></div>' +
            '<div><label style="font-size:10px;color:var(--text3)">Alerta silencio (min)</label><input type="number" class="fc" id="pcp-an-sil" value="' + PCP.cfg.silencioMin + '" min="30" max="720" style="width:78px;padding:5px 8px;font-size:12px"></div>' +
            '<div><label style="font-size:10px;color:var(--text3)">Planta (L/hora)</label><input type="number" class="fc" id="pcp-an-lph" value="' + PCP.cfg.lphPlanta + '" min="0" step="0.5" style="width:74px;padding:5px 8px;font-size:12px"></div>' +
            '<button class="btn btn-g btn-sm" onclick="window.PCP_recalcularAnalisis()">🔄 Analizar y cruzar con ERP</button>' +
          '</div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
            '<button class="btn btn-g btn-sm" onclick="window.PCP_abrirModalInformes(false)">🖨️ Emitir Informe PDF / Impresión</button>' +
            '<button class="btn btn-s btn-sm" onclick="window.PCP_exportarExcelActual()" style="border-color:#10b981;color:#10b981;font-weight:800">📊 Descargar Excel Multi-Hoja</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div id="pcp-an-cuerpo"><div class="card" style="color:var(--text3)">Cargando análisis…</div></div>';
  }

  window.PCP_recalcularAnalisis = function () {
    var mEl = document.getElementById('pcp-an-meta');
    var sEl = document.getElementById('pcp-an-sil');
    var lEl = document.getElementById('pcp-an-lph');
    if (mEl && mEl.value) PCP.cfg.metaSalida = mEl.value;
    if (sEl && Number(sEl.value) >= 30) PCP.cfg.silencioMin = Number(sEl.value);
    if (lEl && Number(lEl.value) >= 0) PCP.cfg.lphPlanta = Number(lEl.value);
    guardarCfgLocal();
    cargarYRenderAnalisis();
  };

  async function cargarYRenderAnalisis() {
    var box = document.getElementById('pcp-an-cuerpo');
    if (!box) return;
    if (!(typeof DB_READY !== 'undefined' && DB_READY && typeof supabase !== 'undefined' && supabase)) {
      box.innerHTML = '<div class="card" style="color:var(--text3)">Sin conexión activa.</div>';
      return;
    }
    var desde = ((document.getElementById('pcp-an-desde') || {}).value) || sumarDiasISO(hoyISO(), -6);
    var hasta = ((document.getElementById('pcp-an-hasta') || {}).value) || hoyISO();
    if (desde > hasta) {
      box.innerHTML = '<div class="card" style="color:#ef4444">Rango de fechas inválido.</div>';
      return;
    }
    box.innerHTML = '<div class="card" style="padding:20px;text-align:center;color:var(--text3)">Cruzando registros físicos de Portería con Checklists, Taller y Compras de Combustible…</div>';
    try {
      var res = await Promise.all([
        traerFilasRango(desde, hasta),
        asegurarContextoERP(desde, hasta)
      ]);
      PCP._anFilas = res[0].filas;
      PCP._anResumen = calcularAnaliticaIntegral(PCP._anFilas, desde, hasta);
      pintarTableroAnalisis(PCP._anResumen);
    } catch (e) {
      box.innerHTML = '<div class="card" style="color:#ef4444">No se pudo generar el análisis: ' + esc(e && e.message || e) + '</div>';
    }
  }

  function pintarTableroAnalisis(A) {
    var box = document.getElementById('pcp-an-cuerpo');
    if (!box || !A) return;

    var maxH = Math.max.apply(null, A.guardia.hist24.concat([1]));
    var barras24 = A.guardia.hist24.map(function (n, h) {
      var pct = Math.round((n / maxH) * 100);
      var col = n === 0 ? '#ef4444' : (h < 6 || h >= 22 ? '#8b5cf6' : '#38bdf8');
      return '<div style="flex:1;min-width:18px;display:flex;flex-direction:column;align-items:center;gap:3px" title="' + String(h).padStart(2, '0') + ':00 — ' + n + ' registro(s)">' +
        '<div style="font-size:9px;color:var(--text3);font-family:var(--m)">' + (n || '') + '</div>' +
        '<div style="width:100%;height:56px;background:var(--bg3);border-radius:4px;display:flex;align-items:flex-end;padding:1px">' +
          '<div style="width:100%;height:' + Math.max(n ? 10 : 3, pct) + '%;background:' + col + ';border-radius:3px"></div>' +
        '</div>' +
        '<div style="font-size:9px;color:var(--text3);font-family:var(--m)">' + String(h).padStart(2, '0') + '</div>' +
      '</div>';
    }).join('');

    var htmlDescFlota = A.flota.descuadres.length
      ? A.flota.descuadres.slice(0, 12).map(function (d) {
          var col = d.severidad === 'alta' ? '#ef4444' : '#f59e0b';
          return '<div style="padding:6px 0;border-bottom:1px dashed var(--border);display:flex;justify-content:space-between;gap:8px;font-size:11.5px">' +
            '<div><b style="color:' + col + '">' + esc(d.unidad) + '</b> · ' + esc(d.tipo) + '<div style="font-size:10.5px;color:var(--text3)">' + esc(d.detalle) + '</div></div>' +
            '<div style="font-family:var(--m);font-size:11px;color:var(--text2);white-space:nowrap">' + fmtFechaCorta(d.fecha) + ' ' + esc(d.hora) + '</div>' +
          '</div>';
        }).join('')
      : '<div style="color:#10b981;font-size:12px;padding:8px 0">✓ Cero descuadres entre salidas de garita y checklists en el período.</div>';

    var htmlCisternas = A.suministros.cisternas.length
      ? A.suministros.cisternas.slice(0, 10).map(function (c) {
          return '<div style="padding:6px 0;border-bottom:1px dashed var(--border);display:flex;justify-content:space-between;gap:8px;font-size:11.5px">' +
            '<div><b>' + esc(c.proveedor) + '</b> · ' + esc(c.refGarita) +
              '<div style="font-size:10.5px;color:' + (c.conciliada ? '#10b981' : '#ef4444;font-weight:700') + '">' + (c.conciliada ? ('✓ Compra ERP: ' + esc(c.compraDetalle)) : esc(c.compraDetalle)) + '</div></div>' +
            '<div style="font-family:var(--m);font-size:11px;white-space:nowrap">' + fmtFechaCorta(c.fecha) + ' ' + esc(c.hora) + '</div>' +
          '</div>';
        }).join('')
      : '<div style="color:var(--text3);font-size:11.5px;padding:6px 0">Sin ingresos de cisternas registrados en garita en este rango.</div>';

    var htmlTerceros = A.suministros.terceros.length
      ? '<table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-top:6px">' +
          '<thead><tr style="border-bottom:1px solid var(--border);color:var(--text3);font-size:10px;text-transform:uppercase">' +
            '<th style="padding:4px;text-align:left">Empresa / Visitante</th><th style="padding:4px">Visitas</th><th style="padding:4px">Horas en sede</th><th style="padding:4px">Estado</th>' +
          '</tr></thead><tbody>' +
          A.suministros.terceros.slice(0, 8).map(function (t) {
            return '<tr style="border-bottom:1px dashed var(--border)">' +
              '<td style="padding:5px 4px;font-weight:700">' + esc(t.nombre) + '</td>' +
              '<td style="padding:5px 4px;text-align:center;font-family:var(--m)">' + t.ingresos + '</td>' +
              '<td style="padding:5px 4px;text-align:center;font-family:var(--m)">' + (t.minTotal ? fmtDuracion(t.minTotal) : '—') + '</td>' +
              '<td style="padding:5px 4px;text-align:center">' + (t.abiertos ? '<span style="color:#f59e0b;font-weight:700">En planta (' + t.abiertos + ')</span>' : '<span style="color:#10b981">Cerrado</span>') + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody></table>'
      : '';

    var htmlHuecos = A.guardia.huecos.length
      ? A.guardia.huecos.slice(0, 8).map(function (h) {
          return '<div style="padding:6px 0;border-bottom:1px dashed var(--border);display:flex;justify-content:space-between;gap:8px;font-size:11.5px">' +
            '<div><b style="color:#ef4444">⏱ ' + fmtDuracion(h.gapMin) + ' sin actividad</b>' +
              '<div style="font-size:10.5px;color:var(--text3)">Entre ' + esc(h.vigAntes) + ' y ' + esc(h.vigDespues) + '</div></div>' +
            '<div style="font-family:var(--m);font-size:11px;text-align:right">' + fmtFechaCorta(h.fechaIni) + ' ' + esc(h.horaIni) + ' → ' + esc(h.horaFin) + '</div>' +
          '</div>';
        }).join('')
      : '<div style="color:#10b981;font-size:12px;padding:6px 0">✓ Sin ventanas ciegas mayores a ' + A.guardia.umbralSilencio + ' min en el rango.</div>';

    box.innerHTML =
      // Tarjetas KPI superiores de decisión
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:10px;margin-bottom:12px">' +
        '<div class="card" style="padding:12px 14px;border-left:4px solid #f59e0b">' +
          '<div style="font-size:10.5px;color:var(--text3);font-weight:700">🚛 HORA PROM. SALIDA / PATIO</div>' +
          '<div style="font-size:20px;font-weight:900;font-family:var(--m);margin-top:3px">' + esc(A.flota.promSalidaTxt) + ' <span style="font-size:11px;color:var(--text3);font-weight:500">(meta ' + esc(A.flota.metaSalida) + ')</span></div>' +
          '<div style="font-size:11px;color:' + (A.flota.minPerdidosPatio > 0 ? '#f59e0b' : '#10b981') + ';margin-top:3px">' + fmtDuracion(A.flota.minPerdidosPatio) + ' camión perdidas · ' + A.flota.descuadres.length + ' descuadre(s)</div>' +
        '</div>' +
        '<div class="card" style="padding:12px 14px;border-left:4px solid #06b6d4">' +
          '<div style="font-size:10.5px;color:var(--text3);font-weight:700">⛽ CISTERNAS VS. COMPRAS ERP</div>' +
          '<div style="font-size:20px;font-weight:900;font-family:var(--m);margin-top:3px">' + A.suministros.cisternas.length + ' <span style="font-size:11px;color:var(--text3);font-weight:500">ingreso(s)</span></div>' +
          '<div style="font-size:11px;color:' + (A.suministros.cisternasSinCompra ? '#ef4444;font-weight:700' : '#10b981') + ';margin-top:3px">' + (A.suministros.cisternasSinCompra ? (A.suministros.cisternasSinCompra + ' sin factura/compra en ERP') : '100% conciliadas con ERP') + '</div>' +
        '</div>' +
        '<div class="card" style="padding:12px 14px;border-left:4px solid #eab308">' +
          '<div style="font-size:10.5px;color:var(--text3);font-weight:700">⚡ CORTES Y USO DE PLANTAS</div>' +
          '<div style="font-size:20px;font-weight:900;font-family:var(--m);margin-top:3px">' + fmtDuracion(A.energia.minSinRed) + ' <span style="font-size:11px;color:var(--text3);font-weight:500">(' + A.energia.cortesCnt + ' cortes)</span></div>' +
          '<div style="font-size:11px;color:var(--text2);margin-top:3px">Planta: ' + fmtDuracion(A.energia.minPlanta) + ' (~' + A.energia.litrosEstimados + ' L est.)</div>' +
        '</div>' +
        '<div class="card" style="padding:12px 14px;border-left:4px solid #ef4444">' +
          '<div style="font-size:10.5px;color:var(--text3);font-weight:700">🛡️ PERÍMETRO, CI Y ABIERTOS</div>' +
          '<div style="font-size:20px;font-weight:900;font-family:var(--m);margin-top:3px">' + fmtDuracion(A.seguridad.minCercadoCaido) + ' <span style="font-size:11px;color:var(--text3);font-weight:500">cercado off</span></div>' +
          '<div style="font-size:11px;color:var(--text2);margin-top:3px">CI: ' + A.seguridad.alarmasReales + ' act. / ' + A.seguridad.alarmasPruebas + ' prueb. · ' + A.seguridad.incAbiertos + ' abiertos</div>' +
        '</div>' +
      '</div>' +

      // Paneles detallados 1 y 2
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:12px;margin-bottom:12px">' +
        '<div class="card">' +
          '<div class="sh"><div class="st">1️⃣ Descuadres Flota (Garita ↔ Checklist y Taller)</div></div>' +
          '<div style="margin-top:6px">' + htmlDescFlota + '</div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="sh"><div class="st">2️⃣ Suministros / Cisternas ↔ Compras y Permanencia</div></div>' +
          '<div style="margin-top:6px">' + htmlCisternas + htmlTerceros + '</div>' +
        '</div>' +
      '</div>' +

      // Panel 5: Cobertura 24h y Guardia
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:12px">' +
        '<div class="card">' +
          '<div class="sh"><div class="st">3️⃣ Distribución Horaria de Vigilancia (00h – 23h)</div></div>' +
          '<div style="display:flex;gap:3px;align-items:flex-end;margin-top:12px;overflow-x:auto;padding-bottom:4px">' + barras24 + '</div>' +
          '<table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-top:10px">' +
            '<thead><tr style="border-bottom:1px solid var(--border);color:var(--text3);font-size:10px;text-transform:uppercase">' +
              '<th style="padding:4px;text-align:left">Vigilante</th><th style="padding:4px">Días</th><th style="padding:4px">Registros</th><th style="padding:4px">Rondas</th><th style="padding:4px">Fotos</th>' +
            '</tr></thead><tbody>' +
            A.guardia.guardias.map(function (g) {
              return '<tr style="border-bottom:1px dashed var(--border)">' +
                '<td style="padding:5px 4px;font-weight:700">' + esc(g.nombre) + '</td>' +
                '<td style="padding:5px 4px;text-align:center;font-family:var(--m)">' + g.dias + '</td>' +
                '<td style="padding:5px 4px;text-align:center;font-family:var(--m)">' + g.total + '</td>' +
                '<td style="padding:5px 4px;text-align:center;font-family:var(--m)">' + g.rondas + '</td>' +
                '<td style="padding:5px 4px;text-align:center;font-family:var(--m)">' + g.fotos + '</td>' +
              '</tr>';
            }).join('') +
          '</tbody></table>' +
        '</div>' +
        '<div class="card">' +
          '<div class="sh"><div class="st">4️⃣ Huecos de Silencio en Garita (> ' + A.guardia.umbralSilencio + ' min)</div></div>' +
          '<div style="margin-top:6px">' + htmlHuecos + '</div>' +
        '</div>' +
      '</div>';
  }

  // ── CENTRO DE INFORMES PROFESIONALES (PDF IMPRIMIBLE + EXCEL MULTI-HOJA) ────
  window.PCP_abrirModalInformes = function (heredarBitacora) {
    var hoy = hoyISO();
    var dDef = heredarBitacora
      ? (((document.getElementById('pcp-f-desde') || {}).value) || hoy)
      : (((document.getElementById('pcp-an-desde') || {}).value) || sumarDiasISO(hoy, -6));
    var hDef = heredarBitacora
      ? (((document.getElementById('pcp-f-hasta') || {}).value) || hoy)
      : (((document.getElementById('pcp-an-hasta') || {}).value) || hoy);

    var catPre = heredarBitacora ? (((document.getElementById('pcp-f-cat') || {}).value) || '') : '';
    var dirPre = heredarBitacora ? (((document.getElementById('pcp-f-dir') || {}).value) || '') : '';
    var turPre = heredarBitacora ? (((document.getElementById('pcp-f-turno') || {}).value) || '') : '';
    var camPre = heredarBitacora ? (((document.getElementById('pcp-f-cam') || {}).value) || '') : '';
    var vigPre = heredarBitacora ? (((document.getElementById('pcp-f-vig') || {}).value) || '') : '';
    var estPre = heredarBitacora ? (((document.getElementById('pcp-f-est') || {}).value) || '') : '';
    var qPre   = heredarBitacora ? (((document.getElementById('pcp-f-q') || {}).value) || '') : '';
    var fotPre = heredarBitacora ? !!((document.getElementById('pcp-f-foto') || {}).checked) : false;

    var optsCat =
      '<option value="">Todas las categorías</option>' +
      '<option value="__garita__"' + (catPre === '__garita__' ? ' selected' : '') + '>Solo registros de Garita / P.C.P.</option>' +
      '<option value="__accesos__"' + (catPre === '__accesos__' ? ' selected' : '') + '>Todos los Accesos y Terceros</option>' +
      '<option value="__seguridad__"' + (catPre === '__seguridad__' ? ' selected' : '') + '>Cercado + Alarmas / Bombas CI</option>' +
      Object.keys(CATS).map(function (k) {
        return '<option value="' + k + '"' + (catPre === k ? ' selected' : '') + '>' + esc(CATS[k].lbl) + '</option>';
      }).join('');

    var optsCams = '<option value="">Todas las unidades</option>' +
      listaUnidades().map(function (c) {
        var lbl = (typeof camLabel === 'function') ? camLabel(c) : c;
        return '<option value="' + esc(c) + '"' + (camPre === c ? ' selected' : '') + '>' + esc(lbl) + '</option>';
      }).join('');

    var vigsMap = {};
    (PCP.filas || []).concat(PCP.hoyFilas || []).forEach(function (r) {
      var v = String(r.vigilante || '').trim();
      if (v) vigsMap[v] = 1;
    });
    if (vigPre) vigsMap[vigPre] = 1;
    var optsVig = '<option value="">Todos los vigilantes</option>' +
      Object.keys(vigsMap).sort().map(function (v) {
        return '<option value="' + esc(v) + '"' + (vigPre === v ? ' selected' : '') + '>' + esc(v) + '</option>';
      }).join('');

    var html =
      '<div style="font-size:12px;color:var(--text2);margin-bottom:10px">Configura los parámetros, filtros y secciones del informe corporativo antes de imprimir, guardar en PDF o exportar a Excel multi-hoja.</div>' +
      '<div class="fg"><label>Formato del Informe</label>' +
        '<select class="fc" id="pcp-rp-formato" onchange="window.PCP_ajustarChecksFormato(this.value)" style="font-weight:700">' +
          '<option value="ejecutivo">1. Informe Ejecutivo Integral para Dirección (KPIs + Cruces ERP + Matriz + Guardia)</option>' +
          '<option value="matriz">2. Matriz Ejecutiva Diaria de Control de Planta y P.C.P.</option>' +
          '<option value="flota_erp">3. Auditoría Cruzada de Flota (Garita vs. Checklist y Taller)</option>' +
          '<option value="accesos">4. Control de Accesos, Contratistas, Cisternas y Permanencia en Sede</option>' +
          '<option value="planta_ci">5. Continuidad Eléctrica, Plantas, Cercado Perimetral y Sistemas CI</option>' +
          '<option value="guardia_forense">6. Auditoría de Guardia, Huecos de Cobertura y Bitácora Cronológica</option>' +
        '</select>' +
      '</div>' +

      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px">' +
        '<div class="fg"><label>Desde</label><input type="date" class="fc" id="pcp-rp-desde" value="' + esc(dDef) + '"></div>' +
        '<div class="fg"><label>Hasta</label><input type="date" class="fc" id="pcp-rp-hasta" value="' + esc(hDef) + '"></div>' +
        '<div class="fg"><label>Orientación PDF</label>' +
          '<select class="fc" id="pcp-rp-orient">' +
            '<option value="landscape" selected>Horizontal (recomendado)</option>' +
            '<option value="portrait">Vertical</option>' +
          '</select>' +
        '</div>' +
        '<div class="fg"><label>Turno / Franja</label>' +
          '<select class="fc" id="pcp-rp-turno">' +
            '<option value=""' + (!turPre ? ' selected' : '') + '>24 horas (todos)</option>' +
            '<option value="manana"' + (turPre === 'manana' ? ' selected' : '') + '>Mañana (06:00–13:59)</option>' +
            '<option value="tarde"' + (turPre === 'tarde' ? ' selected' : '') + '>Tarde (14:00–21:59)</option>' +
            '<option value="noche"' + (turPre === 'noche' ? ' selected' : '') + '>Noche/Madrug. (22:00–05:59)</option>' +
          '</select>' +
        '</div>' +
      '</div>' +

      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px">' +
        '<div class="fg"><label>Categoría</label><select class="fc" id="pcp-rp-cat">' + optsCat + '</select></div>' +
        '<div class="fg"><label>Movimiento / Nivel</label>' +
          '<select class="fc" id="pcp-rp-dir">' +
            '<option value=""' + (!dirPre ? ' selected' : '') + '>Todos</option>' +
            '<option value="ingreso"' + (dirPre === 'ingreso' ? ' selected' : '') + '>Solo Ingresos</option>' +
            '<option value="salida"' + (dirPre === 'salida' ? ' selected' : '') + '>Solo Salidas</option>' +
            '<option value="taller"' + (dirPre === 'taller' ? ' selected' : '') + '>Enviados a Taller</option>' +
            '<option value="critico"' + (dirPre === 'critico' ? ' selected' : '') + '>Urgentes / Críticos</option>' +
            '<option value="alerta_erp"' + (dirPre === 'alerta_erp' ? ' selected' : '') + '>Con descuadre ERP</option>' +
          '</select>' +
        '</div>' +
        '<div class="fg"><label>Unidad</label><select class="fc" id="pcp-rp-cam">' + optsCams + '</select></div>' +
        '<div class="fg"><label>Vigilante</label><select class="fc" id="pcp-rp-vig">' + optsVig + '</select></div>' +
      '</div>' +

      '<div style="display:grid;grid-template-columns:2fr 1fr 1fr 1fr;gap:8px">' +
        '<div class="fg"><label>Filtro de texto / empresa / placa</label><input class="fc" id="pcp-rp-q" value="' + esc(qPre) + '" placeholder="Opcional: proveedor, placa, palabra..."></div>' +
        '<div class="fg"><label>Estado</label>' +
          '<select class="fc" id="pcp-rp-est">' +
            '<option value=""' + (!estPre ? ' selected' : '') + '>Todos</option>' +
            '<option value="abiertos"' + (estPre === 'abiertos' ? ' selected' : '') + '>Abiertos</option>' +
            '<option value="cerrados"' + (estPre === 'cerrados' ? ' selected' : '') + '>Cerrados</option>' +
          '</select>' +
        '</div>' +
        '<div class="fg"><label>Meta salida</label><input type="time" class="fc" id="pcp-rp-meta" value="' + esc(PCP.cfg.metaSalida) + '"></div>' +
        '<div class="fg"><label>Silencio (min)</label><input type="number" class="fc" id="pcp-rp-sil" value="' + PCP.cfg.silencioMin + '" min="30"></div>' +
      '</div>' +

      '<div style="background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin-bottom:12px">' +
        '<div style="font-size:11px;font-weight:800;color:var(--text2);margin-bottom:6px;text-transform:uppercase">Secciones a incluir en el documento</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:6px;font-size:12px">' +
          '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0"><input type="checkbox" id="pcp-rc-kpis" checked> Tarjetas KPI y gráfico horario 24h</label>' +
          '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0"><input type="checkbox" id="pcp-rc-erp" checked> Descuadres con ERP (Checklist / Compras)</label>' +
          '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0"><input type="checkbox" id="pcp-rc-matriz" checked> Matriz Ejecutiva Diaria P.C.P.</label>' +
          '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0"><input type="checkbox" id="pcp-rc-terceros" checked> Permanencia de Contratistas / Visitas</label>' +
          '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0"><input type="checkbox" id="pcp-rc-guardia" checked> Cobertura de Vigilantes y Silencios</label>' +
          '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0"><input type="checkbox" id="pcp-rc-detalle" checked> Bitácora Cronológica Detallada</label>' +
          '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0"><input type="checkbox" id="pcp-rc-fotos"' + (fotPre ? ' checked' : '') + '> Anexo Fotográfico Firmado (hasta 24)</label>' +
          '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0"><input type="checkbox" id="pcp-rc-firmas" checked> Bloque de 3 Firmas Institucionales</label>' +
          '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0"><input type="checkbox" id="pcp-rp-solofoto"' + (fotPre ? ' checked' : '') + '> Filtrar solo registros con foto</label>' +
        '</div>' +
      '</div>' +

      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button class="btn btn-g" style="flex:1;padding:12px;font-size:13.5px;font-weight:800" onclick="window.PCP_emitirInformePDF()">🖨️ Generar Informe Imprimible / PDF</button>' +
        '<button class="btn btn-s" style="flex:1;padding:12px;font-size:13.5px;font-weight:800;border-color:#10b981;color:#10b981" onclick="window.PCP_emitirInformeExcel()">📊 Descargar Excel Multi-Hoja (.xlsx)</button>' +
      '</div>';

    openModal('🖨️ Centro de Informes Ejecutivos de Portería y Control de Planta', html, { maxWidth: '780px' });
    try {
      var mb = document.querySelector('#modal .mbox');
      if (mb) mb.style.maxWidth = '780px';
    } catch (e) {}
  };

  window.PCP_ajustarChecksFormato = function (fmt) {
    var set = function (id, v) { var el = document.getElementById(id); if (el) el.checked = v; };
    var cEl = document.getElementById('pcp-rp-cat');
    if (fmt === 'ejecutivo') {
      set('pcp-rc-kpis', true); set('pcp-rc-erp', true); set('pcp-rc-matriz', true);
      set('pcp-rc-terceros', true); set('pcp-rc-guardia', true); set('pcp-rc-detalle', false);
    } else if (fmt === 'matriz') {
      set('pcp-rc-kpis', true); set('pcp-rc-erp', false); set('pcp-rc-matriz', true);
      set('pcp-rc-terceros', false); set('pcp-rc-guardia', false); set('pcp-rc-detalle', false);
    } else if (fmt === 'flota_erp') {
      if (cEl) cEl.value = 'flota';
      set('pcp-rc-kpis', true); set('pcp-rc-erp', true); set('pcp-rc-matriz', false);
      set('pcp-rc-terceros', false); set('pcp-rc-guardia', false); set('pcp-rc-detalle', true);
    } else if (fmt === 'accesos') {
      if (cEl) cEl.value = '__accesos__';
      set('pcp-rc-kpis', true); set('pcp-rc-erp', true); set('pcp-rc-matriz', false);
      set('pcp-rc-terceros', true); set('pcp-rc-guardia', false); set('pcp-rc-detalle', true);
    } else if (fmt === 'planta_ci') {
      set('pcp-rc-kpis', true); set('pcp-rc-erp', false); set('pcp-rc-matriz', true);
      set('pcp-rc-terceros', false); set('pcp-rc-guardia', false); set('pcp-rc-detalle', true);
    } else if (fmt === 'guardia_forense') {
      set('pcp-rc-kpis', true); set('pcp-rc-erp', false); set('pcp-rc-matriz', false);
      set('pcp-rc-terceros', false); set('pcp-rc-guardia', true); set('pcp-rc-detalle', true);
    }
  };

  function leerParametrosModalInforme() {
    var val = function (id, def) { var el = document.getElementById(id); return el ? el.value : (def || ''); };
    var chk = function (id) { var el = document.getElementById(id); return !!(el && el.checked); };
    var meta = val('pcp-rp-meta', PCP.cfg.metaSalida);
    var sil = Number(val('pcp-rp-sil', PCP.cfg.silencioMin)) || 120;
    PCP.cfg.metaSalida = meta;
    PCP.cfg.silencioMin = Math.max(30, sil);
    guardarCfgLocal();

    return {
      formato: val('pcp-rp-formato', 'ejecutivo'),
      desde: val('pcp-rp-desde', hoyISO()),
      hasta: val('pcp-rp-hasta', hoyISO()),
      orient: val('pcp-rp-orient', 'landscape'),
      turno: val('pcp-rp-turno', ''),
      cat: val('pcp-rp-cat', ''),
      dir: val('pcp-rp-dir', ''),
      cam: String(val('pcp-rp-cam', '')).trim().toUpperCase(),
      vig: val('pcp-rp-vig', ''),
      q: String(val('pcp-rp-q', '')).trim().toLowerCase(),
      est: val('pcp-rp-est', ''),
      soloFoto: chk('pcp-rp-solofoto'),
      incKpis: chk('pcp-rc-kpis'),
      incErp: chk('pcp-rc-erp'),
      incMatriz: chk('pcp-rc-matriz'),
      incTerceros: chk('pcp-rc-terceros'),
      incGuardia: chk('pcp-rc-guardia'),
      incDetalle: chk('pcp-rc-detalle'),
      incFotos: chk('pcp-rc-fotos'),
      incFirmas: chk('pcp-rc-firmas')
    };
  }

  function filtrarPorParamsInforme(filas, P) {
    return (filas || []).filter(function (r) {
      if (P.formato === 'planta_ci' && !P.cat && ['energia', 'perimetro', 'alarma_ci'].indexOf(r._cat) < 0) return false;
      if (P.cat === '__garita__' && r.tipo === 'incidencia') return false;
      else if (P.cat === '__accesos__' && ['personal', 'visita', 'contratista', 'cisterna'].indexOf(r._cat) < 0) return false;
      else if (P.cat === '__seguridad__' && ['perimetro', 'alarma_ci'].indexOf(r._cat) < 0) return false;
      else if (P.cat && P.cat.indexOf('__') !== 0 && r._cat !== P.cat) return false;

      if (P.dir === 'ingreso' && r._dir !== 'ingreso') return false;
      else if (P.dir === 'salida' && r._dir !== 'salida') return false;
      else if (P.dir === 'taller' && r._dir !== 'taller') return false;
      else if (P.dir === 'critico' && !r._crit) return false;
      else if (P.dir === 'alerta_erp' && !r.alerta_erp) return false;

      if (P.turno && r._turno !== P.turno) return false;
      if (P.cam && String(r._unidad || r.nombre || '').trim().toUpperCase() !== P.cam) return false;
      if (P.vig && String(r.vigilante || '').trim() !== P.vig) return false;

      var ab = !!r.ciclo_abierto || r._estadoGest === 'abierta';
      if (P.est === 'abiertos' && !ab) return false;
      if (P.est === 'cerrados' && ab) return false;
      if (P.soloFoto && !r.foto_url) return false;

      if (P.q) {
        var blob = [r.nombre, r.detalle, r.subtipo, r.vigilante, r.empresa_ext, r.placa_ext, r.ref_doc, r._catInfo.lbl, r.alerta_erp].join(' ').toLowerCase();
        if (blob.indexOf(P.q) < 0) return false;
      }
      return true;
    });
  }

  var TITULOS_FORMATO = {
    ejecutivo: 'INFORME EJECUTIVO INTEGRAL DE PORTERÍA, CONTROL DE PLANTA Y CRUCES ERP',
    matriz: 'MATRIZ EJECUTIVA DIARIA DE SEGURIDAD FÍSICA Y CONTROL DE PLANTA (P.C.P.)',
    flota_erp: 'AUDITORÍA CRUZADA DE MOVIMIENTO DE FLOTA (PORTÓN VS. CHECKLIST Y TALLER)',
    accesos: 'INFORME DE CONTROL DE ACCESOS, CONTRATISTAS, CISTERNAS Y PERMANENCIA',
    planta_ci: 'INFORME DE CONTINUIDAD ELÉCTRICA, PLANTAS, CERCADO PERIMETRAL Y SISTEMAS CI',
    guardia_forense: 'AUDITORÍA DE COBERTURA DE GUARDIA, RONDAS Y BITÁCORA CRONOLÓGICA'
  };

  window.PCP_emitirInformePDF = async function () {
    var P = leerParametrosModalInforme();
    if (P.desde > P.hasta) { alert('La fecha Desde no puede ser posterior a Hasta.'); return; }

    // Abrir ventana síncronamente para evitar bloqueo de popups en navegadores
    var w = window.open('', '_blank');
    if (!w) { alert('Permite las ventanas emergentes en tu navegador para generar el informe.'); return; }
    w.document.write('<html><head><meta charset="UTF-8"><title>Generando Informe...</title></head><body style="font-family:Arial,sans-serif;padding:40px;color:#1e3a5f"><h3>Preparando informe corporativo y cruzando datos con el ERP…</h3></body></html>');

    try {
      var res = await Promise.all([
        traerFilasRango(P.desde, P.hasta),
        asegurarContextoERP(P.desde, P.hasta)
      ]);
      var todas = res[0].filas;
      var filtradas = filtrarPorParamsInforme(todas, P);
      var A = calcularAnaliticaIntegral(filtradas, P.desde, P.hasta);

      // Firmar imágenes adjuntas si se solicitó anexo fotográfico
      var fotosFirmadas = [];
      if (P.incFotos && typeof supabase !== 'undefined' && supabase) {
        var conFoto = filtradas.filter(function (x) { return !!x.foto_url; }).slice(0, 24);
        await Promise.all(conFoto.map(function (r) {
          var ruta = String(r.foto_url || '');
          if (/^https?:/i.test(ruta)) {
            fotosFirmadas.push({ r: r, url: ruta });
            return Promise.resolve();
          }
          return supabase.storage.from('insumos').createSignedUrl(ruta, 900).then(function (sr) {
            if (sr && !sr.error && sr.data && sr.data.signedUrl) {
              fotosFirmadas.push({ r: r, url: sr.data.signedUrl });
            }
          }).catch(function () {});
        }));
      }

      var empNom = (typeof brandNomUp === 'function') ? brandNomUp() : 'EMPRESA';
      var empRif = (typeof brandRif === 'function') ? brandRif() : '';
      var empCon = (typeof brandContrato === 'function') ? brandContrato() : '';
      var logoHtml = (typeof LOGO_SVG !== 'undefined' && LOGO_SVG)
        ? '<img src="' + LOGO_SVG + '" style="max-height:54px;max-width:150px;object-fit:contain" alt="Logo">'
        : '';

      var filtrosActivos = [
        'Período: ' + fmtFechaCorta(P.desde) + ' al ' + fmtFechaCorta(P.hasta),
        P.turno ? ('Turno: ' + P.turno.toUpperCase()) : 'Horario: 24 horas',
        P.cat ? ('Categoría: ' + (CATS[P.cat] ? CATS[P.cat].lbl : P.cat)) : 'Categorías: Todas',
        P.cam ? ('Unidad: ' + P.cam) : '',
        P.vig ? ('Vigilante: ' + P.vig) : '',
        P.dir ? ('Filtro: ' + P.dir) : '',
        P.est ? ('Estado: ' + P.est) : '',
        P.q ? ('Búsqueda: "' + P.q + '"') : '',
        'Meta despacho: ' + (PCP.cfg.metaSalida || '07:30')
      ].filter(Boolean);

      var secKpisHtml = '';
      if (P.incKpis) {
        var max24 = Math.max.apply(null, A.guardia.hist24.concat([1]));
        var cols24 = A.guardia.hist24.map(function (n, hh) {
          var hPx = Math.max(2, Math.round((n / max24) * 44));
          var cBar = n === 0 ? '#dc2626' : '#1e3a5f';
          return '<td style="vertical-align:bottom;text-align:center;padding:0 1px;border:none;background:#fff">' +
            '<div style="font-size:8px;color:#475569">' + (n || '') + '</div>' +
            '<div style="height:' + hPx + 'px;background:' + cBar + ';margin:0 auto;width:12px;border-radius:2px 2px 0 0"></div>' +
            '<div style="font-size:8px;color:#64748b;border-top:1px solid #cbd5e1;padding-top:1px">' + String(hh).padStart(2, '0') + '</div>' +
          '</td>';
        }).join('');

        secKpisHtml =
          '<div class="sec-title">1. Indicadores Ejecutivos y Distribución Horaria</div>' +
          '<div class="kpi-grid">' +
            '<div class="kpi-box"><div class="kpi-lbl">Eventos Auditados</div><div class="kpi-val">' + filtradas.length + '</div><div class="kpi-sub">Total rango: ' + todas.length + '</div></div>' +
            '<div class="kpi-box"><div class="kpi-lbl">Hora Prom. Despacho</div><div class="kpi-val">' + esc(A.flota.promSalidaTxt) + '</div><div class="kpi-sub">Meta ' + esc(A.flota.metaSalida) + ' · Perdido: ' + fmtDuracion(A.flota.minPerdidosPatio) + '</div></div>' +
            '<div class="kpi-box"><div class="kpi-lbl">Descuadres Flota / ERP</div><div class="kpi-val" style="color:' + (A.flota.descuadres.length ? '#b91c1c' : '#15803d') + '">' + A.flota.descuadres.length + '</div><div class="kpi-sub">Cisternas s/compra: ' + A.suministros.cisternasSinCompra + '</div></div>' +
            '<div class="kpi-box"><div class="kpi-lbl">Cortes y Uso de Planta</div><div class="kpi-val">' + fmtDuracion(A.energia.minSinRed) + '</div><div class="kpi-sub">' + A.energia.cortesCnt + ' cortes · Planta: ' + fmtDuracion(A.energia.minPlanta) + ' (~' + A.energia.litrosEstimados + ' L)</div></div>' +
            '<div class="kpi-box"><div class="kpi-lbl">Cercado Off / Alarmas CI</div><div class="kpi-val">' + fmtDuracion(A.seguridad.minCercadoCaido) + '</div><div class="kpi-sub">CI act.: ' + A.seguridad.alarmasReales + ' · Pruebas: ' + A.seguridad.alarmasPruebas + '</div></div>' +
            '<div class="kpi-box"><div class="kpi-lbl">Huecos de Silencio Garita</div><div class="kpi-val" style="color:' + (A.guardia.huecos.length ? '#b91c1c' : '#15803d') + '">' + A.guardia.huecos.length + '</div><div class="kpi-sub">Umbral > ' + A.guardia.umbralSilencio + ' min · Abiertos: ' + A.seguridad.incAbiertos + '</div></div>' +
          '</div>' +
          '<div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px 10px;margin-top:8px">' +
            '<div style="font-size:10px;font-weight:700;color:#1e3a5f;margin-bottom:4px">COBERTURA HORARIA DE REGISTROS EN GARITA (00:00 A 23:59)</div>' +
            '<table style="width:100%;border-collapse:collapse;margin:0"><tr>' + cols24 + '</tr></table>' +
          '</div>';
      }

      var secMatrizHtml = '';
      if (P.incMatriz) {
        var dias = construirMatrizDiaria(filtradas);
        secMatrizHtml =
          '<div class="sec-title">Matriz Ejecutiva Diaria de Control de Planta (P.C.P.)</div>' +
          '<table><thead><tr>' +
            '<th>Fecha</th><th>Novedades (Inicio–Fin)</th><th>Flota (Sal/Ent)</th><th>Accesos</th>' +
            '<th>Cercado Eléctrico</th><th>Alarmas / Bombas CI</th><th>Energía / Plantas</th><th>Rondas</th><th>Síntesis Operativa del Día</th>' +
          '</tr></thead><tbody>' +
          (dias.map(function (d) {
            var stCi = d.alarmas.length ? ' style="background:#fef08a;font-weight:700;color:#854d0e"' : '';
            var stCe = d.cercado.length ? ' style="background:#f3e8ff;font-weight:700;color:#5b21b6"' : '';
            var stEn = d.cortes ? ' style="background:#ffedd5;font-weight:700;color:#9a3412"' : '';
            return '<tr>' +
              '<td style="white-space:nowrap;font-weight:700">' + fmtFechaCorta(d.fecha) + '</td>' +
              '<td style="white-space:nowrap"><b>' + d.total + '</b> (' + esc(d.hFirst || '--') + ' a ' + esc(d.hLast || '--') + ')</td>' +
              '<td style="white-space:nowrap">' + d.flotaSal + ' sal. / ' + d.flotaEnt + ' ent.</td>' +
              '<td style="text-align:center">' + (d.accesos + d.cisternas) + '</td>' +
              '<td' + stCe + '>' + (d.cercado.length ? esc(d.cercado.join(' | ')) : 'Operativo normal') + '</td>' +
              '<td' + stCi + '>' + (d.alarmas.length ? esc(d.alarmas.join(' | ')) : 'Sin activaciones') + '</td>' +
              '<td' + stEn + '>' + (d.cortes ? (d.cortes + ' evento(s)' + (d.minEnergia ? ' · ' + fmtDuracion(d.minEnergia) : '')) : 'Servicio continuo') + '</td>' +
              '<td style="text-align:center">' + d.rondas + '</td>' +
              '<td>' + esc(d.sintesis) + '</td>' +
            '</tr>';
          }).join('') || '<tr><td colspan="9" style="text-align:center">Sin registros en el período</td></tr>') +
          '</tbody></table>';
      }

      var secErpHtml = '';
      if (P.incErp) {
        var filasErp = A.flota.descuadres.map(function (d) {
          return '<tr><td style="white-space:nowrap">' + fmtFechaCorta(d.fecha) + ' ' + esc(d.hora) + '</td><td><b>' + esc(d.unidad) + '</b></td><td style="color:#b91c1c;font-weight:700">' + esc(d.tipo) + '</td><td>' + esc(d.detalle) + '</td></tr>';
        });
        A.suministros.cisternas.forEach(function (c) {
          filasErp.push('<tr><td style="white-space:nowrap">' + fmtFechaCorta(c.fecha) + ' ' + esc(c.hora) + '</td><td><b>' + esc(c.proveedor) + '</b></td><td style="color:' + (c.conciliada ? '#15803d' : '#b91c1c;font-weight:700') + '">' + (c.conciliada ? 'Cisterna conciliada con Compra ERP' : 'Cisterna en garita SIN Compra en ERP') + '</td><td>Garita: ' + esc(c.refGarita) + ' · ERP: ' + esc(c.compraDetalle) + '</td></tr>');
        });
        secErpHtml =
          '<div class="sec-title">Auditoría Cruzada Portería ↔ ERP (Checklists, Taller y Compras de Combustible)</div>' +
          '<table><thead><tr><th>Fecha / Hora</th><th>Unidad / Proveedor</th><th>Hallazgo de Auditoría</th><th>Evidencia Cruzada</th></tr></thead><tbody>' +
          (filasErp.join('') || '<tr><td colspan="4" style="color:#15803d;font-weight:700">✓ Conciliación 100% conforme: todas las salidas cuentan con checklist y los suministros coinciden con el ERP.</td></tr>') +
          '</tbody></table>';
      }

      var secTercerosHtml = '';
      if (P.incTerceros && A.suministros.terceros.length) {
        secTercerosHtml =
          '<div class="sec-title">Control de Permanencia de Proveedores, Contratistas y Visitantes</div>' +
          '<table><thead><tr><th>Empresa / Visitante</th><th>Clasificación</th><th>Ingresos</th><th>Tiempo Total en Planta</th><th>Promedio por Visita</th><th>Estado Actual</th></tr></thead><tbody>' +
          A.suministros.terceros.slice(0, 40).map(function (t) {
            var prom = t.conDuracion ? fmtDuracion(Math.round(t.minTotal / t.conDuracion)) : '—';
            return '<tr><td><b>' + esc(t.nombre) + '</b></td><td>' + esc(t.cat) + '</td><td style="text-align:center">' + t.ingresos + '</td><td style="text-align:center">' + (t.minTotal ? fmtDuracion(t.minTotal) : '—') + '</td><td style="text-align:center">' + prom + '</td><td>' + (t.abiertos ? '<b style="color:#b45309">En planta (' + t.abiertos + ')</b>' : 'Cerrado') + '</td></tr>';
          }).join('') +
          '</tbody></table>';
      }

      var secGuardiaHtml = '';
      if (P.incGuardia) {
        secGuardiaHtml =
          '<div class="sec-title">Desempeño de Guardia y Ventanas sin Actividad (> ' + A.guardia.umbralSilencio + ' min)</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">' +
            '<div><table><thead><tr><th>Personal Vigilancia</th><th>Días</th><th>Registros</th><th>Rondas</th><th>Fotos</th></tr></thead><tbody>' +
              (A.guardia.guardias.map(function (g) {
                return '<tr><td><b>' + esc(g.nombre) + '</b></td><td style="text-align:center">' + g.dias + '</td><td style="text-align:center">' + g.total + '</td><td style="text-align:center">' + g.rondas + '</td><td style="text-align:center">' + g.fotos + '</td></tr>';
              }).join('') || '<tr><td colspan="5">Sin registros de vigilancia</td></tr>') +
            '</tbody></table></div>' +
            '<div><table><thead><tr><th>Inicio Silencio</th><th>Fin Silencio</th><th>Duración</th><th>Guardia en Turno</th></tr></thead><tbody>' +
              (A.guardia.huecos.slice(0, 20).map(function (h) {
                return '<tr><td>' + fmtFechaCorta(h.fechaIni) + ' ' + esc(h.horaIni) + '</td><td>' + fmtFechaCorta(h.fechaFin) + ' ' + esc(h.horaFin) + '</td><td style="color:#b91c1c;font-weight:700">' + fmtDuracion(h.gapMin) + '</td><td>' + esc(h.vigAntes) + (h.vigDespues !== h.vigAntes ? (' → ' + esc(h.vigDespues)) : '') + '</td></tr>';
              }).join('') || '<tr><td colspan="4" style="color:#15803d;font-weight:700">✓ Cobertura continua sin huecos mayores al umbral.</td></tr>') +
            '</tbody></table></div>' +
          '</div>';
      }

      var secDetalleHtml = '';
      if (P.incDetalle) {
        var maxDet = filtradas.slice(0, 1500);
        secDetalleHtml =
          '<div class="sec-title">Bitácora Cronológica Detallada (' + maxDet.length + (filtradas.length > maxDet.length ? ' de ' + filtradas.length : '') + ' registros)</div>' +
          '<table><thead><tr><th>Fecha</th><th>Hora</th><th>Categoría</th><th>Unidad / Persona / Evento</th><th>Empresa / Placa / Ref</th><th>Estado / Nivel</th><th>Detalle y Resolución</th><th>Registró</th></tr></thead><tbody>' +
          (maxDet.map(function (r) {
            var ext = [r.empresa_ext, r.placa_ext ? ('Placa ' + r.placa_ext) : '', r.ref_doc ? ('Ref ' + r.ref_doc) : '', r.duracion_min ? fmtDuracion(r.duracion_min) : ''].filter(Boolean).join(' · ');
            var detFull = [r.detalle, r.alerta_erp ? ('[ALERTA ERP: ' + r.alerta_erp + ']') : '', r.resuelto_nota ? ('[ATENDIDO: ' + r.resuelto_nota + ']') : ''].filter(Boolean).join(' ');
            return '<tr>' +
              '<td style="white-space:nowrap">' + fmtFechaCorta(r.fecha) + '</td>' +
              '<td style="white-space:nowrap">' + esc(r.hora || r._hora24) + (r.hora_fin ? ('–' + esc(r.hora_fin)) : '') + '</td>' +
              '<td>' + esc(r._catInfo.lbl) + '</td>' +
              '<td><b>' + esc(r.nombre || '—') + '</b></td>' +
              '<td>' + esc(ext || '—') + '</td>' +
              '<td>' + esc(r.subtipo || '—') + '</td>' +
              '<td>' + esc(detFull || '—') + '</td>' +
              '<td>' + esc(r.vigilante || '—') + '</td>' +
            '</tr>';
          }).join('') || '<tr><td colspan="8" style="text-align:center">Sin registros</td></tr>') +
          '</tbody></table>';
      }

      var secFotosHtml = '';
      if (P.incFotos && fotosFirmadas.length) {
        secFotosHtml =
          '<div class="sec-title" style="page-break-before:auto">Anexo de Evidencia Fotográfica (' + fotosFirmadas.length + ')</div>' +
          '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:8px">' +
          fotosFirmadas.map(function (f) {
            return '<div style="border:1px solid #cbd5e1;border-radius:6px;padding:6px;page-break-inside:avoid">' +
              '<img src="' + esc(f.url) + '" style="width:100%;height:150px;object-fit:cover;border-radius:4px;background:#f1f5f9">' +
              '<div style="font-size:10px;font-weight:700;margin-top:4px">' + fmtFechaCorta(f.r.fecha) + ' ' + esc(f.r.hora || '') + ' · ' + esc(f.r.nombre || '') + '</div>' +
              '<div style="font-size:9.5px;color:#475569">' + esc((f.r.detalle || '').slice(0, 90)) + '</div>' +
            '</div>';
          }).join('') +
          '</div>';
      }

      var secFirmasHtml = P.incFirmas
        ? '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:28px;margin-top:34px;page-break-inside:avoid;text-align:center">' +
            '<div style="border-top:1px solid #334155;padding-top:6px;font-size:10.5px"><b>Elaborado / Revisado P.C.P.</b><br><span style="color:#64748b">Coordinación de Seguridad Física</span></div>' +
            '<div style="border-top:1px solid #334155;padding-top:6px;font-size:10.5px"><b>Conformidad Operaciones / Flota</b><br><span style="color:#64748b">Jefatura de Operaciones y Taller</span></div>' +
            '<div style="border-top:1px solid #334155;padding-top:6px;font-size:10.5px"><b>Aprobado Dirección General</b><br><span style="color:#64748b">' + esc(empNom) + '</span></div>' +
          '</div>'
        : '';

      var docHtml =
        '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>' + esc(TITULOS_FORMATO[P.formato] || 'Informe Portería') + '</title>' +
        '<style>' +
          '@page{size:' + (P.orient === 'portrait' ? 'letter portrait' : 'letter landscape') + ';margin:12mm}' +
          'body{font-family:"Segoe UI",Arial,sans-serif;color:#0f172a;background:#fff;margin:0;padding:16px;font-size:10.5px}' +
          '.top-bar{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #1e3a5f;padding-bottom:10px;margin-bottom:10px}' +
          '.emp-nom{font-size:18px;font-weight:900;color:#1e3a5f;letter-spacing:.3px}' +
          '.rpt-tit{font-size:13px;font-weight:800;color:#0f172a;margin-top:3px}' +
          '.param-strip{background:#f1f5f9;border:1px solid #cbd5e1;border-radius:6px;padding:6px 10px;font-size:9.8px;color:#334155;margin-bottom:10px}' +
          '.sec-title{font-size:11.5px;font-weight:800;color:#fff;background:#1e3a5f;padding:5px 10px;border-radius:4px;margin:14px 0 6px;text-transform:uppercase;letter-spacing:.4px}' +
          '.kpi-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}' +
          '.kpi-box{border:1px solid #cbd5e1;border-left:4px solid #1e3a5f;border-radius:6px;padding:7px 9px;background:#f8fafc}' +
          '.kpi-lbl{font-size:9px;font-weight:700;color:#475569;text-transform:uppercase}' +
          '.kpi-val{font-size:16px;font-weight:900;color:#0f172a;margin:2px 0}' +
          '.kpi-sub{font-size:8.8px;color:#64748b}' +
          'table{width:100%;border-collapse:collapse;margin-bottom:8px}' +
          'thead{display:table-header-group}' +
          'tr{page-break-inside:avoid}' +
          'th{background:#e2e8f0;color:#0f172a;font-weight:800;padding:5px 6px;border:1px solid #cbd5e1;text-align:left;font-size:9.5px;text-transform:uppercase}' +
          'td{padding:4.5px 6px;border:1px solid #cbd5e1;font-size:9.8px;vertical-align:top}' +
          'tbody tr:nth-child(even) td{background:#f8fafc}' +
          '.no-print{margin-bottom:12px;display:flex;gap:8px}' +
          '@media print{.no-print{display:none!important}body{padding:0}}' +
        '</style></head><body>' +
        '<div class="no-print">' +
          '<button onclick="window.print()" style="background:#1e3a5f;color:#fff;border:none;padding:8px 16px;border-radius:6px;font-weight:700;cursor:pointer">🖨️ Imprimir / Guardar como PDF</button>' +
          '<button onclick="window.close()" style="background:#e2e8f0;color:#0f172a;border:none;padding:8px 14px;border-radius:6px;cursor:pointer">Cerrar</button>' +
        '</div>' +
        '<div class="top-bar">' +
          '<div style="display:flex;align-items:center;gap:14px">' + logoHtml +
            '<div>' +
              '<div class="emp-nom">' + esc(empNom) + '</div>' +
              '<div style="font-size:10px;color:#475569">' + (empRif ? ('RIF: ' + esc(empRif)) : '') + (empCon ? (' · ' + esc(empCon)) : '') + '</div>' +
              '<div class="rpt-tit">' + esc(TITULOS_FORMATO[P.formato] || TITULOS_FORMATO.ejecutivo) + '</div>' +
            '</div>' +
          '</div>' +
          '<div style="text-align:right;font-size:9.8px;color:#475569">' +
            '<div><b>Fecha emisión:</b> ' + fmtFechaCorta(hoyISO()) + ' ' + esc(horaActualTxt()) + '</div>' +
            '<div><b>Emitido por:</b> ' + esc(usuarioActual()) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="param-strip"><b>Parámetros aplicados:</b> ' + esc(filtrosActivos.join('  |  ')) + '</div>' +
        secKpisHtml + secMatrizHtml + secErpHtml + secTercerosHtml + secGuardiaHtml + secDetalleHtml + secFotosHtml + secFirmasHtml +
        '</body></html>';

      w.document.open();
      w.document.write(docHtml);
      w.document.close();
      closeModal();
    } catch (e) {
      w.close();
      alert('No se pudo generar el informe: ' + (e && e.message || e));
    }
  };

  async function exportarExcelConParametros(P) {
    if (typeof _xlNuevo !== 'function' || typeof _xlAgregar !== 'function' || typeof _xlGuardar !== 'function') {
      alert('El motor corporativo de Excel no está cargado en esta vista.'); return;
    }
    var res = await Promise.all([
      traerFilasRango(P.desde, P.hasta),
      asegurarContextoERP(P.desde, P.hasta)
    ]);
    var filtradas = filtrarPorParamsInforme(res[0].filas, P);
    var A = calcularAnaliticaIntegral(filtradas, P.desde, P.hasta);
    var dias = construirMatrizDiaria(filtradas);

    var wb = _xlNuevo();

    _xlAgregar(wb, [
      { Indicador: 'Período auditado', Valor: fmtFechaCorta(P.desde) + ' al ' + fmtFechaCorta(P.hasta), Detalle: 'Emitido por ' + usuarioActual() },
      { Indicador: 'Total eventos filtrados', Valor: filtradas.length, Detalle: 'Total en rango sin filtro: ' + res[0].filas.length },
      { Indicador: 'Hora promedio despacho flota', Valor: A.flota.promSalidaTxt, Detalle: 'Meta: ' + A.flota.metaSalida + ' · Salidas tarde: ' + A.flota.salidasTarde },
      { Indicador: 'Tiempo perdido en patio', Valor: fmtDuracion(A.flota.minPerdidosPatio), Detalle: A.flota.minPerdidosPatio + ' minutos acumulados' },
      { Indicador: 'Descuadres Flota (Garita vs Checklist/Taller)', Valor: A.flota.descuadres.length, Detalle: 'Salidas sin checklist o sin paso por garita' },
      { Indicador: 'Cisternas sin compra en Combustible ERP', Valor: A.suministros.cisternasSinCompra, Detalle: 'De ' + A.suministros.cisternas.length + ' ingresos en garita' },
      { Indicador: 'Cortes eléctricos comerciales', Valor: A.energia.cortesCnt, Detalle: 'Tiempo sin red: ' + fmtDuracion(A.energia.minSinRed) },
      { Indicador: 'Operación de Planta Eléctrica', Valor: fmtDuracion(A.energia.minPlanta), Detalle: 'Consumo est.: ' + A.energia.litrosEstimados + ' L (' + A.energia.lph + ' L/h)' },
      { Indicador: 'Cercado perimetral fuera de servicio', Valor: fmtDuracion(A.seguridad.minCercadoCaido), Detalle: A.seguridad.cercadoEventos + ' evento(s)' },
      { Indicador: 'Alarmas / Bombas Contra Incendio', Valor: A.seguridad.alarmasReales + ' activaciones', Detalle: A.seguridad.alarmasPruebas + ' pruebas programadas' },
      { Indicador: 'Huecos de silencio en vigilancia', Valor: A.guardia.huecos.length, Detalle: 'Umbral > ' + A.guardia.umbralSilencio + ' min sin registros' }
    ], 'Resumen KPIs', 'Resumen Ejecutivo de Portería, Control de Planta y Cruces ERP');

    if (dias.length) {
      _xlAgregar(wb, dias.map(function (d) {
        return {
          Fecha: fmtFechaCorta(d.fecha),
          'Total Eventos': d.total,
          'Primera Hora': d.hFirst || '',
          'Última Hora': d.hLast || '',
          'Salidas Flota': d.flotaSal,
          'Ingresos Flota': d.flotaEnt,
          'Accesos / Visitas': d.accesos,
          'Cisternas / Suministros': d.cisternas,
          'Cercado Eléctrico': d.cercado.length ? d.cercado.join(' | ') : 'Normal',
          'Alarmas / Bombas CI': d.alarmas.length ? d.alarmas.join(' | ') : 'Sin activaciones',
          'Eventos Energía': d.cortes,
          'Minutos Energía/Planta': d.minEnergia,
          'Rondas PCP': d.rondas,
          'Alertas ERP': d.alertasErp,
          'Síntesis Operativa': d.sintesis
        };
      }), 'Matriz Diaria PCP', 'Matriz Diaria Consolidada de Control de Planta (' + fmtFechaCorta(P.desde) + ' al ' + fmtFechaCorta(P.hasta) + ')');
    }

    var filasCruces = A.flota.descuadres.map(function (d) {
      return { Fecha: fmtFechaCorta(d.fecha), Hora: d.hora, Entidad: d.unidad, Hallazgo: d.tipo, Severidad: d.severidad.toUpperCase(), Detalle: d.detalle };
    }).concat(A.suministros.cisternas.map(function (c) {
      return { Fecha: fmtFechaCorta(c.fecha), Hora: c.hora, Entidad: c.proveedor, Hallazgo: c.conciliada ? 'Cisterna conciliada con Compra' : 'Cisterna SIN Compra en ERP', Severidad: c.conciliada ? 'OK' : 'ALTA', Detalle: c.refGarita + ' | ' + c.compraDetalle };
    })).concat(A.guardia.huecos.map(function (h) {
      return { Fecha: fmtFechaCorta(h.fechaIni), Hora: h.horaIni + ' → ' + h.horaFin, Entidad: h.vigAntes, Hallazgo: 'Hueco de silencio en garita (' + fmtDuracion(h.gapMin) + ')', Severidad: 'MEDIA', Detalle: 'Transición hacia ' + h.vigDespues };
    }));
    if (filasCruces.length) {
      _xlAgregar(wb, filasCruces, 'Cruces y Alertas ERP', 'Auditoría de Descuadres Flota, Cisternas y Cobertura de Guardia');
    }

    if (A.suministros.terceros.length) {
      _xlAgregar(wb, A.suministros.terceros.map(function (t) {
        return {
          'Empresa o Visitante': t.nombre,
          'Clasificación': t.cat,
          'Ingresos': t.ingresos,
          'Minutos en Planta': t.minTotal,
          'Tiempo Formateado': t.minTotal ? fmtDuracion(t.minTotal) : '—',
          'Ciclos Abiertos': t.abiertos
        };
      }), 'Terceros Permanencia', 'Control de Permanencia de Proveedores, Contratistas y Visitas');
    }

    if (filtradas.length) {
      _xlAgregar(wb, filtradas.map(function (r) {
        return {
          Fecha: fmtFechaCorta(r.fecha),
          Hora: r.hora || r._hora24,
          'Hora Cierre': r.hora_fin || '',
          Turno: r._turno.toUpperCase(),
          'Categoría': r._catInfo.lbl,
          'Unidad / Persona / Evento': r.nombre || '',
          'Empresa Externa': r.empresa_ext || '',
          'Placa': r.placa_ext || '',
          'Guía / Ref': r.ref_doc || '',
          'Movimiento / Nivel': r.subtipo || '',
          'Duración (min)': r.duracion_min || '',
          Detalle: r.detalle || '',
          'Alerta ERP': r.alerta_erp || '',
          'Estado Gestión': r.ciclo_abierto ? 'EN PLANTA / ACTIVO' : (r._estadoGest || 'cerrado'),
          'Nota Resolución': r.resuelto_nota || '',
          'Registró': r.vigilante || '',
          'Evidencia Foto': r.foto_url ? 'SÍ' : 'NO'
        };
      }), 'Bitacora Detallada', 'Bitácora Cronológica de Portería y Seguridad Física');
    }

    var pref = (typeof brandArchivo === 'function') ? brandArchivo() : 'FlotaMax';
    await _xlGuardar(wb, pref + '_Porteria_PCP_' + P.desde + '_al_' + P.hasta + '.xlsx');
    if (typeof audit === 'function') audit('Informe Excel Portería PCP exportado', P.desde + '..' + P.hasta);
  }

  window.PCP_emitirInformeExcel = async function () {
    var P = leerParametrosModalInforme();
    if (P.desde > P.hasta) { alert('Rango de fechas inválido.'); return; }
    await exportarExcelConParametros(P);
    closeModal();
  };

  window.PCP_exportarExcelActual = async function () {
    var d = ((document.getElementById('pcp-an-desde') || {}).value) || sumarDiasISO(hoyISO(), -6);
    var h = ((document.getElementById('pcp-an-hasta') || {}).value) || hoyISO();
    await exportarExcelConParametros({
      formato: 'ejecutivo', desde: d, hasta: h, orient: 'landscape',
      turno: '', cat: '', dir: '', cam: '', vig: '', q: '', est: '', soloFoto: false
    });
  };

  // ── ENLACE CON LOS PUNTOS DE ENTRADA DEL ERP (portIniciar / mecIniciar) ─────
  var _relojTimer = null;
  window.portIniciar = function () {
    montarEstructuraPorteria();
    actualizarRelojHeader();
    if (!_relojTimer) _relojTimer = setInterval(actualizarRelojHeader, 30000);
    cargarCatalogosGarita();
    if (PCP.tab === 'vivo') cargarPanelVivo();
    else if (PCP.tab === 'bitacora') consultarBitacora();
    else if (PCP.tab === 'analisis') cargarYRenderAnalisis();
  };

  window.portCargarHoy = function () {
    if (document.getElementById('pcp-root')) cargarPanelVivo();
  };

  var _origCloseModal = window.closeModal;
  if (typeof _origCloseModal === 'function') {
    window.closeModal = function () {
      var ret = _origCloseModal.apply(this, arguments);
      try {
        var mb = document.querySelector('#modal .mbox');
        if (mb && mb.style.maxWidth === '780px') mb.style.maxWidth = '480px';
      } catch (e) {}
      return ret;
    };
  }

  var _origMecIniciar = window.mecIniciar;
  if (typeof _origMecIniciar === 'function') {
    window.mecIniciar = function () {
      var ret = _origMecIniciar.apply(this, arguments);
      try { renderBandejaPorteriaEnMecanico(); } catch (e) {}
      return ret;
    };
  }

  var _origRenderAnom = window.renderChecklistAnomalias;
  if (typeof _origRenderAnom === 'function') {
    window.renderChecklistAnomalias = async function () {
      var ret = await _origRenderAnom.apply(this, arguments);
      try { renderBandejaPorteriaEnMecanico(); } catch (e) {}
      return ret;
    };
  }

  // Si el usuario ya aterrizó directo en sec-porteria (rol vigilante), hidratar de inmediato
  function autoArranqueSiVisible() {
    var sec = document.getElementById('sec-porteria');
    if (sec && sec.style && sec.style.display && sec.style.display !== 'none') {
      window.portIniciar();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoArranqueSiVisible);
  else setTimeout(autoArranqueSiVisible, 50);
})();
