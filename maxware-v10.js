/* ============================================================================
 * MAXWARE / FLOTAMAX v10 ULTRA — APP SHELL + AUDITORÍA ULTRA (Zero-Risk Layer)
 * - Muestra el LOGO REAL de cada empresa (#nav-logo-img / #dash-logo).
 * - Sidebar en 3 zonas: Header fijo + Menú scrolleable + Footer fijo (Tanques + Usuario).
 * - Buscador global Ctrl+K (lee SOLO los #mi-* vivos tras aplicarPermisos).
 * - Fase 2 Auditoría ULTRA: Resumen Ejecutivo Marino/Dorado, Gráfico SVG real vs
 *   esperado, mini-barras Km/L en Radar y Panel Derecho Deslizable por unidad.
 * - Desactivable al instante con localStorage.btg_ui = 'v9'.
 * ============================================================================ */
(function () {
  'use strict';

  try {
    if (localStorage.getItem('btg_ui') === 'v9') {
      document.documentElement.removeAttribute('data-ui');
      return;
    }
  } catch (e) {}

  var SVG_ICONS = {
    'mi-dashboard': '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    'mi-planilla': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
    'mi-historico': '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/>',
    'mi-reporte': '<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    'mi-banco': '<polygon points="12 2 2 7 22 7 12 2"/><line x1="4" y1="10" x2="4" y2="18"/><line x1="10" y1="10" x2="10" y2="18"/><line x1="14" y1="10" x2="14" y2="18"/><line x1="20" y1="10" x2="20" y2="18"/><line x1="2" y1="21" x2="22" y2="21"/>',
    'mi-informe': '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    'mi-relacion': '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    'mi-usd': '<circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2.5 0 0 0-2.5-2h-1a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4h-1a2.5 2.5 0 0 1-2.5-2"/><line x1="12" y1="5" x2="12" y2="19"/>',
    'mi-financiero': '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>',
    'mi-nomina': '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    'mi-asistencia': '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    'mi-fichaje': '<circle cx="12" cy="12" r="9"/><polyline points="12 6 12 12 16 14"/>',
    'mi-porteria': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    'mi-operativo': '<polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/>',
    'mi-mapa': '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    'mi-entregas': '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>',
    'mi-combustible': '<path d="M3 22h12"/><path d="M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2 2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
    'mi-validar-combustible': '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    'mi-requisitorio': '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
    'mi-km': '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    'mi-documentos': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
    'mi-inventario': '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>',
    'mi-empleados': '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    'mi-unidades': '<rect x="1" y="3" width="15" height="13" rx="1"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
    'mi-ranking': '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>',
    'mi-usuarios': '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    'mi-auditoria': '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    'mi-config': '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    'mi-cerrar-sesion': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>'
  };
  var DEFAULT_ICO = '<circle cx="12" cy="12" r="3"/>';

  function _svg(paths) {
    return '<svg class="v10-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' + (paths || DEFAULT_ICO) + '</svg>';
  }

  function _esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _stripLeadingEmoji(txt) {
    return String(txt || '').replace(/^[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200D]+\s*/gu, '').trim();
  }

  function _getRealLogoSrc() {
    var imgs = [document.getElementById('nav-logo-img'), document.getElementById('dash-logo'), document.getElementById('login-logo-img')];
    for (var i = 0; i < imgs.length; i++) {
      var im = imgs[i];
      if (im) {
        var s = im.getAttribute('src') || '';
        if (s && s.length > 5 && s !== 'null' && s !== 'undefined') return s;
      }
    }
    return '';
  }

  function _syncBrandLogo() {
    var slot = document.getElementById('v10-brand-slot');
    var titleEl = document.getElementById('v10-brand-title');
    var brandName = (document.getElementById('brand-dash') && document.getElementById('brand-dash').textContent) || (typeof window.brandNom === 'function' ? window.brandNom() : 'FlotaMax');
    var shortName = brandName.replace(/^Inversiones\s+/i, '').replace(/\s+C\.?A\.?$/i, '').trim() || 'FlotaMax';
    if (titleEl) titleEl.textContent = shortName;
    if (!slot) return;
    var src = _getRealLogoSrc();
    if (src) {
      if (slot.getAttribute('data-logo-src') !== src) {
        slot.className = 'v10-side-logo-box';
        slot.innerHTML = '<img src="' + _esc(src) + '" alt="' + _esc(shortName) + '">';
        slot.setAttribute('data-logo-src', src);
      }
    } else if (!slot.innerHTML) {
      slot.className = 'v10-side-mark';
      slot.textContent = shortName.charAt(0).toUpperCase();
    }
  }

  function _syncSideUser() {
    var box = document.getElementById('v10-side-user');
    if (!box) return;
    var ses = (typeof window.SESION !== 'undefined' && window.SESION) ? window.SESION : null;
    if (!ses) { box.style.display = 'none'; return; }
    var nm = ses.nombre || ses.user || 'Usuario';
    var rl = ses.rol || '';
    var ini = nm.split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || 'U';
    box.innerHTML =
      '<div class="v10-side-avatar">' + _esc(ini) + '</div>' +
      '<div style="min-width:0"><div class="v10-side-uname">' + _esc(nm) + '</div><div class="v10-side-urole">' + _esc(rl) + '</div></div>';
    box.style.display = 'flex';
  }

  function _enhanceSidebar() {
    var nav = document.getElementById('nav-menu');
    if (!nav) return;
    var inner = nav.firstElementChild;
    if (!inner) return;

    // Estructurar 3 zonas: Header fijo + Scroll medio + Footer fijo (Tanques + Usuario)
    if (!inner.querySelector('.v10-side-scroll')) {
      var scrollWrap = document.createElement('div');
      scrollWrap.className = 'v10-side-scroll';
      while (inner.firstChild) scrollWrap.appendChild(inner.firstChild);

      var brand = document.createElement('div');
      brand.className = 'v10-side-brand';
      brand.innerHTML =
        '<div id="v10-brand-slot" class="v10-side-mark">B</div>' +
        '<div style="min-width:0"><div id="v10-brand-title" class="v10-side-title">FlotaMax</div><div class="v10-side-sub">FlotaMax OS</div></div>';

      var foot = document.createElement('div');
      foot.className = 'v10-side-foot';
      foot.innerHTML =
        '<div id="v10-side-tanks" class="v10-side-tanks" style="display:none;margin:0"></div>' +
        '<div id="v10-side-user" class="v10-side-user" style="display:none"></div>';

      inner.appendChild(brand);
      inner.appendChild(scrollWrap);
      inner.appendChild(foot);

      var tqEl = document.getElementById('v10-side-tanks');
      if (tqEl) {
        tqEl.addEventListener('click', function () {
          if (typeof window.sp === 'function') window.sp('combustible');
        });
      }
    }

    // Reemplazar emojis de #mi-* por íconos SVG limpios (preservando id y onclick)
    inner.querySelectorAll('.menu-item').forEach(function (el) {
      if (el.getAttribute('data-v10-ico')) return;
      var clean = _stripLeadingEmoji(el.textContent);
      var paths = SVG_ICONS[el.id] || DEFAULT_ICO;
      el.innerHTML = _svg(paths) + '<span>' + _esc(clean) + '</span>';
      el.setAttribute('data-v10-ico', '1');
    });

    _syncBrandLogo();
    _syncSideUser();
  }

  var _tanksRequested = false;
  function _syncSideTanks() {
    var box = document.getElementById('v10-side-tanks');
    if (!box) return;
    if (!document.getElementById('mi-combustible')) { box.style.display = 'none'; return; }
    var s = window.SALDOS_TANQUES_GALPON;
    if (!s || !s.galpon_1 || !s.galpon_2) {
      if (!_tanksRequested && typeof window.cargarSaldosTanquesGalpon === 'function' && window.DB_READY) {
        _tanksRequested = true;
        try { window.cargarSaldosTanquesGalpon(false); } catch (e) {}
      }
      box.style.display = 'none';
      return;
    }
    var g1 = Math.max(0, Math.round(s.galpon_1.saldo || 0));
    var g2 = Math.max(0, Math.round(s.galpon_2.saldo || 0));
    var c1 = s.galpon_1.cap || 2199;
    var c2 = s.galpon_2.cap || 2199;
    var p1 = Math.min(100, Math.round((g1 / c1) * 100));
    var p2 = Math.min(100, Math.round((g2 / c2) * 100));
    var tot = Math.round(s.total || (g1 + g2));
    var col = function (p) { return p < 20 ? '#F87171' : p < 40 ? '#FBBF24' : '#10B981'; };
    // Calcular días de autonomía estimados (desde consumo real reciente o promedio operativo)
    var consDia = 0;
    try {
      if (Array.isArray(window.AC_JORNADAS) && window.AC_JORNADAS.length) {
        var dMap = {};
        window.AC_JORNADAS.forEach(function (j) {
          var f = String(j.fecha || '').slice(0, 10);
          if (f && j.consumo > 0) dMap[f] = (dMap[f] || 0) + parseFloat(j.consumo);
        });
        var ds = Object.keys(dMap);
        if (ds.length) consDia = ds.reduce(function (acc, k) { return acc + dMap[k]; }, 0) / ds.length;
      }
    } catch (e) {}
    if (!consDia || consDia < 50) consDia = 650;
    var diasAut = tot > 0 ? (tot / consDia) : 0;
    var autTxt = '~' + diasAut.toFixed(1).replace('.', ',') + ' días' + (diasAut < 2 ? ' · Pedir cisterna' : '');
    var autCol = diasAut < 2 ? '#F87171' : diasAut < 4 ? '#FBBF24' : '#34D399';
    box.innerHTML =
      '<div class="v10-st-head"><span>Tanques en vivo</span><span>' + tot.toLocaleString('es-VE') + ' L</span></div>' +
      '<div class="v10-st-row"><div class="v10-st-lbl"><span>Galpón 1</span><span>' + g1.toLocaleString('es-VE') + ' L · ' + p1 + '%</span></div><div class="v10-st-bar"><div class="v10-st-fill" style="width:' + p1 + '%;background:' + col(p1) + '"></div></div></div>' +
      '<div class="v10-st-row"><div class="v10-st-lbl"><span>Galpón 2</span><span>' + g2.toLocaleString('es-VE') + ' L · ' + p2 + '%</span></div><div class="v10-st-bar"><div class="v10-st-fill" style="width:' + p2 + '%;background:' + col(p2) + '"></div></div></div>' +
      '<div style="margin-top:6px;font-size:10px;font-weight:700;color:' + autCol + ';display:flex;justify-content:space-between"><span>Autonomía est.</span><span>' + autTxt + '</span></div>';
    box.style.display = 'block';
    // Reflejar también píldora de autonomía en el subtítulo de Tanques Internos (#p-combustible)
    var subTq = document.getElementById('tank-cap-sub');
    if (subTq && !subTq.querySelector('.v10-autonomia-pill')) {
      var bgA = diasAut < 2 ? 'rgba(220,38,38,.14)' : diasAut < 4 ? 'rgba(245,158,11,.15)' : 'rgba(16,185,129,.14)';
      var txA = diasAut < 2 ? 'var(--red)' : diasAut < 4 ? 'var(--amber)' : 'var(--green2)';
      var spA = document.createElement('span');
      spA.className = 'v10-autonomia-pill';
      spA.style.background = bgA;
      spA.style.color = txA;
      spA.textContent = 'Autonomía ' + autTxt;
      subTq.appendChild(spA);
    }
  }

  function _enhanceTopbar() {
    var top = document.querySelector('.topnav');
    var right = document.querySelector('.nav-right');
    if (!top || !right) return;

    if (!document.getElementById('v10-search-trigger')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'v10-search-trigger';
      btn.className = 'v10-search-btn';
      btn.title = 'Buscar módulo o unidad (Ctrl+K)';
      btn.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
        '<span class="v10-search-txt">Buscar módulo o unidad...</span>' +
        '<span class="v10-kbd">Ctrl K</span>';
      btn.addEventListener('click', _openCmd);
      right.insertBefore(btn, right.firstChild);
    }

    if (!document.getElementById('v10-flota-pill')) {
      var fp = document.createElement('span');
      fp.id = 'v10-flota-pill';
      fp.className = 'v10-flota-pill';
      fp.style.display = 'none';
      fp.title = 'Abrir Mapa GPS en vivo';
      fp.addEventListener('click', function () {
        if (document.getElementById('mi-mapa')) window.location.href = 'mapa.html';
        else if (typeof window.sp === 'function') window.sp('operativo');
      });
      right.insertBefore(fp, right.children[1] || null);
    }

    if (!document.getElementById('v10-bcv-pill')) {
      var pill = document.createElement('span');
      pill.id = 'v10-bcv-pill';
      pill.className = 'v10-bcv-pill';
      pill.style.display = 'none';
      right.insertBefore(pill, right.children[2] || null);
    }
  }

  function _syncFlotaPill() {
    var fp = document.getElementById('v10-flota-pill');
    if (!fp) return;
    var fl = (typeof window.FLOTA !== 'undefined' && window.FLOTA) ? Object.keys(window.FLOTA) : [];
    if (!fl.length) return;
    var op = 0;
    fl.forEach(function (c) {
      var est = (typeof window._estadoCamReal === 'function') ? window._estadoCamReal(c) : ((window.KM_DATA && window.KM_DATA[c] && window.KM_DATA[c].estado) || 'operativo');
      if (est === 'operativo') op++;
    });
    fp.innerHTML = '<span class="v10-bcv-dot"></span>GPS · ' + op + '/' + fl.length + ' operativas';
    fp.style.display = 'inline-flex';
  }

  function _syncBcvPill() {
    var pill = document.getElementById('v10-bcv-pill');
    if (!pill) return;
    var t = (typeof window.TASAS !== 'undefined' && window.TASAS) ? (window.TASAS.bcvDolar || window.TASAS.bcv) : null;
    if (t && parseFloat(t) > 0) {
      pill.innerHTML = '<span class="v10-bcv-dot"></span>BCV ' + parseFloat(t).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Bs';
      pill.style.display = 'inline-flex';
    }
  }

  function _syncAuthState() {
    var lo = document.getElementById('login-overlay');
    var loggedIn = !lo || getComputedStyle(lo).display === 'none';
    document.body.classList.toggle('v10-auth', loggedIn);
    if (loggedIn) {
      var items = document.querySelectorAll('#nav-menu .menu-item[id^="mi-"]');
      var visibleMods = 0;
      items.forEach(function (el) {
        if (el.id === 'mi-seguridad-2fa' || el.id === 'mi-cerrar-sesion') return;
        if (getComputedStyle(el).display !== 'none') visibleMods++;
      });
      document.body.classList.toggle('v10-single', visibleMods <= 1);
      _enhanceSidebar();
      _syncSideTanks();
      _syncFlotaPill();
      _syncBcvPill();
    }
  }

  // ── FASE 2: AUDITORÍA ULTRA (Resumen Ejecutivo + Gráfico SVG 14d + Drawer Deslizable) ──
  var _audBusy = false;
  function _enhanceAuditoriaUltra() {
    var cont = document.getElementById('ac-cuerpo');
    if (!cont || _audBusy) return;
    var J = (typeof window.AC_JORNADAS !== 'undefined' && Array.isArray(window.AC_JORNADAS)) ? window.AC_JORNADAS : [];
    if (!J.length || cont.querySelector('.v10-briefing')) return;

    _audBusy = true;
    try {
      var meta = window.AC_META || {};
      var anoms = (typeof window.AC_ANOM !== 'undefined' && Array.isArray(window.AC_ANOM)) ? window.AC_ANOM : [];
      var costoL = parseFloat(meta.costoL) || 0;
      var kmTot = 0, consTot = 0, porDia = {}, porCam = {};
      J.forEach(function (j) {
        var f = String(j.fecha || '').slice(0, 10);
        var c = parseFloat(j.consumo) || 0;
        var k = parseFloat(j.km) || 0;
        if (c > 0 && k > 0) { kmTot += k; consTot += c; }
        if (f && c > 0) porDia[f] = (porDia[f] || 0) + c;
        if (j.cam) {
          if (!porCam[j.cam]) porCam[j.cam] = { cam: j.cam, cons: 0, km: 0, n: 0, jornadas: [] };
          porCam[j.cam].cons += c;
          porCam[j.cam].km += k;
          porCam[j.cam].n++;
          porCam[j.cam].jornadas.push(j);
        }
      });
      var rendFlota = consTot > 0 ? (kmTot / consTot) : 0;
      var altas = anoms.filter(function (a) { return a.sev === 'alta' && a.litros != null && a.litros < 0; });
      var litFalta = altas.reduce(function (s, a) { return s + Math.abs(a.litros || 0); }, 0);
      var usdFalta = costoL > 0 ? (litFalta * costoL) : 0;
      var topAnom = altas.slice().sort(function (a, b) { return Math.abs(b.litros || 0) - Math.abs(a.litros || 0); })[0] || null;
      var camsTot = Object.keys(porCam).length;
      var camsFalta = new Set(altas.map(function (a) { return a.cam; }).filter(Boolean)).size;
      var enNorma = Math.max(0, camsTot - camsFalta);
      // Fuente única de verdad compartida con el Radar de eficiencia
      if (window._AC_RADAR_RESUMEN && window._AC_RADAR_RESUMEN.total > 0) {
        camsTot = window._AC_RADAR_RESUMEN.total;
        enNorma = window._AC_RADAR_RESUMEN.enNorma;
      }

      var fallasArr = (typeof window.ANOM_ABIERTAS !== 'undefined' && Array.isArray(window.ANOM_ABIERTAS)) ? window.ANOM_ABIERTAS : [];
      var topTieneFalla = topAnom && fallasArr.some(function (f) { return f && f.cam === topAnom.cam; });

      // 1) Resumen Ejecutivo Marino + Dorado MAXWARE
      var briefTxt = 'Tu flota rindió <b>' + (rendFlota > 0 ? rendFlota.toFixed(2).replace('.', ',') + ' km/L' : '—') + '</b> con <b>' + enNorma + ' de ' + camsTot + ' unidades en norma</b>.';
      if (topAnom && litFalta > 0) {
        var usdTop = costoL > 0 ? (Math.abs(topAnom.litros || 0) * costoL) : 0;
        briefTxt += ' Desvío principal: <b>' + _esc(topAnom.cam) + ' (+' + Math.round(Math.abs(topAnom.litros)) + ' L' + (usdTop > 0 ? ' / $' + usdTop.toFixed(2).replace('.', ',') : '') + ')</b>' +
          (topTieneFalla ? ', que coincide con falla mecánica abierta en taller.' : '.');
      } else {
        briefTxt += ' Sin faltantes graves activos en el período analizado.';
      }
      var briefEl = document.createElement('div');
      briefEl.className = 'v10-briefing';
      briefEl.innerHTML =
        '<div style="flex:1;min-width:240px">' +
          '<div class="v10-brief-kicker">Resumen Ejecutivo · ' + _esc(meta.desde || 'Período') + (meta.hasta ? ' al ' + _esc(meta.hasta) : '') + '</div>' +
          '<div class="v10-brief-txt">' + briefTxt + '</div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-shrink:0">' +
          '<button type="button" class="btn btn-sm" id="v10-aud-pdf" style="background:#D99B26;color:#0B1220;font-weight:700">Informe PDF</button>' +
          '<button type="button" class="btn btn-sm" id="v10-aud-xls" style="background:rgba(255,255,255,0.12);color:#FFFFFF;border:1px solid rgba(255,255,255,0.2)">Excel</button>' +
        '</div>';
      cont.insertBefore(briefEl, cont.firstChild);
      var bPdf = document.getElementById('v10-aud-pdf');
      var bXls = document.getElementById('v10-aud-xls');
      if (bPdf) bPdf.addEventListener('click', function () { if (typeof window.acImprimirInforme === 'function') window.acImprimirInforme(); });
      if (bXls) bXls.addEventListener('click', function () { if (typeof window.acExcel === 'function') window.acExcel(); });

      // 2) Gráfico SVG «Consumo diario real vs promedio» (si hay >= 2 días)
      var dias = Object.keys(porDia).sort().slice(-14);
      if (dias.length >= 2) {
        var vals = dias.map(function (d) { return porDia[d]; });
        var maxV = Math.max.apply(null, vals) || 1;
        var promV = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
        var W = 680, H = 96, pad = 16;
        var pts = vals.map(function (v, i) {
          var x = pad + (i / Math.max(1, vals.length - 1)) * (W - pad * 2);
          var y = H - 14 - ((v / maxV) * (H - 30));
          return { x: x, y: y, v: v, d: dias[i] };
        });
        var lineD = pts.map(function (p, i) { return (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
        var areaD = lineD + ' L' + pts[pts.length - 1].x.toFixed(1) + ' ' + (H - 10) + ' L' + pts[0].x.toFixed(1) + ' ' + (H - 10) + ' Z';
        var promY = (H - 14 - ((promV / maxV) * (H - 30))).toFixed(1);
        var maxIdx = vals.indexOf(maxV);
        var peak = pts[maxIdx];

        var slotW = (W - pad * 2) / Math.max(1, pts.length - 1);
        var ptsHtml = pts.map(function (p, idx) {
          var difPct = promV > 0 ? Math.round(((p.v - promV) / promV) * 100) : 0;
          var difTxt = (difPct >= 0 ? '+' : '') + difPct + '% vs prom.';
          var isPeak = idx === maxIdx;
          var fLbl = p.d.slice(8, 10) + '/' + p.d.slice(5, 7);
          var tipVal = Math.round(p.v) + ' L (' + difTxt + ')';
          return '<g class="v10-pt-g" data-tip-title="' + _esc(fLbl) + '" data-tip-val="' + _esc(tipVal) + '" style="cursor:pointer">' +
            '<line class="v10-guide" x1="' + p.x.toFixed(1) + '" y1="10" x2="' + p.x.toFixed(1) + '" y2="' + (H - 12) + '" stroke="var(--green)" stroke-width="1" stroke-dasharray="2 2"/>' +
            '<circle class="v10-pt" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + (isPeak ? '4.8' : '3.4') + '" fill="' + (isPeak ? '#DC2626' : 'var(--green)') + '" stroke="var(--card)" stroke-width="1.8"/>' +
            '<rect x="' + (p.x - slotW / 2).toFixed(1) + '" y="6" width="' + slotW.toFixed(1) + '" height="' + (H - 12) + '" fill="transparent"/>' +
          '</g>';
        }).join('');

        var chart = document.createElement('div');
        chart.className = 'v10-chart-card';
        chart.innerHTML =
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px">' +
            '<div style="font-size:12.5px;font-weight:700;color:var(--text)">Consumo diario real vs promedio (' + dias.length + ' días)</div>' +
            '<div style="font-size:11px;color:var(--text3)">Promedio: <b>' + Math.round(promV) + ' L/día</b> · Pico: <b style="color:var(--red)">' + peak.d.slice(5) + ' (' + Math.round(peak.v) + ' L)</b></div>' +
          '</div>' +
          '<div id="v10-aud-14d-box"></div>';

        var render14dChart = function () {
          var box14 = chart.querySelector('#v10-aud-14d-box');
          if (window.MaxCharts && box14) {
            window.MaxCharts.render(box14, {
              type: 'line',
              height: 132,
              labels: dias.map(function (d) { return d.slice(8, 10) + '/' + d.slice(5, 7); }),
              rawLabels: dias.map(function (d) { return d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4); }),
              values: vals.map(function (v) { return Math.round(v); }),
              color: '#10b981',
              pointColors: vals.map(function (_, idx) { return idx === maxIdx ? '#DC2626' : '#10b981'; }),
              unit: 'L',
              refValue: Math.round(promV),
              refLabel: 'Promedio',
              showDelta: true
            });
          } else if (box14) {
            box14.innerHTML =
              '<svg class="v10-svg-chart" width="100%" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" style="overflow:visible">' +
                '<line x1="' + pad + '" y1="' + promY + '" x2="' + (W - pad) + '" y2="' + promY + '" stroke="var(--text3)" stroke-width="1.2" stroke-dasharray="4 4" opacity="0.6"/>' +
                '<path d="' + areaD + '" fill="var(--green)" opacity="0.10"/>' +
                '<path class="v10-svg-line" d="' + lineD + '" fill="none" stroke="var(--green)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
                ptsHtml +
              '</svg>';
          }
        };

        // 2b) Sparklines REALES por cada métrica (fuga diaria, % cobertura diaria, consumo diario)
        var g3El = cont.querySelector('.g3');
        if (g3El && g3El.children.length >= 3 && dias.length >= 2) {
          var dias7 = dias.slice(-7);
          var lbls7 = dias7.map(function (d) { return d.slice(8, 10) + '/' + d.slice(5, 7); });
          var fugaPorDia = {};
          anoms.forEach(function (a) {
            if (a.fecha && a.litros != null && a.litros < 0) {
              fugaPorDia[a.fecha] = (fugaPorDia[a.fecha] || 0) + Math.abs(a.litros);
            }
          });
          var totPorDia = {}, compPorDia = {};
          J.forEach(function (j) {
            if (!j.fecha) return;
            totPorDia[j.fecha] = (totPorDia[j.fecha] || 0) + 1;
            if (j.consumo != null && j.consumo > 0) compPorDia[j.fecha] = (compPorDia[j.fecha] || 0) + 1;
          });
          var serieFuga = dias7.map(function (d) { return Math.round(fugaPorDia[d] || 0); });
          var serieCob = dias7.map(function (d) { return totPorDia[d] ? Math.round(((compPorDia[d] || 0) / totPorDia[d]) * 100) : 0; });
          var serieCons = dias7.map(function (d) { return Math.round(porDia[d] || 0); });

          var wrapKpi = function (card, sparkId, serie, stroke, unit, extraSub) {
            if (!card || card.querySelector('.v10-kpi-flex')) return;
            var innerHtml = card.innerHTML;
            card.innerHTML = '<div class="v10-kpi-flex"><div style="min-width:0">' + innerHtml + (extraSub ? '<div style="font-size:10.5px;color:var(--text3);margin-top:2px">' + extraSub + '</div>' : '') + '</div><div id="' + sparkId + '" class="v10-spark-wrap"></div></div>';
            var spBox = card.querySelector('#' + sparkId);
            if (spBox && window.MaxCharts) {
              window.MaxCharts.render(spBox, { type: 'spark', height: 38, labels: lbls7, values: serie, color: stroke, unit: unit });
            }
          };
          var proyAnual = (usdFalta > 0 && dias.length > 0) ? ('~$' + Math.round((usdFalta / dias.length) * 365).toLocaleString('es-VE') + '/año si no se corrige') : '';
          wrapKpi(g3El.children[0], 'v10-sp-fuga', serieFuga, usdFalta > 0 ? '#DC2626' : '#10B981', 'L desvío', proyAnual);
          wrapKpi(g3El.children[1], 'v10-sp-cob', serieCob, '#10B981', '% cobertura', '');
          wrapKpi(g3El.children[2], 'v10-sp-cons', serieCons, '#3B82F6', 'L', '');
        }

        // 2c) Orden vertical a ancho completo: Para decidir y resolver (protagonista arriba) → Gráfico 14d → Radar
        var cardDecision = null, cardRadar = null;
        cont.querySelectorAll(':scope > .card').forEach(function (cd) {
          var t = (cd.querySelector('.st') && cd.querySelector('.st').textContent) || '';
          if (/Para decidir y resolver/i.test(t)) cardDecision = cd;
          else if (/Radar de eficiencia/i.test(t)) cardRadar = cd;
        });
        if (cardDecision && cardRadar) {
          var g3 = cont.querySelector('.g3');
          if (g3 && g3.nextSibling) cont.insertBefore(cardDecision, g3.nextSibling);
          cont.insertBefore(chart, cardRadar);
          render14dChart();
        } else {
          var g3b = cont.querySelector('.g3');
          if (g3b && g3b.nextSibling) cont.insertBefore(chart, g3b.nextSibling);
          else cont.appendChild(chart);
          render14dChart();
        }
      }

      // 3) Filas clickeables en Radar de eficiencia → abren Expediente en Vivo por Unidad
      var radarTable = null;
      cont.querySelectorAll('.card table').forEach(function (tb) {
        var h0 = tb.querySelector('th');
        if (h0 && /unidad/i.test(h0.textContent || '')) radarTable = tb;
      });
      if (radarTable) {
        radarTable.querySelectorAll('tbody tr').forEach(function (tr) {
          var td0 = tr.children[0];
          var tdKm = tr.children[1];
          if (!td0) return;
          var txtU = (td0.textContent || '').trim();
          var camKey = Object.keys(porCam).find(function (k) { return txtU.indexOf(k) >= 0; });
          if (tdKm && rendFlota > 0) {
            var kmVal = parseFloat((tdKm.textContent || '').replace(',', '.'));
            if (!isNaN(kmVal) && kmVal > 0 && !tdKm.querySelector('.v10-mini-bar')) {
              var pct = Math.min(100, Math.round((kmVal / (rendFlota * 1.35)) * 100));
              var bCol = kmVal < rendFlota * 0.75 ? '#DC2626' : kmVal < rendFlota * 0.92 ? '#F59E0B' : '#10B981';
              tdKm.innerHTML = '<span class="v10-mini-bar"><span class="v10-mini-fill" style="width:' + pct + '%;background:' + bCol + '"></span></span>' + tdKm.innerHTML;
            }
          }
          if (camKey) {
            tr.style.cursor = 'pointer';
            tr.title = 'Clic para abrir expediente en vivo de ' + camKey;
            tr.addEventListener('click', function () { _openUnitDrawer(camKey, porCam[camKey], anoms, fallasArr, costoL); });
          }
        });
      }
    } finally {
      _audBusy = false;
    }
  }

  var _drawerBackdrop = null;
  function _openUnitDrawer(cam, info, anoms, fallasArr, costoL) {
    if (!_drawerBackdrop) {
      _drawerBackdrop = document.createElement('div');
      _drawerBackdrop.className = 'v10-drawer-backdrop';
      _drawerBackdrop.id = 'v10-drawer-backdrop';
      _drawerBackdrop.addEventListener('click', function (e) {
        if (e.target === _drawerBackdrop) _drawerBackdrop.classList.remove('open');
      });
      document.body.appendChild(_drawerBackdrop);
    }
    var uAnoms = (anoms || []).filter(function (a) { return a.cam === cam; });
    var uFallas = (fallasArr || []).filter(function (f) { return f && f.cam === cam; });
    var rend = (info && info.cons > 0 && info.km > 0) ? (info.km / info.cons).toFixed(2).replace('.', ',') : '—';
    var litF = uAnoms.reduce(function (s, a) { return s + ((a.litros != null && a.litros < 0) ? Math.abs(a.litros) : 0); }, 0);
    var usdF = costoL > 0 ? (litF * costoL) : 0;
    var jor = (info && info.jornadas ? info.jornadas : []).slice().sort(function (a, b) { return String(b.fecha || '').localeCompare(String(a.fecha || '')); }).slice(0, 8);

    _drawerBackdrop.innerHTML =
      '<aside class="v10-drawer">' +
        '<div class="v10-drawer-head">' +
          '<div>' +
            '<div style="font-family:var(--f-disp);font-size:17px;font-weight:800;color:var(--text)">' + _esc(cam) + (litF > 0 ? ' <span style="font-size:11px;padding:2px 8px;border-radius:99px;background:rgba(220,38,38,.14);color:var(--red);font-weight:700">+$' + usdF.toFixed(2).replace('.', ',') + ' desvío</span>' : '') + '</div>' +
            '<div style="font-size:11.5px;color:var(--text3);margin-top:2px">' + (info ? info.n : 0) + ' jornadas en el período · Rendimiento: <b>' + rend + ' km/L</b></div>' +
          '</div>' +
          '<button type="button" id="v10-drawer-close" class="btn btn-s btn-xs">✕</button>' +
        '</div>' +
        '<div class="v10-drawer-body">' +
          '<div style="background:var(--bg3);border:1px solid var(--border);border-radius:11px;padding:10px 12px">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;flex-wrap:wrap">' +
              '<span style="font-size:11px;font-weight:700;color:var(--text2)">Consumo real por jornada (' + _esc(cam) + ')</span>' +
              '<span style="font-size:10.5px;font-weight:700;color:' + (uFallas.length ? 'var(--amber)' : 'var(--green2)') + '">' + (uFallas.length ? (uFallas.length + ' falla abierta en Taller') : 'Sin fallas abiertas') + '</span>' +
            '</div>' +
            '<div id="v10-drawer-chart"></div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">' +
            '<div style="background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:9px 10px"><div style="font-size:10px;color:var(--text3);font-weight:700">CONSUMO</div><div style="font-size:15px;font-weight:800;margin-top:2px">' + Math.round(info ? info.cons : 0) + ' L</div></div>' +
            '<div style="background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:9px 10px"><div style="font-size:10px;color:var(--text3);font-weight:700">RECORRIDO</div><div style="font-size:15px;font-weight:800;margin-top:2px">' + Math.round(info ? info.km : 0) + ' km</div></div>' +
            '<div style="background:var(--bg3);border:1px solid var(--border);border-radius:10px;padding:9px 10px"><div style="font-size:10px;color:var(--text3);font-weight:700">DESVÍO</div><div style="font-size:15px;font-weight:800;margin-top:2px;color:' + (litF > 0 ? 'var(--red)' : 'var(--green2)') + '">' + (litF > 0 ? '+' + Math.round(litF) + ' L' : '0 L') + '</div></div>' +
          '</div>' +
          (uFallas.length ? '<div style="background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.35);border-left:3.5px solid #D97706;border-radius:10px;padding:10px 12px"><div style="font-size:11.5px;font-weight:700;color:var(--amber);margin-bottom:2px">Cruce automático con Taller (' + uFallas.length + ' falla abierta)</div><div style="font-size:11.5px;color:var(--text2);line-height:1.4">' + _esc(uFallas.map(function (f) { return f.label || f.descripcion || f.item_norm || 'Falla reportada'; }).join(' · ')) + '. Verificar antes de sancionar al chofer.</div></div>' : '') +
          '<div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.05em">Últimas jornadas de ' + _esc(cam) + '</div>' +
          '<div class="v10-tl">' +
            (jor.length ? jor.map(function (j) {
              var bad = uAnoms.some(function (a) { return a.fecha === j.fecha; });
              return '<div class="v10-tl-item' + (bad ? ' bad' : '') + '">' +
                '<div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700"><span>' + _esc(j.fecha || '—') + ' · ' + _esc(j.chofer || 'Sin chofer') + '</span><span>' + (j.consumo != null ? Math.round(j.consumo) + ' L' : '—') + '</span></div>' +
                '<div style="font-size:11px;color:var(--text3);margin-top:1px">Salida ' + (j.salida != null ? Math.round(j.salida) + ' L' : '—') + ' → Llegada ' + (j.llegada != null ? Math.round(j.llegada) + ' L' : '—') + ' · ' + Math.round(j.km || 0) + ' km</div>' +
              '</div>';
            }).join('') : '<div style="font-size:12px;color:var(--text3)">Sin jornadas detalladas</div>') +
          '</div>' +
        '</div>' +
        '<div class="v10-drawer-foot">' +
          '<button type="button" id="v10-dr-hist" class="btn btn-g btn-sm" style="flex:1">Ver Histórico Operativo</button>' +
          '<button type="button" id="v10-dr-gps" class="btn btn-s btn-sm">Mapa GPS</button>' +
        '</div>' +
      '</aside>';

    _drawerBackdrop.classList.add('open');
    var bClose = document.getElementById('v10-drawer-close');
    if (bClose) bClose.addEventListener('click', function () { _drawerBackdrop.classList.remove('open'); });
    var drChart = document.getElementById('v10-drawer-chart');
    if (drChart && window.MaxCharts) {
      var jOrd = jor.slice().reverse();
      window.MaxCharts.render(drChart, {
        type: 'bar',
        height: 118,
        labels: jOrd.map(function (j) { return String(j.fecha || '').slice(8, 10) + '/' + String(j.fecha || '').slice(5, 7); }),
        values: jOrd.map(function (j) { return Math.round(Number(j.consumo) || 0); }),
        barColors: jOrd.map(function (j) {
          var bad = uAnoms.some(function (a) { return a.fecha === j.fecha; });
          return bad ? '#DC2626' : '#10B981';
        }),
        unit: 'L',
        extras: jOrd.map(function (j) {
          var r = (j.consumo > 0 && j.km > 0) ? (j.km / j.consumo).toFixed(2).replace('.', ',') + ' km/L' : 'sin km/L';
          return Math.round(j.km || 0) + ' km · ' + r + (j.chofer ? (' · ' + j.chofer) : '');
        }),
        emptyText: 'Sin jornadas con consumo registrado en el período'
      });
    }
    var bHist = document.getElementById('v10-dr-hist');
    if (bHist) bHist.addEventListener('click', function () {
      _drawerBackdrop.classList.remove('open');
      if (typeof window.sp === 'function') window.sp('operativo');
      setTimeout(function () { if (typeof window.operVerHistoricoCam === 'function') window.operVerHistoricoCam(cam); }, 250);
    });
    var bGps = document.getElementById('v10-dr-gps');
    if (bGps) bGps.addEventListener('click', function () { window.location.href = 'mapa.html'; });
  }

  // ── BUSCADOR GLOBAL Ctrl+K (lee SOLO los #mi-* vivos en el DOM — Trap #14) ──
  var _cmdBackdrop = null, _cmdInput = null, _cmdList = null, _cmdItems = [], _cmdSel = 0;

  function _ensureCmdModal() {
    if (_cmdBackdrop) return;
    _cmdBackdrop = document.createElement('div');
    _cmdBackdrop.className = 'v10-cmd-backdrop';
    _cmdBackdrop.id = 'v10-cmd-backdrop';
    _cmdBackdrop.innerHTML =
      '<div class="v10-cmd-box">' +
        '<div class="v10-cmd-input-wrap">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text3)"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
          '<input type="text" class="v10-cmd-input" id="v10-cmd-input" placeholder="Ir a módulo o unidad (ej: combustible, nómina, bancos)..." autocomplete="off">' +
          '<span class="v10-kbd">ESC</span>' +
        '</div>' +
        '<div class="v10-cmd-list" id="v10-cmd-list"></div>' +
      '</div>';
    document.body.appendChild(_cmdBackdrop);
    _cmdInput = document.getElementById('v10-cmd-input');
    _cmdList = document.getElementById('v10-cmd-list');
    _cmdBackdrop.addEventListener('click', function (e) { if (e.target === _cmdBackdrop) _closeCmd(); });
    _cmdInput.addEventListener('input', _renderCmd);
    _cmdInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { _closeCmd(); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); _cmdSel = Math.min(_cmdItems.length - 1, _cmdSel + 1); _paintSel(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); _cmdSel = Math.max(0, _cmdSel - 1); _paintSel(); return; }
      if (e.key === 'Enter' && _cmdItems[_cmdSel]) { e.preventDefault(); _cmdItems[_cmdSel].run(); _closeCmd(); }
    });
  }

  function _collectCmdPool() {
    var pool = [];
    document.querySelectorAll('#nav-menu .menu-item[id^="mi-"]').forEach(function (el) {
      if (el.id === 'mi-cerrar-sesion' || el.id === 'mi-seguridad-2fa') return;
      if (getComputedStyle(el).display === 'none') return;
      pool.push({ label: _stripLeadingEmoji(el.textContent), tag: 'Módulo', run: function () { el.click(); } });
    });
    if (document.getElementById('mi-combustible') && typeof window.sp === 'function') {
      pool.push({ label: 'Auditoría de Combustible', tag: 'Combustible', run: function () { window.sp('aud-combustible'); } });
    }
    if (typeof window.KM_DATA !== 'undefined' && window.KM_DATA && document.getElementById('mi-operativo')) {
      Object.keys(window.KM_DATA).sort().slice(0, 40).forEach(function (cam) {
        pool.push({
          label: cam + ' — Ver histórico operativo',
          tag: 'Unidad',
          run: function () {
            if (typeof window.sp === 'function') window.sp('operativo');
            setTimeout(function () { if (typeof window.operVerHistoricoCam === 'function') window.operVerHistoricoCam(cam); }, 250);
          }
        });
      });
    }
    return pool;
  }

  function _renderCmd() {
    var q = (_cmdInput ? _cmdInput.value : '').trim().toLowerCase();
    var all = _collectCmdPool();
    _cmdItems = q ? all.filter(function (x) { return x.label.toLowerCase().indexOf(q) >= 0 || x.tag.toLowerCase().indexOf(q) >= 0; }) : all.slice(0, 12);
    _cmdSel = 0;
    if (!_cmdItems.length) {
      _cmdList.innerHTML = '<div style="padding:14px;text-align:center;font-size:12px;color:var(--text3)">Sin coincidencias</div>';
      return;
    }
    _cmdList.innerHTML = '';
    _cmdItems.forEach(function (item, idx) {
      var row = document.createElement('div');
      row.className = 'v10-cmd-item' + (idx === 0 ? ' sel' : '');
      row.innerHTML = '<span>' + _esc(item.label) + '</span><span class="v10-cmd-tag">' + _esc(item.tag) + '</span>';
      row.addEventListener('click', function () { item.run(); _closeCmd(); });
      _cmdList.appendChild(row);
    });
  }

  function _paintSel() {
    if (!_cmdList) return;
    Array.prototype.forEach.call(_cmdList.children, function (el, i) { el.classList.toggle('sel', i === _cmdSel); });
  }

  function _openCmd() {
    if (!document.body.classList.contains('v10-auth')) return;
    _ensureCmdModal();
    _cmdBackdrop.classList.add('open');
    _cmdInput.value = '';
    _renderCmd();
    setTimeout(function () { _cmdInput.focus(); }, 20);
  }

  function _closeCmd() {
    if (_cmdBackdrop) _cmdBackdrop.classList.remove('open');
  }

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') {
      e.preventDefault();
      if (_cmdBackdrop && _cmdBackdrop.classList.contains('open')) _closeCmd();
      else _openCmd();
    } else if (e.key === 'Escape' && _drawerBackdrop && _drawerBackdrop.classList.contains('open')) {
      _drawerBackdrop.classList.remove('open');
    }
  });

  // ── FASE 3: BANDEJA COLAPSABLE DE ALERTAS EN DASHBOARD GENERAL ──
  var _alBusy = false;
  function _compactDashAlerts() {
    var box = document.getElementById('dash-alertas');
    if (!box || _alBusy) return;
    if (box.querySelector('.v10-alert-tray')) return;
    var items = Array.prototype.slice.call(box.children).filter(function (el) {
      return el && el.nodeType === 1 && getComputedStyle(el).display !== 'none' && (el.textContent || '').trim().length > 0;
    });
    if (items.length < 2) return;
    _alBusy = true;
    try {
      var firstPreview = (items[0].textContent || '').replace(/\s+/g, ' ').trim();
      if (firstPreview.length > 92) firstPreview = firstPreview.slice(0, 90) + '…';
      var det = document.createElement('details');
      det.className = 'v10-alert-tray';
      var sum = document.createElement('summary');
      sum.innerHTML =
        '<span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>' + items.length + ' alertas activas</b> · <span style="font-weight:500;opacity:.9">' + _esc(firstPreview) + '</span></span>' +
        '<span style="font-size:11px;white-space:nowrap;opacity:.85">Ver todas (' + items.length + ') ▾</span>';
      var body = document.createElement('div');
      body.className = 'v10-alert-tray-body';
      items.forEach(function (el) { body.appendChild(el); });
      det.appendChild(sum);
      det.appendChild(body);
      box.innerHTML = '';
      box.appendChild(det);
    } finally {
      _alBusy = false;
    }
  }

  // ── MOTOR GLOBAL DE TOOLTIPS INTERACTIVOS PARA TODOS LOS GRÁFICOS SVG ──
  function _initChartTooltips() {
    if (document.getElementById('v10-chart-tip')) return;
    var tip = document.createElement('div');
    tip.id = 'v10-chart-tip';
    tip.className = 'v10-chart-tip';
    document.body.appendChild(tip);
    var activeEl = null;

    function showTip(el, clientX, clientY) {
      var t = el.getAttribute('data-tip-title') || '';
      var v = el.getAttribute('data-tip-val') || '';
      if (!t && !v) return;
      if (activeEl && activeEl !== el) activeEl.classList.remove('v10-active');
      activeEl = el;
      el.classList.add('v10-active');
      tip.innerHTML = '<div class="v10-ct-t">' + _esc(t) + '</div><div class="v10-ct-v">' + _esc(v) + '</div>';
      tip.style.display = 'block';
      var r = tip.getBoundingClientRect();
      var x = clientX + 14;
      var y = clientY - r.height - 12;
      if (x + r.width > window.innerWidth - 10) x = clientX - r.width - 14;
      if (x < 8) x = 8;
      if (y < 8) y = clientY + 16;
      tip.style.left = Math.round(x) + 'px';
      tip.style.top = Math.round(y) + 'px';
    }
    function hideTip() {
      if (activeEl) { activeEl.classList.remove('v10-active'); activeEl = null; }
      tip.style.display = 'none';
    }

    document.addEventListener('mousemove', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('.v10-svg-chart [data-tip-title]') : null;
      if (el) showTip(el, e.clientX, e.clientY);
      else if (activeEl) hideTip();
    }, { passive: true });

    document.addEventListener('mouseleave', hideTip, { passive: true });
    window.addEventListener('scroll', hideTip, { passive: true, capture: true });
    document.addEventListener('click', function (e) {
      if (!e.target || !e.target.closest || !e.target.closest('.v10-svg-chart')) hideTip();
    }, { passive: true });
    if (typeof window.sp === 'function' && !window.sp._v10TipWrapped) {
      var _origSp = window.sp;
      window.sp = function () { hideTip(); return _origSp.apply(this, arguments); };
      window.sp._v10TipWrapped = true;
    }

    document.addEventListener('touchstart', function (e) {
      var t0 = e.touches && e.touches[0];
      var el = e.target && e.target.closest ? e.target.closest('.v10-svg-chart [data-tip-title]') : null;
      if (el && t0) showTip(el, t0.clientX, t0.clientY);
      else if (activeEl) hideTip();
    }, { passive: true });
  }

  // ── MODAL ÚNICO DE BIENVENIDA FELIZ AÑO 2027 (1 sola vez tras login, hasta 15/01/2027) ──
  function _maybeShowNewYear2027() {
    try {
      if (!document.body.classList.contains('v10-auth')) return;
      if (document.getElementById('v10-ny-2027')) return;
      var hoy = (typeof window.fechaVE === 'function')
        ? window.fechaVE()
        : new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10);
      if (hoy < '2026-12-31' || hoy > '2027-01-15') return;
      var usr = (window.SESION && (window.SESION.user || window.SESION.nombre)) ? String(window.SESION.user || window.SESION.nombre).toLowerCase().replace(/[^a-z0-9]/g, '') : 'usr';
      var key = 'maxware_feliz_2027_visto_' + usr;
      if (localStorage.getItem(key) === '1' || localStorage.getItem('maxware_feliz_2027_visto') === '1') return;

      var cerrar = function () {
        try {
          localStorage.setItem(key, '1');
          localStorage.setItem('maxware_feliz_2027_visto', '1');
        } catch (e) {}
        var el = document.getElementById('v10-ny-2027');
        if (el) el.remove();
      };

      var ov = document.createElement('div');
      ov.id = 'v10-ny-2027';
      ov.className = 'v10-ny-backdrop';
      ov.innerHTML =
        '<div class="v10-ny-card" role="dialog" aria-modal="true" aria-label="Feliz Año Nuevo 2027">' +
          '<div class="v10-ny-hero">' +
            '<div class="v10-ny-badge">🎁 Regalo de Año Nuevo · Nueva Versión</div>' +
            '<h2 class="v10-ny-title">¡Feliz Año Nuevo 2027!</h2>' +
            '<div class="v10-ny-sub">Les deseamos un 2027 lleno de salud, orden y crecimiento para todo su equipo. Para arrancar el año con el pie derecho, les regalamos esta actualización completa del sistema:</div>' +
          '</div>' +
          '<div class="v10-ny-body">' +
            '<ul class="v10-ny-list">' +
              '<li><span>🎨</span><div><b>Diseño completamente renovado:</b> Modo Oscuro y Modo Claro, menú lateral moderno y buscador rápido (<code>Ctrl+K</code>).</div></li>' +
              '<li><span>📊</span><div><b>Gráficos 100 % interactivos:</b> pase el cursor o toque cualquier barra para ver cifras exactas y cambie períodos en vivo.</div></li>' +
              '<li><span>⚡</span><div><b>Pantallas más limpias y ágiles:</b> lo importante para decidir arriba y formularios ocasionales organizados en 1 clic.</div></li>' +
              '<li><span>🛡️</span><div><b>Mejoras en operación y control:</b> combustible, choferes, portería y avisos optimizados para el día a día.</div></li>' +
            '</ul>' +
            '<button type="button" id="v10-ny-ok" class="v10-ny-btn">✨ Comenzar 2027 con la nueva versión</button>' +
          '</div>' +
        '</div>';

      ov.addEventListener('click', function (e) { if (e.target === ov) cerrar(); });
      document.body.appendChild(ov);
      var btn = document.getElementById('v10-ny-ok');
      if (btn) btn.addEventListener('click', cerrar);
      var onEsc = function (e) {
        if (e.key === 'Escape') { document.removeEventListener('keydown', onEsc); cerrar(); }
      };
      document.addEventListener('keydown', onEsc);
    } catch (e) {}
  }

  function _boot() {
    _initChartTooltips();
    _enhanceTopbar();
    _syncAuthState();
    setTimeout(_maybeShowNewYear2027, 900);

    if (typeof MutationObserver !== 'undefined') {
      var lo = document.getElementById('login-overlay');
      if (lo) new MutationObserver(_syncAuthState).observe(lo, { attributes: true, attributeFilter: ['style', 'class'] });

      ['nav-logo-img', 'dash-logo'].forEach(function (id) {
        var im = document.getElementById(id);
        if (im) new MutationObserver(_syncBrandLogo).observe(im, { attributes: true, attributeFilter: ['src'] });
      });

      var acBody = document.getElementById('ac-cuerpo');
      if (acBody) new MutationObserver(_enhanceAuditoriaUltra).observe(acBody, { childList: true });

      var dashAl = document.getElementById('dash-alertas');
      if (dashAl) new MutationObserver(_compactDashAlerts).observe(dashAl, { childList: true });
    }
    _compactDashAlerts();

    setInterval(function () {
      if (!document.body.classList.contains('v10-auth')) return;
      _syncBrandLogo();
      _syncSideUser();
      _syncSideTanks();
      _syncFlotaPill();
      _syncBcvPill();
      _maybeShowNewYear2027();
    }, 2500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _boot);
  else _boot();
})();
