// ═══════════════════════════════════════════════════════════════════════════════
// ETIQUETA DE EMPRESA EN LA COLA COMPARTIDA — aislamiento entre marcas
//
// 🔴 POR QUÉ EXISTE (12/12/2026). En `Maxware-Principal` (`hrkjddehqnzcqwlkklqm`)
//    conviven `Inversiones Betangar C.A.` (`configuracion.wassenger.etiqueta` =
//    `♻️ Betangar`) y la mesa transversal de `Servicio Técnico — Maxware`
//    (`wa-autoreply` / `avisar-a.mjs`, que encolan con `tipo = 'soporte-*'`).
//    Medido en `cola_mensajes`: las filas #10437 (a Elicindo Pérez, FLOTILLA S.A.)
//    y #10928 (a Alejandra, sobre FLOTILLA/Tony Gas) salieron con el prefijo
//    `♻️ Betangar: ...` porque `conEtiqueta` no miraba `m.tipo`.
//
// ⛔ REGLA: un mensaje transversal de soporte/torre o de otro producto que
//    comparte la base Principal NUNCA recibe la etiqueta operativa de la flota
//    anfitriona. Los avisos operativos propios (`chofer`, `alerta`, `recordatorio`,
//    `acceso`, etc.) sí conservan su etiqueta.
// ═══════════════════════════════════════════════════════════════════════════════

const TIPO_AJENO_A_ETIQUETA_LOCAL = /^(?:soporte|torre|geppetto|ranita|maxcanchas|maxrecuerda|maxware)(?:[-_]|$)/i;

export function esTipoSinEtiquetaLocal(tipo: unknown): boolean {
  return TIPO_AJENO_A_ETIQUETA_LOCAL.test(String(tipo ?? '').trim());
}

export function aplicarEtiquetaEmpresa(
  etiqueta: string,
  mensaje: string,
  tipo?: unknown,
): string {
  const msg = String(mensaje ?? '');
  const etq = String(etiqueta ?? '').trim();
  if (!etq) return msg;
  if (esTipoSinEtiquetaLocal(tipo)) return msg;
  if (msg.startsWith(etq)) return msg;
  return `${etq}: ${msg}`;
}
