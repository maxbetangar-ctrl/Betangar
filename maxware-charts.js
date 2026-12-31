/* ============================================================================
 * Maxware Charts Engine (v10) — Motor unificado de gráficos interactivos
 *
 * - Usa Chart.js local (`vendor/chart.umd.min.js`) con fallback automático a SVG
 * - 100% marca blanca: lee colores de las variables CSS activas (oscuro / claro)
 * - Destruye instancias previas antes de redibujar (cero "Canvas is already in use")
 * - Hidrata automáticamente contenedores marcados con `data-mc-chart`
 * - Soporta: line, bar, grouped_bar, donut, spark + drill-down seguro por rol
 * ============================================================================ */
(function () {
  'use strict';

  var _INSTANCES = Object.create(null);
  var _SEQ = 0;

  function _cssVar(name, fallback) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name);
      return (v && v.trim()) ? v.trim() : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function _isLight() {
    return document.documentElement.getAttribute('data-theme') === 'light';
  }

  function _palette() {
    var light = _isLight();
    return {
      light: light,
      text: _cssVar('--text', light ? '#0F172A' : '#F1F5F9'),
      text2: _cssVar('--text2', light ? '#334155' : '#94A3B8'),
      text3: _cssVar('--text3', light ? '#64748B' : '#64748B'),
      card: _cssVar('--card', light ? '#FFFFFF' : '#0F172A'),
      grid: light ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 163, 184, 0.12)',
      green: _cssVar('--green', '#10B981'),
      blue: _cssVar('--blue', '#3B82F6'),
      red: _cssVar('--red', '#EF4444'),
      amber: _cssVar('--amber', '#F59E0B'),
      tipBg: '#0F172A',
      tipBorder: light ? 'rgba(15, 44, 76, 0.35)' : 'rgba(16, 185, 129, 0.45)',
    };
  }

  function _fmtNum(n, dec) {
    var v = Number(n);
    if (!isFinite(v)) return '0';
    if (dec != null) return v.toLocaleString('es-VE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    if (Math.abs(v) >= 1000) return v.toLocaleString('es-VE', { maximumFractionDigits: 2 });
    return Number.isInteger(v) ? String(v) : v.toLocaleString('es-VE', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  }

  function _fmtVal(n, cfg) {
    var v = Number(n) || 0;
    var sign = v < 0 ? '-' : (cfg.showPlus && v > 0 ? '+' : '');
    var absTxt = _fmtNum(Math.abs(v), cfg.dec);
    var pref = cfg.prefix || '';
    var suf = cfg.unit ? (' ' + cfg.unit) : '';
    return sign + pref + absTxt + suf;
  }

  function _rgba(hex, alpha) {
    if (!hex || typeof hex !== 'string') return 'rgba(16,185,129,' + alpha + ')';
    if (hex.indexOf('rgba') === 0 || hex.indexOf('rgb') === 0) return hex;
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return 'rgba(16,185,129,' + alpha + ')';
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  function _destroyKey(key) {
    var old = _INSTANCES[key];
    if (old && old.chart) {
      try { old.chart.destroy(); } catch (e) {}
    }
    delete _INSTANCES[key];
  }

  function _pruneDetached() {
    Object.keys(_INSTANCES).forEach(function (k) {
      var entry = _INSTANCES[k];
      if (!entry || !entry.el || !document.body.contains(entry.el)) {
        _destroyKey(k);
      }
    });
  }

  // Drill-down seguro: solo navega si el rol tiene el módulo visible
  function _handleClick(cfg, idx) {
    if (!cfg || !cfg.drill) return;
    var lbl = (cfg.rawLabels && cfg.rawLabels[idx]) || (cfg.labels && cfg.labels[idx]) || '';
    if (!lbl) return;
    if (cfg.drill === 'cam_hist') {
      var mi = document.getElementById('mi-historico');
      if (mi && getComputedStyle(mi).display === 'none') return;
      if (typeof window.sp === 'function') {
        window.sp('historico');
        setTimeout(function () {
          var sel = document.getElementById('f-cam');
          if (sel) {
            var opt = Array.from(sel.options || []).find(function (o) {
              return o.value === lbl || o.value.indexOf(lbl) >= 0;
            });
            if (opt) {
              sel.value = opt.value;
              if (typeof window.renderHist === 'function') window.renderHist();
            }
          }
        }, 120);
      }
    }
  }

  function _buildConfig(cfg, pal, boxW) {
    var type = cfg.type || 'bar';
    var isMobile = window.innerWidth < 640;
    var isNarrow = isMobile || (boxW > 0 && boxW < 420);
    var baseTooltip = {
      enabled: true,
      backgroundColor: pal.tipBg,
      titleColor: '#94A3B8',
      bodyColor: '#F8FAFC',
      borderColor: pal.tipBorder,
      borderWidth: 1,
      padding: 10,
      cornerRadius: 9,
      displayColors: true,
      titleFont: { family: 'Inter, system-ui, sans-serif', size: 11, weight: '700' },
      bodyFont: { family: 'JetBrains Mono, monospace', size: 12.5, weight: '700' },
    };

    if (type === 'donut') {
      var vals = (cfg.values || []).map(function (v) { return Math.max(0, Number(v) || 0); });
      var total = vals.reduce(function (a, b) { return a + b; }, 0);
      return {
        type: 'doughnut',
        data: {
          labels: cfg.labels || [],
          datasets: [{
            data: vals,
            backgroundColor: cfg.colors || [pal.green, pal.red, pal.blue, pal.amber, '#8B5CF6', '#14B8A6'],
            borderColor: pal.card,
            borderWidth: 2,
            hoverOffset: 7,
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
          cutout: '58%',
          animation: { duration: 350 },
          plugins: {
            legend: {
              display: true,
              position: isNarrow ? 'bottom' : 'right',
              labels: {
                color: pal.text2,
                boxWidth: 10,
                boxHeight: 10,
                usePointStyle: true,
                pointStyle: 'circle',
                padding: isNarrow ? 10 : 12,
                font: { family: 'Inter, system-ui, sans-serif', size: 11.5, weight: '600' },
                generateLabels: function (chart) {
                  var d = chart.data;
                  var ds = d.datasets[0] || { data: [], backgroundColor: [] };
                  return (d.labels || []).map(function (lbl, i) {
                    var v = Number(ds.data[i]) || 0;
                    var pct = total > 0 ? Math.round((v / total) * 100) : 0;
                    var hidden = !chart.getDataVisibility(i);
                    return {
                      text: lbl + ' · ' + pct + '%',
                      fillStyle: ds.backgroundColor[i],
                      strokeStyle: ds.backgroundColor[i],
                      fontColor: pal.text2,
                      hidden: hidden,
                      index: i
                    };
                  });
                }
              }
            },
            tooltip: Object.assign({}, baseTooltip, {
              callbacks: {
                label: function (ctx) {
                  var v = Number(ctx.raw) || 0;
                  var pct = total > 0 ? Math.round((v / total) * 100) : 0;
                  return ' ' + ctx.label + ': ' + _fmtVal(v, cfg) + ' (' + pct + '%)';
                }
              }
            })
          }
        }
      };
    }

    if (type === 'grouped_bar') {
      var dsList = (cfg.datasets || []).map(function (ds, idx) {
        var col = ds.color || (idx === 0 ? pal.green : pal.blue);
        return {
          label: ds.label || ('Serie ' + (idx + 1)),
          data: (ds.values || []).map(function (v) { return Number(v) || 0; }),
          backgroundColor: _rgba(col, 0.85),
          hoverBackgroundColor: col,
          borderRadius: 5,
          borderSkipped: false,
          yAxisID: ds.yAxisID || 'y',
          maxBarThickness: 26,
        };
      });
      var hasY1 = dsList.some(function (d) { return d.yAxisID === 'y1'; });
      return {
        type: 'bar',
        data: { labels: cfg.labels || [], datasets: dsList },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
          animation: { duration: 350 },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: {
              display: true,
              position: 'top',
              align: 'end',
              labels: { color: pal.text2, boxWidth: 10, usePointStyle: true, pointStyle: 'rectRounded', font: { size: 11, weight: '600' } }
            },
            tooltip: Object.assign({}, baseTooltip, {
              callbacks: {
                label: function (ctx) {
                  var ds = (cfg.datasets && cfg.datasets[ctx.datasetIndex]) || {};
                  return ' ' + ctx.dataset.label + ': ' + _fmtVal(ctx.raw, ds);
                }
              }
            })
          },
          scales: Object.assign({
            x: {
              grid: { display: false },
              ticks: { color: pal.text3, font: { size: 10.5 }, maxRotation: 0 }
            },
            y: {
              beginAtZero: true,
              grid: { color: pal.grid },
              ticks: { color: pal.text3, font: { size: 10 }, maxTicksLimit: 5 }
            }
          }, hasY1 ? {
            y1: {
              position: 'right',
              beginAtZero: true,
              grid: { drawOnChartArea: false },
              ticks: { color: pal.text3, font: { size: 10 }, maxTicksLimit: 5 }
            }
          } : {})
        }
      };
    }

    if (type === 'spark') {
      var scol = cfg.color || pal.green;
      var svals = (cfg.values || []).map(function (v) { return Number(v) || 0; });
      return {
        type: 'line',
        data: {
          labels: cfg.labels || svals.map(function (_, i) { return String(i + 1); }),
          datasets: [{
            data: svals,
            borderColor: scol,
            backgroundColor: _rgba(scol, 0.14),
            borderWidth: 2,
            fill: true,
            tension: 0.35,
            pointRadius: 0,
            pointHoverRadius: 4,
            pointHoverBackgroundColor: scol,
            pointHoverBorderColor: pal.card,
            pointHoverBorderWidth: 1.5,
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
          animation: { duration: 300 },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: Object.assign({}, baseTooltip, {
              padding: 7,
              callbacks: {
                label: function (ctx) { return ' ' + _fmtVal(ctx.raw, cfg); }
              }
            })
          },
          scales: { x: { display: false }, y: { display: false, beginAtZero: true } }
        }
      };
    }

    // 'line' o 'bar'
    var isLine = type === 'line';
    var valsArr = (cfg.values || []).map(function (v) { return Number(v) || 0; });
    var mainCol = cfg.color || pal.green;
    var barColors = Array.isArray(cfg.barColors)
      ? cfg.barColors
      : valsArr.map(function (v) {
          if (cfg.negColor && v < 0) return cfg.negColor;
          return mainCol;
        });

    var datasets = [{
      label: cfg.label || cfg.unit || 'Valor',
      data: valsArr,
      borderColor: isLine ? mainCol : barColors,
      backgroundColor: isLine
        ? _rgba(mainCol, 0.15)
        : barColors.map(function (c) { return _rgba(c, 0.85); }),
      hoverBackgroundColor: isLine ? mainCol : barColors,
      borderWidth: isLine ? 2.4 : 0,
      fill: isLine,
      tension: isLine ? 0.32 : 0,
      borderRadius: isLine ? 0 : 6,
      borderSkipped: false,
      maxBarThickness: 34,
      pointRadius: isLine ? (valsArr.length > 16 ? 2.5 : 3.8) : 0,
      pointHoverRadius: isLine ? 6 : 0,
      pointBackgroundColor: isLine ? (cfg.pointColors || mainCol) : undefined,
      pointBorderColor: pal.card,
      pointBorderWidth: isLine ? 1.8 : 0,
    }];

    if (cfg.refValue != null && isFinite(Number(cfg.refValue)) && valsArr.length >= 2) {
      var refN = Number(cfg.refValue);
      datasets.push({
        type: 'line',
        label: cfg.refLabel || 'Promedio',
        data: valsArr.map(function () { return refN; }),
        borderColor: pal.text3,
        borderWidth: 1.4,
        borderDash: [5, 4],
        pointRadius: 0,
        pointHoverRadius: 0,
        fill: false,
      });
    }

    var totalSum = valsArr.reduce(function (a, b) { return a + Math.max(0, b); }, 0);

    return {
      type: isLine ? 'line' : 'bar',
      data: { labels: cfg.labels || [], datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        animation: { duration: 350 },
        interaction: { mode: 'index', intersect: false },
        onClick: cfg.drill ? function (_evt, elements) {
          if (elements && elements.length) _handleClick(cfg, elements[0].index);
        } : undefined,
        onHover: cfg.drill ? function (evt, elements) {
          var tgt = evt && evt.native && evt.native.target;
          if (tgt) tgt.style.cursor = (elements && elements.length) ? 'pointer' : 'default';
        } : undefined,
        plugins: {
          legend: { display: false },
          tooltip: Object.assign({}, baseTooltip, {
            callbacks: {
              title: function (items) {
                if (!items || !items.length) return '';
                var idx = items[0].dataIndex;
                return (cfg.rawLabels && cfg.rawLabels[idx]) || items[0].label || '';
              },
              label: function (ctx) {
                if (ctx.datasetIndex > 0) {
                  return ' ' + ctx.dataset.label + ': ' + _fmtVal(ctx.raw, cfg);
                }
                var v = Number(ctx.raw) || 0;
                var line = ' ' + _fmtVal(v, cfg);
                if (cfg.showShare && totalSum > 0 && v > 0) {
                  line += ' (' + Math.round((v / totalSum) * 100) + '%)';
                }
                if (cfg.showDelta && cfg.refValue > 0) {
                  var dp = Math.round(((v - cfg.refValue) / cfg.refValue) * 100);
                  line += ' · ' + (dp >= 0 ? '+' : '') + dp + '% vs prom.';
                }
                return line;
              },
              afterLabel: function (ctx) {
                if (ctx.datasetIndex > 0) return '';
                var ex = cfg.extras && cfg.extras[ctx.dataIndex];
                if (ex) return ' ' + ex;
                if (cfg.drill) return ' Clic para ver detalle';
                return '';
              }
            }
          })
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: pal.text3,
              font: { size: isMobile ? 9.5 : 10.5 },
              maxRotation: 0,
              autoSkip: true,
              maxTicksLimit: isMobile ? 7 : 14,
            }
          },
          y: {
            beginAtZero: !cfg.allowNegative,
            grid: { color: pal.grid },
            ticks: {
              color: pal.text3,
              font: { size: 10 },
              maxTicksLimit: 5,
              callback: function (val) {
                return (cfg.prefix || '') + _fmtNum(val);
              }
            }
          }
        }
      }
    };
  }

  function render(target, cfg) {
    if (typeof window.Chart === 'undefined') return false;
    var el = (typeof target === 'string') ? document.getElementById(target) : target;
    if (!el) return false;

    _pruneDetached();

    var vals = cfg.values || [];
    var hasDatasets = Array.isArray(cfg.datasets) && cfg.datasets.length > 0;
    var empty = false;
    if (cfg.type === 'donut') {
      empty = vals.reduce(function (a, b) { return a + Math.max(0, Number(b) || 0); }, 0) <= 0;
    } else if (hasDatasets) {
      empty = !cfg.labels || !cfg.labels.length;
    } else {
      empty = !vals.length;
    }

    var key = el.id || el.getAttribute('data-mc-key');
    if (!key) {
      key = 'mc_' + (++_SEQ);
      el.setAttribute('data-mc-key', key);
    }
    _destroyKey(key);

    if (empty) {
      el.innerHTML = '<div class="v10-chart-empty">' + (cfg.emptyText || 'Sin datos para este período') + '</div>';
      return true;
    }

    var h = Number(cfg.height) || (cfg.type === 'spark' ? 38 : (cfg.type === 'donut' ? 168 : 165));
    var cls = cfg.type === 'spark' ? 'v10-spark-wrap' : 'v10-chart-wrap';
    el.innerHTML = '<div class="' + cls + '" style="height:' + h + 'px"><canvas></canvas></div>' +
      (cfg.subtitle ? '<div class="v10-chart-sub">' + cfg.subtitle + '</div>' : '');

    var canvas = el.querySelector('canvas');
    if (!canvas) return false;

    var pal = _palette();
    var boxW = el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || window.innerWidth;
    var chartCfg = _buildConfig(cfg, pal, boxW);
    try {
      var chart = new window.Chart(canvas.getContext('2d'), chartCfg);
      _INSTANCES[key] = { el: el, cfg: cfg, chart: chart };
      return true;
    } catch (e) {
      if (window.console && console.warn) console.warn('[MaxCharts] error:', e);
      return false;
    }
  }

  function hydrate(root) {
    if (typeof window.Chart === 'undefined') return;
    var scope = root || document;
    var nodes = scope.querySelectorAll ? scope.querySelectorAll('[data-mc-chart]') : [];
    nodes.forEach(function (node) {
      if (node.getAttribute('data-mc-hydrated') === '1') return;
      var raw = node.getAttribute('data-mc-chart');
      if (!raw) return;
      try {
        var cfg = JSON.parse(raw);
        node.setAttribute('data-mc-hydrated', '1');
        render(node, cfg);
      } catch (e) {}
    });
  }

  function refreshTheme() {
    _pruneDetached();
    Object.keys(_INSTANCES).forEach(function (k) {
      var entry = _INSTANCES[k];
      if (entry && entry.el && entry.cfg) {
        render(entry.el, entry.cfg);
      }
    });
  }

  function resizeAll() {
    _pruneDetached();
    Object.keys(_INSTANCES).forEach(function (k) {
      var entry = _INSTANCES[k];
      if (entry && entry.chart) {
        try { entry.chart.resize(); } catch (e) {}
      }
    });
  }

  function _initObservers() {
    if (typeof MutationObserver === 'undefined') return;

    // 1) Re-colorear al cambiar entre modo oscuro y claro
    new MutationObserver(function () {
      refreshTheme();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    // 2) Hidratar automáticamente gráficos inyectados vía innerHTML (Financiero, etc.)
    var _hydTimer = null;
    new MutationObserver(function (muts) {
      var found = false;
      for (var i = 0; i < muts.length; i++) {
        if (muts[i].addedNodes && muts[i].addedNodes.length) { found = true; break; }
      }
      if (!found) return;
      if (_hydTimer) clearTimeout(_hydTimer);
      _hydTimer = setTimeout(function () { hydrate(document); }, 40);
    }).observe(document.body, { childList: true, subtree: true });

    // 3) Al abrir un <details> que contiene gráficos, forzar resize
    document.addEventListener('toggle', function (e) {
      var t = e.target;
      if (t && t.tagName === 'DETAILS' && t.open) {
        setTimeout(function () { hydrate(t); resizeAll(); }, 30);
      }
    }, true);

    // 4) Al cambiar de pantalla con sp(), redimensionar gráficos visibles
    if (typeof window.sp === 'function' && !window.sp._mcWrapped) {
      var _origSp = window.sp;
      window.sp = function () {
        var r = _origSp.apply(this, arguments);
        setTimeout(function () { hydrate(document); resizeAll(); }, 60);
        return r;
      };
      window.sp._mcWrapped = true;
    }
  }

  window.MaxCharts = {
    render: render,
    hydrate: hydrate,
    refreshTheme: refreshTheme,
    resizeAll: resizeAll,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { _initObservers(); hydrate(document); });
  } else {
    _initObservers();
    hydrate(document);
  }
})();
