/* ============================================================================
 * MAXWARE / FLOTAMAX v10 — APP SHELL ENHANCER (Zero-Risk Layer)
 * - No modifica lógica ni permisos; lee únicamente nodos vivos del DOM.
 * - Eventos enlazados vía addEventListener (100% compatible con test H1).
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

  function _stripLeadingEmoji(txt) {
    return String(txt || '').replace(/^[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F\u200D]+\s*/gu, '').trim();
  }

  function _enhanceSidebar() {
    var nav = document.getElementById('nav-menu');
    if (!nav) return;
    var inner = nav.firstElementChild;
    if (!inner) return;

    // 1) Marca al tope del sidebar
    if (!inner.querySelector('.v10-side-brand')) {
      var brand = document.createElement('div');
      brand.className = 'v10-side-brand';
      var brandName = (document.getElementById('brand-dash') && document.getElementById('brand-dash').textContent) || 'Betangar';
      var shortName = brandName.replace(/^Inversiones\s+/i, '').replace(/\s+C\.?A\.?$/i, '').trim() || 'Betangar';
      brand.innerHTML =
        '<div class="v10-side-mark">' + shortName.charAt(0).toUpperCase() + '</div>' +
        '<div><div class="v10-side-title">' + shortName + '</div><div class="v10-side-sub">FlotaMax OS</div></div>';
      inner.insertBefore(brand, inner.firstChild);
    }

    // 2) Reemplazar emojis de #mi-* por íconos SVG limpios (preservando id y onclick)
    inner.querySelectorAll('.menu-item').forEach(function (el) {
      if (el.getAttribute('data-v10-ico')) return;
      var clean = _stripLeadingEmoji(el.textContent);
      var paths = SVG_ICONS[el.id] || DEFAULT_ICO;
      el.innerHTML = _svg(paths) + '<span>' + clean + '</span>';
      el.setAttribute('data-v10-ico', '1');
    });

    // 3) Widget Tanques en vivo al pie del sidebar (solo si tiene acceso a combustible)
    if (!inner.querySelector('#v10-side-tanks') && document.getElementById('mi-combustible')) {
      var box = document.createElement('div');
      box.id = 'v10-side-tanks';
      box.className = 'v10-side-tanks';
      box.style.display = 'none';
      box.addEventListener('click', function () {
        if (typeof window.sp === 'function') window.sp('combustible');
      });
      var sep = inner.querySelector('#mi-seguridad-2fa');
      if (sep && sep.parentNode === inner) inner.insertBefore(box, sep);
      else inner.appendChild(box);
    }
  }

  function _syncSideTanks() {
    var box = document.getElementById('v10-side-tanks');
    if (!box) return;
    var s = window.SALDOS_TANQUES_GALPON;
    if (!s || !s.galpon_1 || !s.galpon_2) {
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
    box.innerHTML =
      '<div class="v10-st-head"><span>Tanques en vivo</span><span>' + tot.toLocaleString('es-VE') + ' L</span></div>' +
      '<div class="v10-st-row"><div class="v10-st-lbl"><span>Galpón 1</span><span>' + g1.toLocaleString('es-VE') + ' L · ' + p1 + '%</span></div><div class="v10-st-bar"><div class="v10-st-fill" style="width:' + p1 + '%;background:' + col(p1) + '"></div></div></div>' +
      '<div class="v10-st-row"><div class="v10-st-lbl"><span>Galpón 2</span><span>' + g2.toLocaleString('es-VE') + ' L · ' + p2 + '%</span></div><div class="v10-st-bar"><div class="v10-st-fill" style="width:' + p2 + '%;background:' + col(p2) + '"></div></div></div>';
    box.style.display = 'block';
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

    if (!document.getElementById('v10-bcv-pill')) {
      var pill = document.createElement('span');
      pill.id = 'v10-bcv-pill';
      pill.className = 'v10-bcv-pill';
      pill.style.display = 'none';
      right.insertBefore(pill, right.children[1] || null);
    }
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
      _syncBcvPill();
    }
  }

  // ── BUSCADOR GLOBAL Ctrl+K (lee SOLO los #mi-* vivos en el DOM — Trap #14) ──
  var _cmdBackdrop = null;
  var _cmdInput = null;
  var _cmdList = null;
  var _cmdItems = [];
  var _cmdSel = 0;

  function _ensureCmdModal() {
    if (_cmdBackdrop) return;
    _cmdBackdrop = document.createElement('div');
    _cmdBackdrop.className = 'v10-cmd-backdrop';
    _cmdBackdrop.id = 'v10-cmd-backdrop';
    _cmdBackdrop.innerHTML =
      '<div class="v10-cmd-box">' +
        '<div class="v10-cmd-input-wrap">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text3)"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
          '<input type="text" class="v10-cmd-input" id="v10-cmd-input" placeholder="Ir a módulo o unidad (ej: combustible, nómina, JAC-B001)..." autocomplete="off">' +
          '<span class="v10-kbd">ESC</span>' +
        '</div>' +
        '<div class="v10-cmd-list" id="v10-cmd-list"></div>' +
      '</div>';
    document.body.appendChild(_cmdBackdrop);
    _cmdInput = document.getElementById('v10-cmd-input');
    _cmdList = document.getElementById('v10-cmd-list');

    _cmdBackdrop.addEventListener('click', function (e) {
      if (e.target === _cmdBackdrop) _closeCmd();
    });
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
      var label = _stripLeadingEmoji(el.textContent);
      pool.push({ label: label, tag: 'Módulo', run: function () { el.click(); } });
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
            setTimeout(function () {
              if (typeof window.operVerHistoricoCam === 'function') window.operVerHistoricoCam(cam);
            }, 250);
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
      row.innerHTML = '<span>' + item.label.replace(/</g, '&lt;') + '</span><span class="v10-cmd-tag">' + item.tag + '</span>';
      row.addEventListener('click', function () { item.run(); _closeCmd(); });
      _cmdList.appendChild(row);
    });
  }

  function _paintSel() {
    if (!_cmdList) return;
    Array.prototype.forEach.call(_cmdList.children, function (el, i) {
      el.classList.toggle('sel', i === _cmdSel);
    });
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
    }
  });

  function _boot() {
    _enhanceTopbar();
    _syncAuthState();
    var lo = document.getElementById('login-overlay');
    if (lo && typeof MutationObserver !== 'undefined') {
      new MutationObserver(_syncAuthState).observe(lo, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    // Refrescar saldos de tanques y BCV suavemente cuando app.js los cargue
    setInterval(function () {
      if (!document.body.classList.contains('v10-auth')) return;
      _syncSideTanks();
      _syncBcvPill();
    }, 3000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _boot);
  else _boot();
})();
