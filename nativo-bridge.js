// ═══════════════════════════════════════════════════════════════════════════════
// nativo-bridge.js — Puente único PWA ↔ APK (Capacitor Android)
// Permite que el mismo código frontend corra hoy como PWA en Chrome y en paralelo
// dentro del APK Android (Capacitor), activando capacidades nativas cuando existen.
// ═══════════════════════════════════════════════════════════════════════════════
(function(global){
  'use strict';

  var wakeLockSentinel = null;

  function esNativo(){
    try {
      return !!(global.Capacitor && typeof global.Capacitor.isNativePlatform === 'function' && global.Capacitor.isNativePlatform());
    } catch (e) {
      return false;
    }
  }

  function plataforma(){
    if (!esNativo()) return 'pwa';
    try { return global.Capacitor.getPlatform() || 'android'; } catch (e) { return 'android'; }
  }

  // Mantiene la pantalla encendida en modo tablero (PWA con Wake Lock API o nativo)
  async function activarPantallaFija(activo){
    try {
      if (activo) {
        if ('wakeLock' in navigator && !wakeLockSentinel) {
          wakeLockSentinel = await navigator.wakeLock.request('screen');
          wakeLockSentinel.addEventListener('release', function(){ wakeLockSentinel = null; });
        }
      } else if (wakeLockSentinel) {
        await wakeLockSentinel.release();
        wakeLockSentinel = null;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  // Alerta local: usa LocalNotifications de Capacitor si está en APK; en PWA usa vibración + toast
  async function notificarAlerta(titulo, cuerpo){
    try {
      if (esNativo() && global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins.LocalNotifications) {
        var LN = global.Capacitor.Plugins.LocalNotifications;
        await LN.schedule({
          notifications: [{
            id: Math.floor(Date.now() % 2000000000),
            title: String(titulo || 'Betangar'),
            body: String(cuerpo || ''),
            schedule: { at: new Date(Date.now() + 200) }
          }]
        });
        return true;
      }
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      return false;
    } catch (e) {
      return false;
    }
  }

  // Posición GPS rápida: usa plugin Geolocation de Capacitor si está en APK, o navigator.geolocation en PWA
  function obtenerGPS(onOk, onErr){
    try {
      if (esNativo() && global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins.Geolocation) {
        global.Capacitor.Plugins.Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 8000 })
          .then(function(pos){
            if (onOk) onOk({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy, speed: pos.coords.speed });
          })
          .catch(function(err){ if (onErr) onErr(err); });
        return;
      }
    } catch (e) {}

    if (!navigator.geolocation) { if (onErr) onErr(new Error('Sin GPS')); return; }
    navigator.geolocation.getCurrentPosition(
      function(pos){
        if (onOk) onOk({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy, speed: pos.coords.speed });
      },
      function(err){ if (onErr) onErr(err); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
    );
  }

  global.MaxwareBridge = {
    esNativo: esNativo,
    plataforma: plataforma,
    activarPantallaFija: activarPantallaFija,
    notificarAlerta: notificarAlerta,
    obtenerGPS: obtenerGPS
  };
})(window);
