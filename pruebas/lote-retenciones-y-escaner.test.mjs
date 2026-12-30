import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const scanner = readFileSync('escaneo-documento.js', 'utf8')
const app = readFileSync('app.js', 'utf8')
const html = readFileSync('app.html', 'utf8')

test('escaneo-documento.js expone MaxwareDocScanner con auto-detección de bordes, 8 tiradores y modos escáner', () => {
  assert.ok(scanner.includes('function _detectarBordesDocumento('), 'Debe detectar bordes del documento automáticamente')
  assert.ok(scanner.includes('function _aplicarFiltroEscaneo('), 'Debe incluir filtros de escáner (color / B&N)')
  assert.ok(scanner.includes('global.MaxwareDocScanner = {'), 'Debe exponer MaxwareDocScanner globalmente')
  assert.ok(html.includes('escaneo-documento.js?v='), 'app.html debe cargar escaneo-documento.js')
})

test('app.js conecta MaxwareDocScanner en las 3 subidas nuevas y en el botón Recortar de facturas ya existentes', () => {
  const matches = app.match(/MaxwareDocScanner\.abrir\(/g) || []
  assert.ok(matches.length >= 4, 'Debe conectarse en facFotoElegida, _expSubirFotoFactura, _expSubirArchivoRet y _expRecortarFotoExistente')
  assert.ok(app.includes('async function _expRecortarFotoExistente('), 'Debe permitir recortar fotos ya existentes en CxP')
})

test('imprimirLoteRetenciones abre ventana síncrona, convierte PDFs a img liberando canvas, limpia @page y espera 100% imágenes', () => {
  const iIni = app.indexOf('async function imprimirLoteRetenciones(')
  const iFin = app.indexOf('function _retfBuscarCompaneras(')
  assert.ok(iIni > 0 && iFin > iIni, 'Debe localizar imprimirLoteRetenciones')
  const bloque = app.slice(iIni, iFin)
  assert.ok(bloque.indexOf("window.open('about:blank', '_blank')") < bloque.indexOf('await '), 'window.open debe ejecutarse antes del primer await')
  assert.ok(bloque.includes('cargarCxpAux()'), 'Debe garantizar que CXP_FACTURAS esté cargada antes de buscar facturas')
  assert.ok(bloque.includes('avisoAdjuntos') && bloque.includes('Soportes'), 'Debe mostrar diagnóstico de soportes en la carátula cuando falten archivos o facturas')
  assert.ok(bloque.includes('pdfjs-dist@3.11.174/build/pdf.min.js'), 'Debe renderizar PDFs archivados con pdf.js')
  assert.ok(bloque.includes('c.toDataURL("image/jpeg",0.92)') && bloque.includes('c.width=0;c.height=0;'), 'Debe convertir canvas PDF a <img> y liberar memoria GPU')
  assert.ok(!bloque.includes('zoom:0.84'), 'No debe usar zoom CSS incompatible con Firefox')
  assert.ok(bloque.includes(".replace(/@page\\s*\\{[^}]*\\}/gi, '')"), 'Debe limpiar @page de retStyles para no romper portrait')
  assert.ok(bloque.includes('agente_direccion: brandDir()'), 'Debe pasar agente_direccion (no agente_dir) a retHtmlIVA/ISLR')
  assert.ok(bloque.includes('retf-inc-fac') && bloque.includes('agregarPaginaFacturaSiAplica'), 'Debe incluir facturas adjuntas sin duplicar cuando tiene IVA e ISLR')
  assert.ok(html.includes('id="retf-inc-fac"') && html.includes('abrirLoteRetencionesDesdeLibro()'), 'HTML debe incluir casilla Incluir facturas y acceso directo desde Libro de Retenciones')
  assert.ok(bloque.includes('lote-btn-print') && !bloque.includes('setTimeout(go,5000)'), 'Debe esperar a todas las imágenes/PDFs sin cortar a los 5s')

  const iAbr = app.indexOf('async function abrirLoteRetencionesDesdeLibro(')
  const bloqueAbr = app.slice(iAbr, iIni)
  assert.ok(bloqueAbr.indexOf("window.open('about:blank', '_blank')") < bloqueAbr.indexOf('await '), 'abrirLoteRetencionesDesdeLibro debe abrir la ventana antes de await')
  assert.ok(bloqueAbr.includes('cargarCxpAux()') && bloqueAbr.includes('imprimirLoteRetenciones(preWin)'), 'Debe precargar CXP_FACTURAS y pasar preWin a imprimirLoteRetenciones')
})

test('Solo las retenciones salen siempre en horizontal (landscape) en PDF descargable, lote y expediente', () => {
  const iBlob = app.indexOf('async function _retGenerarPdfBlob(')
  const iBlobFin = app.indexOf('function _blobADescarga(', iBlob)
  const bBlob = app.slice(iBlob, iBlobFin)
  assert.ok(bBlob.includes("orientation: 'landscape'"), '_retGenerarPdfBlob debe generar PDFs en horizontal (landscape)')
  assert.ok(bBlob.includes('width:1020px') && bBlob.includes('windowWidth: 1020'), '_retGenerarPdfBlob debe usar ancho 1020px para landscape')

  const iLote = app.indexOf('async function imprimirLoteRetenciones(')
  const iLoteFin = app.indexOf('function _retfBuscarCompaneras(', iLote)
  const bLote = app.slice(iLote, iLoteFin)
  assert.ok(bLote.includes('@page ret-land{size:letter landscape;margin:6mm}') && bLote.includes('.lote-ret-page{page:ret-land'), 'Lote debe usar página nombrada landscape solo para retenciones')
  assert.ok(bLote.includes('@page{size:letter portrait;margin:6mm}'), 'Carátula y facturas del lote deben mantenerse en portrait')

  const iExp = app.indexOf('function _expImprimirCompleto(')
  const iExpFin = app.indexOf('async function _expEnlazarFactura(', iExp)
  const bExp = app.slice(iExp, iExpFin)
  assert.ok(bExp.includes('@page ret-land{size:letter landscape;margin:6mm;}') && bExp.includes('.exp-ret-page{page:ret-land}'), 'Expediente debe usar landscape solo para retenciones')
})
