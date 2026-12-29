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

test('app.js conecta MaxwareDocScanner en las 3 subidas de facturas y retenciones', () => {
  const matches = app.match(/MaxwareDocScanner\.abrir\(/g) || []
  assert.ok(matches.length >= 3, 'Debe conectarse en facFotoElegida, _expSubirFotoFactura y _expSubirArchivoRet')
})

test('imprimirLoteRetenciones abre ventana síncrona, renderiza PDFs con pdf.js, limpia @page y espera 100% imágenes', () => {
  const iIni = app.indexOf('async function imprimirLoteRetenciones()')
  const iFin = app.indexOf('function _retfBuscarCompaneras(')
  const bloque = app.slice(iIni, iFin)
  assert.ok(bloque.indexOf("window.open('about:blank', '_blank')") < bloque.indexOf('await '), 'window.open debe ejecutarse antes del primer await')
  assert.ok(bloque.includes('pdfjs-dist@3.11.174/build/pdf.min.js'), 'Debe renderizar PDFs archivados con pdf.js')
  assert.ok(bloque.includes(".replace(/@page\\s*\\{[^}]*\\}/gi, '')"), 'Debe limpiar @page de retStyles para no romper portrait')
  assert.ok(bloque.includes('agente_direccion: brandDir()'), 'Debe pasar agente_direccion (no agente_dir) a retHtmlIVA/ISLR')
  assert.ok(bloque.includes('lote-btn-print') && !bloque.includes('setTimeout(go,5000)'), 'Debe esperar a todas las imágenes/PDFs sin cortar a los 5s')
})
