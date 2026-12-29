// ════════════════════════════════════════════════════════════════════════════════════════════
// ESCÁNER INTELIGENTE DE DOCUMENTOS Y FACTURAS — MAXWARE (CamScanner-style, cero dependencias)
//
// Capacidades:
//   1. Detección automática de bordes del documento (contraste hoja vs escritorio + densidad de
//      trazos escritos) para encuadrar automáticamente la factura y descartar el entorno.
//   2. Marco interactivo con 8 tiradores táctiles/mouse (4 esquinas + 4 márgenes) para ajustar
//      fácilmente cada lado antes de subir.
//   3. Rotación 90°, Auto-bordes y 3 modos de escaneo en vivo:
//      · Documento Color (aclara fondo + resalta texto, conserva logos/sellos)
//      · Escáner B&N (alto contraste limpio ideal para impresión en lote)
//      · Original (solo recorte)
//   4. Devuelve un `File` JPEG optimizado (máx 1600px) listo para subir a Supabase Storage.
// ════════════════════════════════════════════════════════════════════════════════════════════
(function (global) {
  'use strict';

  function _esImagen(file) {
    if (!file) return false;
    var nom = String(file.name || '').toLowerCase();
    if (/\.pdf$/i.test(nom) || file.type === 'application/pdf') return false;
    return /^image\//i.test(file.type || '') || /\.(jpe?g|png|webp|bmp|heic|heif)$/i.test(nom);
  }

  // Detecta el rectángulo más probable del documento/texto en [0..1] (x1, y1, x2, y2)
  function _detectarBordesDocumento(canvas) {
    var sw = Math.min(280, canvas.width);
    var sh = Math.max(40, Math.round(canvas.height * (sw / canvas.width)));
    var tmp = document.createElement('canvas');
    tmp.width = sw;
    tmp.height = sh;
    var tctx = tmp.getContext('2d', { willReadFrequently: true });
    tctx.drawImage(canvas, 0, 0, sw, sh);
    var img = tctx.getImageData(0, 0, sw, sh).data;

    // 1. Estimar color promedio del borde exterior (escritorio/fondo)
    var bR = 0, bG = 0, bB = 0, bCnt = 0;
    var margen = Math.max(3, Math.round(Math.min(sw, sh) * 0.04));
    for (var y = 0; y < sh; y++) {
      for (var x = 0; x < sw; x++) {
        if (x < margen || x >= sw - margen || y < margen || y >= sh - margen) {
          var idx = (y * sw + x) * 4;
          bR += img[idx]; bG += img[idx + 1]; bB += img[idx + 2]; bCnt++;
        }
      }
    }
    bR /= (bCnt || 1); bG /= (bCnt || 1); bB /= (bCnt || 1);
    var bLum = 0.299 * bR + 0.587 * bG + 0.114 * bB;

    // 2. Calcular mapa de luminancia + diferencia contra fondo + gradiente (texto/líneas)
    var lum = new Float32Array(sw * sh);
    var docMask = new Uint8Array(sw * sh);
    for (var y2 = 0; y2 < sh; y2++) {
      for (var x2 = 0; x2 < sw; x2++) {
        var p = y2 * sw + x2;
        var i4 = p * 4;
        var r = img[i4], g = img[i4 + 1], b = img[i4 + 2];
        var l = 0.299 * r + 0.587 * g + 0.114 * b;
        lum[p] = l;
        var distFondo = Math.abs(r - bR) + Math.abs(g - bG) + Math.abs(b - bB);
        var sat = Math.max(r, g, b) - Math.min(r, g, b);
        // Píxel parece hoja blanca/clara diferente del escritorio
        if ((l > bLum + 24 && distFondo > 48 && sat < 65) || (distFondo > 95 && l > 120)) {
          docMask[p] = 1;
        }
      }
    }

    // 3. También sumar densidad de bordes de texto (gradiente alto) con peso fuerte para reconocer
    //    lo escrito incluso cuando la factura está sobre un escritorio claro o blanco
    var rowScore = new Float32Array(sh);
    var colScore = new Float32Array(sw);
    for (var y3 = 1; y3 < sh - 1; y3++) {
      for (var x3 = 1; x3 < sw - 1; x3++) {
        var pp = y3 * sw + x3;
        var gx = Math.abs(lum[pp + 1] - lum[pp - 1]);
        var gy = Math.abs(lum[pp + sw] - lum[pp - sw]);
        var gTot = gx + gy;
        var edge = gTot > 38 ? 2.6 : (gTot > 22 ? 1.1 : 0);
        var val = docMask[pp] + edge;
        rowScore[y3] += val;
        colScore[x3] += val;
      }
    }

    var maxRow = 0, maxCol = 0;
    for (var rI = 0; rI < sh; rI++) if (rowScore[rI] > maxRow) maxRow = rowScore[rI];
    for (var cI = 0; cI < sw; cI++) if (colScore[cI] > maxCol) maxCol = colScore[cI];
    if (maxRow < sw * 0.12 || maxCol < sh * 0.12) {
      return { x1: 0.04, y1: 0.04, x2: 0.96, y2: 0.96 };
    }

    var thRow = maxRow * 0.24;
    var thCol = maxCol * 0.24;
    var top = 0, bot = sh - 1, left = 0, right = sw - 1;
    while (top < sh * 0.45 && rowScore[top] < thRow) top++;
    while (bot > sh * 0.55 && rowScore[bot] < thRow) bot--;
    while (left < sw * 0.45 && colScore[left] < thCol) left++;
    while (right > sw * 0.55 && colScore[right] < thCol) right--;

    // Añadir 1.5% de margen de seguridad para no morder bordes de la factura
    var padX = Math.round(sw * 0.015);
    var padY = Math.round(sh * 0.015);
    left = Math.max(0, left - padX);
    right = Math.min(sw - 1, right + padX);
    top = Math.max(0, top - padY);
    bot = Math.min(sh - 1, bot + padY);

    var areaRatio = ((right - left) * (bot - top)) / (sw * sh);
    if (areaRatio < 0.12 || areaRatio > 0.97) {
      return { x1: 0.04, y1: 0.04, x2: 0.96, y2: 0.96 };
    }
    return {
      x1: left / sw,
      y1: top / sh,
      x2: right / sw,
      y2: bot / sh,
    };
  }

  // Aplica filtro visual de escáner (color mejorado o B&N alto contraste) sobre ImageData
  function _aplicarFiltroEscaneo(ctx, w, h, modo) {
    if (modo === 'original') return;
    var imgData = ctx.getImageData(0, 0, w, h);
    var d = imgData.data;
    // Estimar percentil alto de luminancia (punto blanco del papel)
    var hist = new Uint32Array(256);
    var step = Math.max(1, Math.floor((w * h) / 25000));
    var totalM = 0;
    for (var i = 0; i < d.length; i += 4 * step) {
      var l = Math.min(255, Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
      hist[l]++; totalM++;
    }
    var acum = 0, blanco = 225, negro = 45;
    for (var v = 255; v >= 0; v--) {
      acum += hist[v];
      if (acum >= totalM * 0.15) { blanco = Math.max(150, v); break; }
    }
    acum = 0;
    for (var v2 = 0; v2 < 256; v2++) {
      acum += hist[v2];
      if (acum >= totalM * 0.03) { negro = Math.min(110, v2); break; }
    }
    var rango = Math.max(40, blanco - negro);

    if (modo === 'color') {
      // Documento Color: aclara el papel a blanco limpio preservando tinta tenue (tickets térmicos) y sellos
      for (var k = 0; k < d.length; k += 4) {
        var r = ((d[k] - negro) / rango) * 255;
        var g = ((d[k + 1] - negro) / rango) * 255;
        var b = ((d[k + 2] - negro) / rango) * 255;
        r = r > 234 ? 255 : (r < 0 ? 0 : r);
        g = g > 234 ? 255 : (g < 0 ? 0 : g);
        b = b > 234 ? 255 : (b < 0 ? 0 : b);
        d[k] = r; d[k + 1] = g; d[k + 2] = b;
      }
    } else if (modo === 'bn') {
      // Escáner B&N: papel blanco puro + texto negro nítido para impresión
      for (var j = 0; j < d.length; j += 4) {
        var lum = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
        var norm = ((lum - negro) / rango) * 255;
        // Contraste tipo documento impreso
        var out = norm > 188 ? 255 : (norm < 72 ? Math.max(0, norm * 0.55) : ((norm - 72) / 116) * 230 + 25);
        out = out < 0 ? 0 : (out > 255 ? 255 : out);
        d[j] = out; d[j + 1] = out; d[j + 2] = out;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  function _cargarImagenDesdeFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen')); };
      img.src = url;
    });
  }

  function _canvasRotado(img, grados) {
    var rad = ((grados % 360) + 360) % 360;
    var maxDim = 2000;
    var iw = img.naturalWidth || img.width;
    var ih = img.naturalHeight || img.height;
    var esc = Math.min(1, maxDim / Math.max(iw, ih));
    var w = Math.round(iw * esc);
    var h = Math.round(ih * esc);
    var c = document.createElement('canvas');
    if (rad === 90 || rad === 270) { c.width = h; c.height = w; }
    else { c.width = w; c.height = h; }
    var ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rad * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    return c;
  }

  function abrir(file, opts) {
    opts = opts || {};
    if (!_esImagen(file)) return Promise.resolve(file);

    return new Promise(function (resolve) {
      _cargarImagenDesdeFile(file).then(function (img) {
        var rotacion = 0;
        var modo = opts.modoInicial || 'color'; // 'color' | 'bn' | 'original'
        var srcCanvas = _canvasRotado(img, rotacion);
        var crop = _detectarBordesDocumento(srcCanvas);

        // Overlay full-screen móvil y PC
        var ov = document.createElement('div');
        ov.id = 'mx-scanner-overlay';
        ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(10,16,28,.94);display:flex;flex-direction:column;font-family:Segoe UI,system-ui,sans-serif;color:#fff;user-select:none;-webkit-user-select:none;touch-action:none';

        ov.innerHTML = ''
          + '<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#0f2544;border-bottom:2px solid #7dc941;gap:8px;flex-wrap:wrap">'
          +   '<div><div style="font-weight:800;font-size:14px">📄 Escáner y Recorte de Documento</div>'
          +   '<div style="font-size:11px;opacity:.8">Arrastra las esquinas o los bordes para encuadrar solo la factura</div></div>'
          +   '<button type="button" id="mx-sc-cancel" style="background:transparent;border:1px solid rgba(255,255,255,.35);color:#fff;border-radius:6px;padding:6px 12px;font-size:12px;cursor:pointer">Cancelar</button>'
          + '</div>'
          + '<div id="mx-sc-stage" style="flex:1;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:14px;min-height:240px">'
          +   '<canvas id="mx-sc-canvas" style="max-width:100%;max-height:100%;border-radius:6px;box-shadow:0 8px 28px rgba(0,0,0,.55);touch-action:none"></canvas>'
          + '</div>'
          + '<div style="background:#0f2544;padding:10px 12px;border-top:1px solid rgba(255,255,255,.15);display:flex;flex-direction:column;gap:8px">'
          +   '<div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap">'
          +     '<button type="button" id="mx-sc-rot" style="background:#1e3a5f;color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:6px;padding:7px 11px;font-size:12px;font-weight:600;cursor:pointer">🔄 Rotar 90°</button>'
          +     '<button type="button" id="mx-sc-auto" style="background:#1e3a5f;color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:6px;padding:7px 11px;font-size:12px;font-weight:600;cursor:pointer">✨ Auto-bordes</button>'
          +     '<button type="button" data-modo="color" class="mx-sc-modo" style="background:#7dc941;color:#0f2544;border:none;border-radius:6px;padding:7px 11px;font-size:12px;font-weight:700;cursor:pointer">🎨 Doc. Color</button>'
          +     '<button type="button" data-modo="bn" class="mx-sc-modo" style="background:#1e3a5f;color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:6px;padding:7px 11px;font-size:12px;font-weight:600;cursor:pointer">🪄 Escáner B&amp;N</button>'
          +     '<button type="button" data-modo="original" class="mx-sc-modo" style="background:#1e3a5f;color:#fff;border:1px solid rgba(255,255,255,.22);border-radius:6px;padding:7px 11px;font-size:12px;font-weight:600;cursor:pointer">📷 Original</button>'
          +   '</div>'
          +   '<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">'
          +     '<button type="button" id="mx-sc-raw" style="background:transparent;color:#cbd5e1;border:1px solid rgba(255,255,255,.25);border-radius:7px;padding:9px 14px;font-size:12px;cursor:pointer">Subir completa sin recortar</button>'
          +     '<button type="button" id="mx-sc-ok" style="background:#7dc941;color:#0f2544;border:none;border-radius:7px;padding:9px 22px;font-size:13px;font-weight:800;cursor:pointer">✅ Usar recorte y subir</button>'
          +   '</div>'
          + '</div>';

        document.body.appendChild(ov);

        var cv = ov.querySelector('#mx-sc-canvas');
        var ctx = cv.getContext('2d');
        var previewCanvas = document.createElement('canvas');

        function actualizarPreviewFiltro() {
          previewCanvas.width = srcCanvas.width;
          previewCanvas.height = srcCanvas.height;
          var pctx = previewCanvas.getContext('2d', { willReadFrequently: true });
          pctx.drawImage(srcCanvas, 0, 0);
          _aplicarFiltroEscaneo(pctx, previewCanvas.width, previewCanvas.height, modo);
        }

        function dibujar() {
          var stage = ov.querySelector('#mx-sc-stage');
          var maxW = Math.max(240, stage.clientWidth - 28);
          var maxH = Math.max(200, stage.clientHeight - 28);
          var sc = Math.min(maxW / previewCanvas.width, maxH / previewCanvas.height, 1);
          var dw = Math.round(previewCanvas.width * sc);
          var dh = Math.round(previewCanvas.height * sc);
          if (cv.width !== dw || cv.height !== dh) { cv.width = dw; cv.height = dh; }

          ctx.clearRect(0, 0, dw, dh);
          ctx.drawImage(previewCanvas, 0, 0, dw, dh);

          var x1 = Math.round(crop.x1 * dw);
          var y1 = Math.round(crop.y1 * dh);
          var x2 = Math.round(crop.x2 * dw);
          var y2 = Math.round(crop.y2 * dh);

          // Máscara oscura fuera del recorte
          ctx.fillStyle = 'rgba(8, 14, 24, 0.58)';
          ctx.fillRect(0, 0, dw, y1);
          ctx.fillRect(0, y2, dw, dh - y2);
          ctx.fillRect(0, y1, x1, y2 - y1);
          ctx.fillRect(x2, y1, dw - x2, y2 - y1);

          // Cuadrícula guía interior (tercios)
          ctx.strokeStyle = 'rgba(125, 201, 65, 0.35)';
          ctx.lineWidth = 1;
          var cw = x2 - x1, ch = y2 - y1;
          ctx.beginPath();
          ctx.moveTo(x1 + cw / 3, y1); ctx.lineTo(x1 + cw / 3, y2);
          ctx.moveTo(x1 + (cw * 2) / 3, y1); ctx.lineTo(x1 + (cw * 2) / 3, y2);
          ctx.moveTo(x1, y1 + ch / 3); ctx.lineTo(x2, y1 + ch / 3);
          ctx.moveTo(x1, y1 + (ch * 2) / 3); ctx.lineTo(x2, y1 + (ch * 2) / 3);
          ctx.stroke();

          // Borde principal del recorte
          ctx.strokeStyle = '#7dc941';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(x1, y1, cw, ch);

          // 8 tiradores (4 esquinas + 4 centros de borde)
          var pts = [
            [x1, y1], [x2, y1], [x1, y2], [x2, y2],
            [(x1 + x2) / 2, y1], [(x1 + x2) / 2, y2], [x1, (y1 + y2) / 2], [x2, (y1 + y2) / 2]
          ];
          pts.forEach(function (pt, idx) {
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], idx < 4 ? 10 : 8, 0, Math.PI * 2);
            ctx.fillStyle = idx < 4 ? '#7dc941' : '#ffffff';
            ctx.fill();
            ctx.strokeStyle = '#0f2544';
            ctx.lineWidth = 2;
            ctx.stroke();
          });
        }

        actualizarPreviewFiltro();
        dibujar();

        // Interacción de arrastre (mouse + táctil con Pointer Events)
        var dragMode = null; // 'tl','tr','bl','br','t','b','l','r','move'
        var startPt = null;
        var startCrop = null;

        function getNormPt(ev) {
          var rect = cv.getBoundingClientRect();
          return {
            x: Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width)),
            y: Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height)),
            px: ev.clientX - rect.left,
            py: ev.clientY - rect.top,
            w: rect.width,
            h: rect.height,
          };
        }

        function detectarHandle(pt) {
          var x1 = crop.x1 * pt.w, y1 = crop.y1 * pt.h, x2 = crop.x2 * pt.w, y2 = crop.y2 * pt.h;
          var hit = 24;
          var near = function (ax, ay) { return Math.hypot(pt.px - ax, pt.py - ay) <= hit; };
          if (near(x1, y1)) return 'tl';
          if (near(x2, y1)) return 'tr';
          if (near(x1, y2)) return 'bl';
          if (near(x2, y2)) return 'br';
          if (Math.abs(pt.py - y1) <= hit && pt.px > x1 && pt.px < x2) return 't';
          if (Math.abs(pt.py - y2) <= hit && pt.px > x1 && pt.px < x2) return 'b';
          if (Math.abs(pt.px - x1) <= hit && pt.py > y1 && pt.py < y2) return 'l';
          if (Math.abs(pt.px - x2) <= hit && pt.py > y1 && pt.py < y2) return 'r';
          if (pt.px > x1 && pt.px < x2 && pt.py > y1 && pt.py < y2) return 'move';
          return null;
        }

        cv.addEventListener('pointerdown', function (ev) {
          var pt = getNormPt(ev);
          dragMode = detectarHandle(pt);
          if (!dragMode) return;
          startPt = pt;
          startCrop = { x1: crop.x1, y1: crop.y1, x2: crop.x2, y2: crop.y2 };
          try { cv.setPointerCapture(ev.pointerId); } catch (_e) {}
          ev.preventDefault();
        });

        cv.addEventListener('pointermove', function (ev) {
          var pt = getNormPt(ev);
          if (!dragMode) {
            var h = detectarHandle(pt);
            cv.style.cursor = h === 'move' ? 'move'
              : (h === 'tl' || h === 'br') ? 'nwse-resize'
              : (h === 'tr' || h === 'bl') ? 'nesw-resize'
              : (h === 't' || h === 'b') ? 'ns-resize'
              : (h === 'l' || h === 'r') ? 'ew-resize' : 'default';
            return;
          }
          var dx = pt.x - startPt.x, dy = pt.y - startPt.y;
          var minSz = 0.08;
          if (dragMode === 'move') {
            var w = startCrop.x2 - startCrop.x1, h2 = startCrop.y2 - startCrop.y1;
            var nx1 = Math.max(0, Math.min(1 - w, startCrop.x1 + dx));
            var ny1 = Math.max(0, Math.min(1 - h2, startCrop.y1 + dy));
            crop.x1 = nx1; crop.x2 = nx1 + w; crop.y1 = ny1; crop.y2 = ny1 + h2;
          } else {
            if (dragMode.indexOf('l') >= 0) crop.x1 = Math.max(0, Math.min(startCrop.x2 - minSz, startCrop.x1 + dx));
            if (dragMode.indexOf('r') >= 0) crop.x2 = Math.min(1, Math.max(startCrop.x1 + minSz, startCrop.x2 + dx));
            if (dragMode.indexOf('t') >= 0) crop.y1 = Math.max(0, Math.min(startCrop.y2 - minSz, startCrop.y1 + dy));
            if (dragMode.indexOf('b') >= 0) crop.y2 = Math.min(1, Math.max(startCrop.y1 + minSz, startCrop.y2 + dy));
          }
          dibujar();
          ev.preventDefault();
        });

        function finArrastre() { dragMode = null; }
        cv.addEventListener('pointerup', finArrastre);
        cv.addEventListener('pointercancel', finArrastre);
        var onResize = function () { dibujar(); };
        window.addEventListener('resize', onResize);

        function cerrar(resultado) {
          window.removeEventListener('resize', onResize);
          if (ov.parentNode) ov.parentNode.removeChild(ov);
          resolve(resultado);
        }

        // Botones de barra
        ov.querySelector('#mx-sc-cancel').onclick = function () { cerrar(null); };
        ov.querySelector('#mx-sc-raw').onclick = function () { cerrar(file); };
        ov.querySelector('#mx-sc-rot').onclick = function () {
          rotacion = (rotacion + 90) % 360;
          srcCanvas = _canvasRotado(img, rotacion);
          crop = _detectarBordesDocumento(srcCanvas);
          actualizarPreviewFiltro();
          dibujar();
        };
        ov.querySelector('#mx-sc-auto').onclick = function () {
          crop = _detectarBordesDocumento(srcCanvas);
          dibujar();
        };
        Array.prototype.slice.call(ov.querySelectorAll('.mx-sc-modo')).forEach(function (b) {
          b.onclick = function () {
            modo = b.getAttribute('data-modo') || 'color';
            Array.prototype.slice.call(ov.querySelectorAll('.mx-sc-modo')).forEach(function (x) {
              var act = x.getAttribute('data-modo') === modo;
              x.style.background = act ? '#7dc941' : '#1e3a5f';
              x.style.color = act ? '#0f2544' : '#fff';
              x.style.fontWeight = act ? '700' : '600';
            });
            actualizarPreviewFiltro();
            dibujar();
          };
        });

        ov.querySelector('#mx-sc-ok').onclick = function () {
          var sx = Math.round(crop.x1 * srcCanvas.width);
          var sy = Math.round(crop.y1 * srcCanvas.height);
          var sw = Math.max(20, Math.round((crop.x2 - crop.x1) * srcCanvas.width));
          var sh = Math.max(20, Math.round((crop.y2 - crop.y1) * srcCanvas.height));
          var maxOut = 1600;
          var escOut = Math.min(1, maxOut / Math.max(sw, sh));
          var outW = Math.round(sw * escOut);
          var outH = Math.round(sh * escOut);
          var outC = document.createElement('canvas');
          outC.width = outW; outC.height = outH;
          var octx = outC.getContext('2d', { willReadFrequently: true });
          octx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, outW, outH);
          _aplicarFiltroEscaneo(octx, outW, outH, modo);
          outC.toBlob(function (blob) {
            if (!blob) { cerrar(file); return; }
            var baseNom = String(file.name || 'documento').replace(/\.[^.]+$/, '');
            var nuevoFile = new File([blob], baseNom + '_escaneado.jpg', { type: 'image/jpeg' });
            cerrar(nuevoFile);
          }, 'image/jpeg', 0.88);
        };
      }).catch(function () {
        resolve(file);
      });
    });
  }

  global.MaxwareDocScanner = {
    abrir: abrir,
    esImagen: _esImagen,
    detectarBordesDocumento: _detectarBordesDocumento,
  };
})(typeof window !== 'undefined' ? window : globalThis);
