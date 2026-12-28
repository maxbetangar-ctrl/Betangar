import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// ══════════════════════════════════════════════════════════════════════════════
//  gps-vigilante — avisa cuando el rastreo se calla.
//
//  POR QUÉ EXISTE: un conector caído se ve EXACTAMENTE IGUAL que una flota quieta.
//  No entran filas, y no entrar filas no genera ningún error. Sin esta pieza, el
//  GPS puede dejar de guardar el lunes y nadie enterarse hasta que alguien vaya a
//  buscar el recorrido de la semana y no esté. Y lo que no se guardó no se
//  recupera: el proveedor NO tiene endpoint de historial (probados 31 nombres el
//  14/08/2026), así que el hueco es para siempre.
//
//  VIGILA CINCO COSAS DISTINTAS, y son distintas a propósito:
//   0. 🔴 LA CUENTA DEJÓ DE LISTAR (`?modo=apagon`, cada 5 min) — el proveedor
//      contesta bien pero SIN UNIDADES: no entrega la flota. Se mide el latido
//      del LISTADO (`gps_sync_estado.ultimo_ok`, un minuto), que no depende del
//      motor ni de la hora. ⛔ Se mira ANTES que el apagón de abajo porque el
//      sujeto es otro —la cuenta, no los camiones— y porque el de abajo NO PUEDE
//      VERLO: el 01/09 las 10 unidades se callaron estacionadas y `mudas
//      andando` devolvía 0 con el rastreo entero muerto durante 10 horas.
//   0.b 🔴 APAGÓN DE FLOTA (`?modo=apagon`, cada 5 min) — varias unidades mudas AL
//      MISMO TIEMPO con el motor encendido. Eso no es un camión: es la plataforma
//      del proveedor. Va por su propio camino porque su DESTINATARIO es otro —el
//      contacto del proveedor, con copia adentro— y porque su cadencia es otra:
//      las otras tres se miran dos veces al día, ésta cada cinco minutos.
//   1. 🔴 EL CONECTOR NO CORRE — `gps-sondeo` debería pasar cada 2 minutos. Si hace
//      más de 30 no pasa, no se está guardando NADA de NINGUNA unidad. Es lo más
//      grave y no tiene falsos positivos.
//   2. 🟡 UN EQUIPO SE CALLÓ — la unidad está activa pero su último reporte es
//      viejo. Puede ser el equipo desconectado, sin señal, o el camión sin trabajar.
//   3. 🟡 EL PROVEEDOR RECHAZA — quedó un error guardado en `gps_sync_estado`
//      (clave cambiada, placa dada de baja, API caída).
//
//  ⚠️ QUE NO SE VUELVA UN AVISO QUE SALTA SIEMPRE. Un aviso diario que repite lo
//  mismo se deja de leer, y entonces no avisa de nada. La clave de idempotencia NO
//  lleva la fecha de hoy: lleva **el momento desde el cual la unidad está callada**.
//  Así se avisa UNA VEZ POR EPISODIO: mientras siga muda desde el mismo instante no
//  vuelve a sonar, y si se recupera y se calla de nuevo, eso sí es un episodio nuevo.
//  Un camión parado dos semanas en el taller avisa una vez, no catorce.
//
//  UN SOLO MENSAJE con todo lo que pase, no uno por unidad.
//  `?dry=1` = calcula y devuelve, sin encolar ni marcar nada.
// ══════════════════════════════════════════════════════════════════════════════

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const HDR = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };

// ⛔ 584147379886 es MÁXIMO. NO poner 584149614915: ese es el DISPOSITIVO de
// Wassenger, el que ENVÍA, y un número no puede escribirse a sí mismo. Si se pone,
// Wassenger acepta el mensaje —la cola queda en `enviado`— y NUNCA LLEGA. Pasó el
// 14/08/2026 con la primera prueba de esta función.
const AVISAR_A = Deno.env.get("GPS_AVISAR_A") || "584147379886";  // Máximo
const MIN_CONECTOR = 30;   // minutos sin correr el sondeo = está caído
// ⛔ EL PROVEEDOR SE ENTERA DE LO SUYO. Máximo, 2/11/2026: «no me avises tanto a mí,
//    avísale a la gente de gpstraker, es decir Enyuli, que es quien necesitamos que lo
//    resuelva». Lo del EQUIPO y lo del PROVEEDOR van a ella; lo operativo —el conector
//    nuestro, las calles vigiladas— sigue siendo de la casa.
// ⚠️ Es un TERCERO: sólo dentro de la franja y sólo si está en la lista blanca. Su
//    número se agregó el 30/10 después de descubrir que 43 avisos habían quedado
//    bloqueados desde el 11/09 sin que nadie se enterara.
const AVISAR_GPS = Deno.env.get("GPS_AVISAR_PROVEEDOR") || "584123436898";  // Enyuli Albarrán

// ⛔ EN MINUTOS, NO EN HORAS. Estaba en 5 horas, y el mapa avisa a los 15 minutos: un
//    camión callado media hora sólo se veía si alguien miraba la pantalla. El 2/11
//    Máximo lo notó de casualidad con B004 y B005, callados 26 y 28 minutos con el
//    proveedor entregando al día para los otros diez — o sea, los equipos.
//    30 min son 30 reportes perdidos: no es un retraso, es una falla.
// ⚠️ Y SÓLO PARA ESTE AVISO. `HS_MUDO` lo usa también el camino del APAGÓN DE FLOTA,
//    que es otra alarma con otro destinatario y otra cadencia: bajarle el umbral de
//    5 h a 30 min la haría saltar todo el tiempo. Se tocan por separado.
const MIN_MUDO = 30;       // minutos sin reportar de una unidad activa, en jornada
const HS_MUDO = 5;         // horas — SOLO para el apagón de flota, no tocar acá

// ── Apagón de flota ──────────────────────────────────────────────────────────
const APAGON_MIN_MUDEZ = 10;   // minutos sin reportar para contar como muda
const APAGON_UMBRAL_DEF = 4;   // unidades mudas a la vez para que sea un apagón
const APAGON_ESPERA_MIN = 60;  // no se vuelve a avisar antes de esta espera

// ── La cuenta dejó de listar ─────────────────────────────────────────────────
// Otro sujeto y otro instrumento: no son camiones callados, es el proveedor que
// no entrega la flota. Se mide `gps_sync_estado.ultimo_ok` —el latido del
// LISTADO, que es de un minuto y no depende del motor ni de la hora— y no las
// posiciones, que de noche con el motor apagado llegan una por hora.
const CUENTA_MUDA_MIN = 15;    // minutos sin que la cuenta liste NINGUNA unidad
const CUENTA_RECORDAR_H = 6;   // cada cuánto se repite el aviso ADENTRO mientras dure

// ⛔ LA FRANJA ES PARA LA PERSONA DE AFUERA, NO PARA NOSOTROS. Un aviso a un
// tercero a las 3 de la mañana es una molestia, no una ayuda. Fuera de la franja
// el aviso NO se pierde: sale igual para adentro, diciendo que no se mandó
// afuera y por qué. Lo que no puede pasar es que el silencio de la noche se vea
// igual que una noche sin novedad.
const FRANJA_DESDE = 8;
const FRANJA_HASTA = 20;

async function sel(path: string): Promise<any[]> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: HDR });
  if (!r.ok) { console.error("sel", path, r.status, await r.text()); return []; }
  return await r.json();
}
async function encolar(rows: any[]) {
  if (!rows.length) return;
  await fetch(`${SUPABASE_URL}/rest/v1/cola_mensajes`, {
    method: "POST", headers: { ...HDR, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(rows),
  });
}
async function yaAviso(key: string): Promise<boolean> {
  const r = await sel(`alertas_log?alert_key=eq.${encodeURIComponent(key)}&select=alert_key`);
  return r.length > 0;
}
async function marcar(key: string) {
  await fetch(`${SUPABASE_URL}/rest/v1/alertas_log`, {
    method: "POST", headers: { ...HDR, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ alert_key: key }),
  });
}

// La hora que se le muestra a una persona es la del NEGOCIO: Venezuela, UTC-4.
function horaVE(iso: string | null): string {
  if (!iso) return "nunca";
  const d = new Date(new Date(iso).getTime() - 4 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
/** Lee una fila de `configuracion`. El valor es TEXT: puede venir serializado o crudo. */
async function cfg(clave: string): Promise<any> {
  const r = await sel(`configuracion?select=valor&clave=eq.${clave}`);
  const v = r[0]?.valor;
  if (v == null) return null;
  try { return JSON.parse(v); } catch { return v; }
}

// ⛔ NINGUNA CONSULTA PUEDE FALLAR EN SILENCIO. `rpc` devuelve [] cuando no pudo
//    preguntar, y seis llamadas de este archivo leen ese [] como «no hay novedad»: el
//    vigilante manda «todo en orden» justo cuando dejo de ver. En vez de reescribir las
//    seis con semanticas distintas, el fallo QUEDA ANOTADO y el aviso lo dice.
//    [[norma-falta-de-dato-no-es-un-dato]] [[norma-arreglar-el-mecanismo-no-el-caso]]
// ⚠️ Se limpia al empezar cada pedido, no al cargar el modulo: en Deno el isolate
//    se reusa entre invocaciones y si no, el fallo de una corrida se arrastraria a la
//    siguiente.
let rpcFallado: string[] = [];
// ⛔ EL MOTIVO SE GUARDA, NO SÓLO EL NOMBRE. `console.error` queda en un registro que
//    desde acá no se puede leer: el 31/10 se perdió media hora adivinando por qué
//    fallaba una consulta que por fuera andaba en 0,6 s. El detalle vuelve en la
//    respuesta JSON de la función — nunca en el WhatsApp, que es para una persona.
let rpcDetalle: string[] = [];

async function rpc(fn: string, args: Record<string, unknown>): Promise<any[]> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { ...HDR, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!r.ok) {
    const txt = await r.text();
    console.error("rpc", fn, r.status, txt);
    if (!rpcFallado.includes(fn)) rpcFallado.push(fn);
    rpcDetalle.push(`${fn} -> HTTP ${r.status}: ${txt.slice(0, 200)}`);
    return [];
  }
  return await r.json();
}

/** El DIA en Venezuela (UTC-4). Para claves de aviso: una por dia, no por corrida. */
function hoyVE(): string {
  return new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);
}

/** La hora del NEGOCIO (Venezuela, UTC-4), que es la que decide si se puede escribir. */
function horaNegocio(): number {
  return new Date(Date.now() - 4 * 3600 * 1000).getUTCHours();
}

// ⛔ EL NOMBRE DE LA EMPRESA, PORQUE EL PROVEEDOR ATIENDE A VARIAS DE LAS NUESTRAS.
// Hoy solo Betangar tiene el rastreo, pero la idea es que lo usen todas — y el día
// que dos manden el mismo aviso desde el MISMO número de WhatsApp, un mensaje que
// dice «se nos callaron las unidades» no le dice a nadie de qué flota habla. Del
// otro lado hay una persona con varias cuentas abiertas.
//
// Mismo orden de resolución que `procesar_cola_wassenger` (etiqueta y si no,
// `empresa.nombre`): dos piezas que responden «quién escribe» tienen que responder
// lo mismo. ⚠️ La etiqueta trae emojis por diseño (es la marca anti-spam que se
// antepone a cada mensaje); para el cuerpo de un texto que lee un tercero se le
// sacan, pero NO se inventa nada si no queda nada.
async function nombreEmpresa(): Promise<string | null> {
  const wa = await cfg("wassenger");
  const emp = await cfg("empresa");
  const crudo = String(wa?.etiqueta || emp?.nombre || "").trim();
  const limpio = crudo.replace(/[^\p{L}\p{N}\s.,&'-]/gu, "").trim();
  return limpio || null;
}

function hace(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} días`;
}

Deno.serve(async (req) => {
  try {
    rpcFallado = []; rpcDetalle = [];
    const dry = new URL(req.url).searchParams.get("dry") === "1";
    const ahora = Date.now();

    const equipos = await sel("gps_equipos?select=cam,placa,placa_proveedor&activo=is.true&order=cam");

    // ── 0. APAGÓN DE FLOTA ───────────────────────────────────────────────────
    // Camino aparte, y a propósito: otro destinatario, otra cadencia y otro texto.
    if (new URL(req.url).searchParams.get("modo") === "apagon") {
      const umbralCfg = await cfg("gps_apagon_umbral");
      let umbral = Number(umbralCfg?.unidades ?? umbralCfg ?? APAGON_UMBRAL_DEF) || APAGON_UMBRAL_DEF;
      let minMudez = APAGON_MIN_MUDEZ;

      // ⚠️ ENSAYO — SOLO EN SECO. Un apagón de flota pasa cada varios días, así que
      // sin esto el camino completo (la consulta, la placa del proveedor, el texto,
      // la franja horaria) se estrenaría el día que hace falta que funcione. Con
      // `?modo=apagon&dry=1&ensayo=1` se baja el umbral a 1 y la mudez a 0, y
      // contesta el mensaje EXACTO que saldría, sin encolar ni marcar nada.
      // ⛔ Va atado a `dry`: sin él se ignora. Un modo de prueba que puede enviar
      // de verdad es un accidente esperando la tecla equivocada.
      if (dry && new URL(req.url).searchParams.get("ensayo") === "1") {
        umbral = 1; minMudez = 0;
      }

      // ── 0.a LA CUENTA DEJÓ DE LISTAR ────────────────────────────────────────
      //
      //  ⛔ SE MIRA ANTES QUE LAS MUDAS ANDANDO, y el sujeto es otro: no es que
      //  varios camiones se hayan callado, es que el proveedor no está
      //  entregando la flota. Si la cuenta está muda, `gps_mudas_andando` no
      //  agrega nada —o no ve nada, que fue lo que pasó el 01/09— y avisar por
      //  los dos caminos sería mandarle dos mensajes distintos del mismo corte.
      //
      //  POR QUÉ HIZO FALTA (01/09/2026): a las 23:49 del 31/08 la cuenta dejó
      //  de listar. Las 10 unidades se habían callado ESTACIONADAS, así que
      //  `gps_mudas_andando` —que solo cuenta motor encendido— devolvía 0 y la
      //  flota se veía sana con el rastreo entero muerto. Diez horas después no
      //  había un solo dato y lo descubrió Máximo mirando la pantalla.
      //  El motor encendido es lo que evita el aviso que salta todas las noches;
      //  también es lo que ciega la alarma cuando el corte empieza de noche.
      const cuentaCfg = await cfg("gps_cuenta_muda_min");
      const esEnsayo = dry && new URL(req.url).searchParams.get("ensayo") === "1";
      // ⚠️ ENSAYO DEL REGRESO. El camino de «volvió» corre UNA sola vez por corte,
      // en el momento en que vuelve: si estuviera mal escrito, se descubriría el
      // día que hace falta y ya sin poder repetirlo. Con `&vuelta=1` se abre la
      // ventana a 24 h, así una cuenta caída hace 12 h figura listando y el camino
      // se recorre entero, en seco. ⛔ Atado a `dry`, como el otro ensayo.
      const minCuenta = esEnsayo
        ? (new URL(req.url).searchParams.get("vuelta") === "1" ? 1440 : 0)
        : (Number(cuentaCfg?.minutos ?? cuentaCfg ?? CUENTA_MUDA_MIN) || CUENTA_MUDA_MIN);
      const cuenta = (await rpc("gps_cuenta_muda", { p_min: minCuenta }))[0];

      if (cuenta?.muda) {
        // ⚠️ EL EPISODIO ES EL CORTE, y su nombre es el minuto del último listado
        // bueno: no cambia mientras el apagón dure, así que al proveedor le sale
        // UN mensaje por corte y no uno por hora. Si la cuenta vuelve y se cae de
        // nuevo, el último listado es otro y eso sí es un episodio nuevo.
        const claveEpisodio = `gps-cuenta-${new Date(cuenta.ultimo_listado).getTime()}`;
        const yaAfuera = await yaAviso(claveEpisodio);

        // La marca de que el episodio está ABIERTO. Se pone en la primera
        // detección y no cambia: es la que busca el aviso de regreso.
        // ⛔ No sirve para eso ninguna de las otras dos: la de afuera solo existe
        // si el mensaje llegó a salir (un corte de madrugada no la tiene hasta las
        // 8:00), y la de adentro lleva el momento del aviso, así que cambia.
        const claveAbierto = `${claveEpisodio}-abierto`;
        const yaAbierto = await yaAviso(claveAbierto);

        // ⚠️ Para ADENTRO sí se repite, cada 6 horas mientras dure. Un aviso a la
        // medianoche y después silencio se lee igual que un apagón que terminó —
        // y el 01/09 la flota estuvo ciega 10 horas sin que nadie lo supiera. Al
        // proveedor no se le repite: ya lo sabe, insistir es pisarle el reclamo.
        //
        // ⛔ LA ESPERA SE MIDE DESDE EL ÚLTIMO AVISO, NO EN BLOQUES DE LA EDAD DEL
        // CORTE. Estaba escrito como `floor(minutos_caída / 6h)`, y eso no es
        // «cada 6 horas»: es «cada vez que la edad cruza un múltiplo de 6». Medido
        // el 01/09 sobre este mismo corte: el primer aviso salió a las 11:20 con
        // 11 h 29 min de caída (bloque 1) y el «recordatorio» salió a las **11:50**
        // (bloque 2). Media hora, no seis. Un corte detectado a las 5 h 59 min
        // habría avisado dos veces en un minuto.
        const previos = await sel(
          `alertas_log?alert_key=like.${claveEpisodio}-in*&select=sent_at&order=sent_at.desc&limit=1`);
        const hDesdeAviso = previos[0]?.sent_at
          ? (Date.now() - new Date(previos[0].sent_at).getTime()) / 3600000
          : Infinity;
        const yaAdentro = hDesdeAviso < CUENTA_RECORDAR_H;
        const claveAdentro = `${claveEpisodio}-in${Date.now()}`;

        const hora = horaNegocio();
        const enFranja = hora >= FRANJA_DESDE && hora < FRANJA_HASTA;
        const prov = await cfg("gps_proveedor_tel");
        const telProv = prov?.tel || null;
        const nomProv = prov?.nombre || "el proveedor";
        const saludo = prov?.nombre ? `Hola, ${String(prov.nombre).split(" ")[0]}.` : "Buenas.";
        const empresa = await nombreEmpresa();
        const desde = horaVE(cuenta.ultimo_listado);
        const cuanto = hace((cuenta.min_sin_listar || 0) * 60000);
        // `hace()` devuelve «hace 11 h», que encaja entre paréntesis pero no dentro
        // de una oración: «Llevamos hace 11 h sin ver la flota» no lo escribe nadie.
        // Se apareció al renderizar el texto EXACTO antes de mandarlo, no leyendo el
        // código. Un texto que va a leer un tercero se mira armado, no en la plantilla.
        const duracion = cuanto.replace(/^hace /, "");

        // ⛔ Al de afuera se le cuenta lo MEDIDO y nada más. La causa no se
        // afirma: «vacío sin error» puede ser su plataforma trabada o la cuenta
        // sin unidades asignadas, y desde acá las dos se ven idénticas. Decirle
        // cuál es sería afirmar lo que nadie midió, y encima ante quien puede
        // comprobarlo contra su propio sistema.
        const paraProveedor =
          `${saludo} Le escribimos de ${empresa}, por el rastreo de nuestra flota.\n\n` +
          `Desde el ${desde} su plataforma dejó de mostrarnos las unidades. Seguimos ` +
          `consultando cada minuto y la respuesta llega bien, pero llega sin unidades: ` +
          `la cuenta no muestra ni uno de nuestros ${cuenta.activas} vehículos. Probamos ` +
          `también placa por placa y responde lo mismo, vacío.\n\n` +
          `Llevamos ${duracion} sin ver la flota y los camiones están trabajando.\n\n` +
          `¿Nos puede revisar si la cuenta quedó sin las unidades asignadas, o si hay algo ` +
          `trabado en la plataforma? Quedamos atentos.`;

        const puedeSalir = Boolean(telProv && empresa && enFranja && !yaAfuera);
        const motivoNoSale = yaAfuera
          ? `✅ Ya se le avisó a ${nomProv} por este mismo corte. No se le vuelve a escribir hasta que la cuenta se recupere.`
          : !telProv
            ? `⛔ NO se le avisó a nadie afuera: falta el teléfono en configuracion.gps_proveedor_tel.`
            : !empresa
              ? `⛔ NO se le avisó a ${nomProv}: no hay nombre de empresa que ponerle al mensaje ` +
                `(configuracion.wassenger.etiqueta o configuracion.empresa).`
              : !enFranja
                ? `🕐 NO se le avisó a ${nomProv} todavía: son las ${String(hora).padStart(2, "0")}:xx ` +
                  `y a un tercero se le escribe entre las ${FRANJA_DESDE}:00 y las ${FRANJA_HASTA}:00. ` +
                  `Sale en cuanto abra la franja.`
                : `✅ Se le avisó a ${nomProv} (${telProv}).`;

        // Los errores que dejó el sondeo distinguen «no vino en el listado» de
        // «vino con el dato ilegible». Para la alarma dan lo mismo; para saber
        // qué reclamar, no.
        const errs = await sel(
          `gps_sync_estado?select=ultimo_error&ultimo_error=not.is.null&limit=200`);
        const distintos = [...new Set(errs.map((e: any) => String(e.ultimo_error).slice(0, 120)))];

        // ⛔ LO PRIMERO QUE SE MIRA NO ES AL PROVEEDOR, ES LA FACTURA.
        //
        //  El 01/09 la cuenta se apagó y todo apuntaba a que la plataforma estaba
        //  rota. La causa real era que **el servicio estaba cortado por falta de
        //  pago**, y el corte cayó en el cambio de mes. Estuvimos a un paso de
        //  reclamarle a la persona del proveedor por una factura nuestra.
        //
        //  Y el instrumento no puede distinguirlas: medido ese día, el API contesta
        //  el MISMO conjunto vacío si la cuenta está suspendida, si el usuario del
        //  servicio no vale, o si simplemente no hay unidades. Lo único que sí
        //  responde distinto es el código de cuenta (da error). Así que la alarma
        //  NO puede afirmar de quién es la culpa: lo que puede hacer es poner la
        //  causa más barata de comprobar donde se lea primero.
        const paraAdentro =
          `🛰️ *El rastreo dejó de entregar — ${empresa || "SIN NOMBRE DE EMPRESA"}*\n\n` +
          `La cuenta no lista NINGUNA de las ${cuenta.activas} unidades activas.\n` +
          `Último listado bueno: ${desde} (${cuanto}).\n\n` +
          `⛔ *Antes de reclamarle al proveedor, comprobá que el servicio esté al día.* ` +
          `Una cuenta cortada por falta de pago se ve EXACTAMENTE igual que su plataforma ` +
          `caída: contesta bien y sin unidades. Ya pasó el 01/09.\n\n` +
          `⛔ No hay posiciones nuevas de ninguna unidad desde entonces, y lo que no se ` +
          `guarda ahora no se recupera: el proveedor no tiene historial.\n\n` +
          (distintos.length ? `Lo que devuelve el sondeo:\n${distintos.map((d) => `• ${d}`).join("\n")}\n\n` : "") +
          motivoNoSale;

        const cola: any[] = [];
        if (!yaAdentro) {
          cola.push({ tipo: "gps_apagon", telefono: AVISAR_A, mensaje: paraAdentro, ref: "gps-cuenta-interno" });
        }
        if (puedeSalir) {
          cola.push({ tipo: "gps_apagon", telefono: telProv, mensaje: paraProveedor, ref: "gps-cuenta-proveedor" });
        }

        if (!dry) {
          // ⛔ La marca de ABIERTO se pone aunque no se mande nada. Es lo que le
          // dice al aviso de regreso que hubo un corte, y no depende de que algún
          // mensaje haya salido.
          if (!yaAbierto) await marcar(claveAbierto);
        }
        if (!dry && cola.length) {
          await encolar(cola);
          if (!yaAdentro) await marcar(claveAdentro);
          // ⛔ La marca de AFUERA solo se pone si el mensaje SALIÓ de verdad. Si
          // el corte empieza de madrugada —como el del 01/09, a las 00:04— el
          // aviso al proveedor espera a las 8:00; marcarlo antes lo dejaría sin
          // mandar para siempre.
          if (puedeSalir) await marcar(claveEpisodio);
        }

        return new Response(JSON.stringify({
          ok: true, modo: "apagon", dry, cuenta_muda: true,
          activas: cuenta.activas, min_sin_listar: cuenta.min_sin_listar,
          ultimo_listado: cuenta.ultimo_listado, minutos_umbral: minCuenta,
          en_franja: enFranja, empresa, al_proveedor: puedeSalir ? telProv : null,
          ya_avisado_afuera: yaAfuera, ya_avisado_adentro: yaAdentro,
          clave: claveEpisodio, mensaje_proveedor: paraProveedor, mensaje_interno: paraAdentro,
        }), { headers: { "Content-Type": "application/json" } });
      }

      // ── 0.a-bis EL RASTREO VOLVIÓ ───────────────────────────────────────────
      //
      //  ⛔ UNA ALARMA QUE NO AVISA DEL REGRESO OBLIGA A MIRAR LA PANTALLA.
      //  El 01/09 el corte duró 12 horas y la única forma de saber si había vuelto
      //  era abrir el mapa cada rato — que es lo mismo que no tener alarma. Un
      //  aviso que solo cuenta la mitad de la historia deja al que lo recibió
      //  esperando sin saber hasta cuándo.
      //
      //  ⚠️ Se avisa SOLO PARA ADENTRO. Que el servicio volvió no es noticia para
      //  el proveedor: él ya lo sabe, y si el corte era nuestro (una factura sin
      //  pagar, como el 01/09) mandarle un «ya volvió» es contarle de más.
      //
      //  El episodio se reconoce por su marca `-abierto`, que se pone SIEMPRE en
      //  la primera detección, se haya mandado algo o no. ⛔ No sirve la marca de
      //  afuera —solo existe si el mensaje llegó a salir, y un corte de madrugada
      //  no la tiene hasta las 8:00— ni la de adentro, que lleva el momento del
      //  aviso y por lo tanto cambia.
      if (cuenta && !cuenta.muda && cuenta.ultimo_listado) {
        const abiertos = await sel(
          `alertas_log?alert_key=like.gps-cuenta-*-abierto&select=alert_key&order=sent_at.desc&limit=1`);
        const claveAb = abiertos[0]?.alert_key || "";
        const msCorte = Number(String(claveAb).replace(/^gps-cuenta-/, "").replace(/-abierto$/, ""));
        if (Number.isFinite(msCorte) && msCorte > 0) {
          const claveVuelta = `gps-cuenta-${msCorte}-vuelta`;
          if (!(await yaAviso(claveVuelta))) {
            const duro = hace(Date.now() - msCorte).replace(/^hace /, "");
            const texto =
              `✅ *El rastreo volvió — ${(await nombreEmpresa()) || "Betangar"}*\n\n` +
              `La cuenta vuelve a listar ${cuenta.listadas} de ${cuenta.activas} unidades.\n` +
              `Estuvo sin entregar ${duro}, desde ${horaVE(new Date(msCorte).toISOString())}.\n\n` +
              `⚠️ Ese rato NO se recupera: el proveedor no guarda historial, así que el ` +
              `recorrido de esas horas no va a existir nunca.`;
            if (!dry) { await encolar([{ tipo: "gps_apagon", telefono: AVISAR_A, mensaje: texto, ref: "gps-cuenta-vuelta" }]); await marcar(claveVuelta); }
            return new Response(JSON.stringify({
              ok: true, modo: "apagon", dry, cuenta_volvio: true,
              listadas: cuenta.listadas, activas: cuenta.activas,
              estuvo_caida: duro, clave: claveVuelta, mensaje_interno: texto,
            }), { headers: { "Content-Type": "application/json" } });
          }
        }
      }

      const mudas = await rpc("gps_mudas_andando", {
        p_min_mudez: minMudez, p_max_h: HS_MUDO,
      });

      if (mudas.length < umbral) {
        return new Response(JSON.stringify({
          ok: true, modo: "apagon", sin_novedad: true,
          mudas_andando: mudas.length, umbral,
        }), { headers: { "Content-Type": "application/json" } });
      }

      // ⚠️ LA ESPERA NO ES POR UNIDAD NI POR DÍA: es por EPISODIO, y un apagón es
      // UNO solo aunque las unidades entren y salgan de la lista minuto a minuto.
      // Con clave por unidad, cada camión que se sumaba al apagón disparaba otro
      // aviso — y el proveedor recibiría cinco mensajes del mismo corte. Con clave
      // por día, dos apagones distintos del mismo día avisarían una sola vez.
      const previas = await sel(
        `alertas_log?alert_key=like.gps-apagon-*&select=sent_at&order=sent_at.desc&limit=1`);
      const ultAviso = previas[0]?.sent_at ? new Date(previas[0].sent_at).getTime() : 0;
      const minDesde = ultAviso ? (ahora - ultAviso) / 60000 : 99999;
      if (minDesde < APAGON_ESPERA_MIN) {
        return new Response(JSON.stringify({
          ok: true, modo: "apagon", callado_por_espera: true,
          mudas_andando: mudas.length, umbral, min_desde_ultimo: Math.round(minDesde),
        }), { headers: { "Content-Type": "application/json" } });
      }

      const placaDe: Record<string, string> = {};
      equipos.forEach((e) => { placaDe[e.cam] = e.placa_proveedor || e.placa || e.cam; });
      const detalle = mudas.map((m: any) =>
        `• ${placaDe[m.cam] || m.cam} (${m.cam}) — último reporte ${horaVE(m.ultimo)}, hace ${m.min_mudo} min`
      ).join("\n");

      const hora = horaNegocio();
      const enFranja = hora >= FRANJA_DESDE && hora < FRANJA_HASTA;
      const prov = await cfg("gps_proveedor_tel");
      const telProv = prov?.tel || null;
      const nomProv = prov?.nombre || "el proveedor";
      // Solo el nombre de pila para el saludo: «Hola, Nombre Apellido» no lo escribe
      // ninguna persona. Y sale de la CONFIGURACIÓN, no del código — este repo es
      // público y el nombre de quien atiende del otro lado no tiene por qué estarlo.
      // ⚠️ Por eso este comentario tampoco lo trae: el 31/08 se cuidó el teléfono y
      // se dejó el nombre completo escrito acá al lado, en el mismo archivo público.
      // El ejemplo de un comentario se publica igual que el código.
      const saludo = prov?.nombre ? `Hola, ${String(prov.nombre).split(" ")[0]}.` : "Buenas.";
      const empresa = await nombreEmpresa();

      // ⛔ El texto de AFUERA no lleva nada nuestro adentro: ni jerga del sistema, ni
      // nada que insinúe que lo escribió una máquina (el candado de `cola_mensajes`
      // lo frenaría, y con razón). La etiqueta de la empresa la antepone el worker.
      //
      // ⛔ Y LA EMPRESA VA EN EL CUERPO, no solo en esa etiqueta. La etiqueta es la
      // marca anti-spam del canal: puede cambiarse, puede faltar, y quien lee un
      // reenvío o una captura no la tiene. El dato de QUIÉN se quedó sin rastreo es
      // parte del reclamo, no del sobre.
      const paraProveedor =
        `${saludo} Le escribimos de ${empresa}, por el rastreo de nuestra flota.\n\n` +
        `Ahora mismo tenemos ${mudas.length} ${mudas.length === 1 ? "unidad que dejó" : "unidades que dejaron"} de reportar posición ` +
        `casi al mismo tiempo, y todas con el motor encendido en el último dato que nos llegó ` +
        `— o sea, con los camiones andando:\n\n${detalle}\n\n` +
        `El odómetro de los equipos sigue sumando kilómetros, así que los camiones se están ` +
        `moviendo: lo que no nos llega es la posición. Y nos pasa que las unidades se van ` +
        `callando en momentos distintos pero vuelven todas en el mismo minuto, que es lo que ` +
        `nos hace pensar que el corte no está en los aparatos.\n\n` +
        `¿Nos puede revisar si hay algo trabado del lado de la plataforma? Quedamos atentos.`;

      // ⛔ SIN NOMBRE DE EMPRESA NO SALE NADA HACIA AFUERA. Un aviso que no dice de
      // qué flota habla no es un aviso a medias: es inservible del lado de quien lo
      // recibe, que atiende varias cuentas nuestras. Y peor, la haría buscar en la
      // equivocada. Cuando falta, el aviso sale igual PARA ADENTRO diciendo qué
      // falta — un dato que no está no puede parecer una noche sin novedad.
      const puedeSalir = Boolean(telProv && empresa && enFranja);
      const motivoNoSale = !telProv
        ? `⛔ NO se le avisó a nadie afuera: falta el teléfono en configuracion.gps_proveedor_tel.`
        : !empresa
          ? `⛔ NO se le avisó a ${nomProv}: no hay nombre de empresa que ponerle al mensaje ` +
            `(configuracion.wassenger.etiqueta o configuracion.empresa). Del otro lado atienden ` +
            `varias cuentas nuestras y un aviso sin empresa no se puede atender.`
          : !enFranja
            ? `🕐 NO se le avisó a ${nomProv} todavía: son las ${String(hora).padStart(2, "0")}:xx ` +
              `y a un tercero se le escribe entre las ${FRANJA_DESDE}:00 y las ${FRANJA_HASTA}:00.`
            : `✅ Se le avisó a ${nomProv} (${telProv}).`;

      const paraAdentro =
        `🛰️ *Apagón del rastreo — ${empresa || "SIN NOMBRE DE EMPRESA"}*\n\n` +
        `${mudas.length} ${mudas.length === 1 ? "unidad muda" : "unidades mudas"} al mismo tiempo ` +
        `con el motor encendido (umbral: ${umbral}):\n\n${detalle}\n\n${motivoNoSale}`;

      // Apagón interno va a operativo/admin (Samuel/Alejandra), no al dueño (2026-12-28).
      let telOperativo = "";
      try {
        const waCfg = await cfg("whatsapp");
        const arr = Array.isArray(waCfg) ? waCfg : [];
        const op = arr.find((w: any) => w?.num && w.activo !== false && (w.rol === "operativo" || w.rol === "admin"));
        if (op?.num) telOperativo = String(op.num).replace(/\D/g, "");
      } catch {}
      const cola: any[] = [];
      if (telOperativo) {
        cola.push({
          tipo: "gps_apagon", telefono: telOperativo, mensaje: paraAdentro, ref: "gps-apagon-interno",
        });
      }
      if (puedeSalir) {
        cola.push({
          tipo: "gps_apagon", telefono: telProv, mensaje: paraProveedor, ref: "gps-apagon-proveedor",
        });
      }

      const clave = `gps-apagon-${new Date(mudas[0].ultimo).getTime()}`;
      if (!dry) { await encolar(cola); await marcar(clave); }

      return new Response(JSON.stringify({
        ok: true, modo: "apagon", dry, aviso: true,
        mudas_andando: mudas.length, umbral, en_franja: enFranja,
        empresa, al_proveedor: puedeSalir ? telProv : null,
        clave, mensaje_proveedor: paraProveedor, mensaje_interno: paraAdentro,
      }), { headers: { "Content-Type": "application/json" } });
    }

    // ── 0.c EL REENVÍO A LA ALCALDÍA (`?modo=reenvio`) ───────────────────────
    //
    //  POR QUÉ EXISTE, y es la razón más cara de todas: desde el 21/10 las
    //  posiciones se le reenvían a IMAU Flota, el software de la Alcaldía. Y
    //  Máximo lo dijo con todas las letras: «después la Alcaldía puede pensar
    //  que no estuve en un sitio que sí estuve».
    //
    //  ⛔ UN REENVÍO CAÍDO NO DA NINGÚN ERROR: simplemente deja de entrar
    //  recorrido del lado de ellos. Nuestra base sigue perfecta, el sondeo sigue
    //  guardando, el mapa de la oficina se ve bien — y en la pantalla con la que
    //  la Alcaldía verifica el servicio ese camión no pasó por ningún lado.
    //  El daño no es técnico: es que el recorrido que falta se lee como ausencia.
    //
    //  DOS CADENCIAS, A PROPÓSITO (`?modo=reenvio` y `?modo=reenvio&parte=1`):
    //   · LA VIGILANCIA mira seguido y habla solo cuando se rompe algo.
    //   · EL PARTE sale UNA VEZ AL DÍA Y SIEMPRE, aunque todo esté bien. Es la
    //     norma de la casa: un informe que solo sale cuando hay novedad no
    //     distingue «no hubo novedad» de «el que avisa está muerto».
    //
    //  ⚠️ Y EL PARTE ES EL ÚNICO QUE DELATA EL INTERRUPTOR APAGADO. La
    //  vigilancia se calla cuando `gps_reenvio_activo=false`, porque avisar de
    //  algo que se apagó a propósito es el aviso que salta siempre. Pero
    //  entonces un apagado que nadie volvió a encender sería invisible para
    //  siempre: por eso el parte diario lo dice todos los días, con la fecha
    //  desde cuándo. Se apaga a mano; que siga apagado no se olvida solo.
    if (new URL(req.url).searchParams.get("modo") === "reenvio") {
      const esParte = new URL(req.url).searchParams.get("parte") === "1";
      const activo = String(await cfg("gps_reenvio_activo") ?? "true").toLowerCase() !== "false";

      // ⚠️ ENSAYO — SOLO EN SECO. Baja los umbrales a 0 y, sobre todo, SE SALTA EL
      // «está apagado»: si no, mientras el reenvío está apagado —que es justo
      // ahora— el ensayo no probaría ni una línea del camino y la alarma se
      // estrenaría el día que tiene que funcionar. Probar la pieza no es probar
      // el camino. ⛔ Va atado a `dry`: sin él se ignora, porque un modo de
      // prueba que puede enviar de verdad es un accidente esperando la tecla
      // equivocada.
      const ensayo = dry && new URL(req.url).searchParams.get("ensayo") === "1";
      const minSinCorrer = ensayo ? 0 : (Number(await cfg("gps_reenvio_min_sin_correr")) || 15);
      const minAtraso    = ensayo ? 0 : (Number(await cfg("gps_reenvio_min_atraso"))     || 20);

      const estados = await sel(
        "gps_reenvio_estado?select=cam,enviado_hasta,ultima_corrida,ultimo_ok,ultimo_error,intentos_fallidos,enviadas_total&order=cam",
      );
      const atraso = await rpc("gps_reenvio_atraso", {});
      const imeiRaros = await rpc("gps_reenvio_imei_discrepante", {});

      // ⛔ EL ATRASO DE ENTREGA DEL PROVEEDOR ES OTRA CAUSA, Y HASTA HOY NO TENÍA AVISO.
      // `gps_reenvio_atraso` contesta «hace cuánto tenemos un dato sin mandar» — culpa
      // nuestra. Esto contesta «hace cuánto el proveedor no nos entrega» — y mientras eso
      // pasa, nosotros no estamos atrasados: estamos esperando. Confundirlas hacía que el
      // aviso señalara a los camiones o a la Alcaldía por algo de un tercero.
      // Detalle y calibración: `migrations/gps_atraso_dos_causas_2026-10-30.sql`.
      const entrega = (await rpc("gps_atraso_entrega", {}))[0] ?? null;
      // ⛔ `ensayo` (atado a `dry`) FUERZA la condición para poder leer el mensaje EXACTO que
      // saldría. Sin esto, el aviso del proveedor solo se podría probar el día que el
      // proveedor falle de verdad — o sea se estrenaría en el peor momento, y una alarma de
      // la que solo sé que CALLA no está probada. Mismo criterio que `minAtraso` arriba.
      if (entrega && ensayo) entrega.pasa_el_tope = Number(entrega.posiciones) > 0;

      // ⛔ Minutos para leer, no para redondear a entero siempre. Redondeando, 0,32 salía
      // como «*0 min* de retraso» y un aviso que puede decir eso se desacredita solo. Lo
      // destapó la prueba con `ensayo=1` — con los umbrales reales nunca se habría visto,
      // porque el aviso solo sale arriba de 20. Se declara ACÁ y no dentro de un bloque:
      // lo usan dos mensajes distintos, y dos copias del mismo formato se desincronizan.
      const mins = (v: unknown) => {
        const n = Number(v);
        return n < 10 ? n.toFixed(1).replace(".", ",") : String(Math.round(n));
      };

      // ── EL PARTE DIARIO ────────────────────────────────────────────────────
      if (esParte) {
        const ayer = new Date(Date.now() - 4 * 3600 * 1000 - 86400000)
          .toISOString().slice(0, 10);
        const cuadre = (await rpc("gps_reenvio_cuadre", { p_desde: ayer }))
          .filter((f: any) => f.f === ayer);

        const faltan   = cuadre.filter((f: any) => f.estado === "FALTAN");
        const nada     = cuadre.filter((f: any) => f.estado === "nada salió");
        const cuadran  = cuadre.filter((f: any) => String(f.estado).startsWith("cuadra"));
        const sinImei  = cuadre.filter((f: any) => f.estado === "sin IMEI: no se manda");
        const totPos   = cuadre.reduce((a: number, f: any) => a + Number(f.posiciones || 0), 0);
        const totEnv   = cuadre.reduce((a: number, f: any) => a + Number(f.enviadas || 0), 0);

        const l: string[] = [];
        if (!activo) {
          // ⛔ Lo primero y en rojo: está apagado y eso no es una falla, es una
          // decisión que alguien tiene que volver a tomar.
          l.push(`⛔ *El reenvío está APAGADO.* A la Alcaldía no se le mandó ninguna ` +
                 `posición del ${ayer.slice(8)}/${ayer.slice(5, 7)}. Se enciende poniendo ` +
                 `\`gps_reenvio_activo\` en \`true\`.`);
        }
        if (totPos) {
          l.push(`De ${totPos.toLocaleString("es-VE")} posiciones guardadas, ` +
                 `salieron *${totEnv.toLocaleString("es-VE")}*.`);
        }
        if (faltan.length) {
          l.push(`🔴 *Faltan posiciones en ${faltan.length} camión${faltan.length > 1 ? "es" : ""}:*\n` +
            faltan.map((f: any) =>
              `• ${f.cam} — de ${f.posiciones} salieron ${f.enviadas} (*${f.faltan} sin mandar*)`,
            ).join("\n") +
            `\n\n⚠️ En el mapa de la Alcaldía a esos camiones les falta ese recorrido.`);
        }
        if (nada.length && activo) {
          l.push(`🔴 *No salió NADA de ${nada.length} camión${nada.length > 1 ? "es" : ""}:* ` +
                 nada.map((f: any) => f.cam).join(", "));
        }
        if (cuadran.length) l.push(`✅ Cuadra en ${cuadran.length} camión${cuadran.length > 1 ? "es" : ""}.`);
        if (sinImei.length) {
          l.push(`ℹ️ Sin mandar por no tener número de equipo: ` +
                 sinImei.map((f: any) => f.cam).join(", ") +
                 ` — el proveedor todavía no los habilitó.`);
        }
        if (imeiRaros.length) {
          l.push(`🔴 *Un equipo está reportando en otro camión* (${imeiRaros.length}): ` +
                 imeiRaros.map((r: any) => `${r.cam}`).join(", ") +
                 `. El camión que la Alcaldía ve en el mapa NO es el que creemos.`);
        }

        // CÓMO ENTREGÓ EL PROVEEDOR AYER. Va en el parte —que sale siempre— y no en la
        // vigilancia, porque es un dato del día cerrado: si solo se avisara cuando está
        // mal, nadie sabría cómo es un día normal, y el día que haga falta reclamar no
        // habría con qué comparar. Sale de `gps_dia`, que lo guarda desde el 30/10/2026.
        const atrDia = await sel(
          `gps_dia?select=cam,puntos,atraso_p50_min,atraso_p95_min,atraso_tardias&f=eq.${ayer}`,
        );
        const conDato = atrDia.filter((r: any) => r.atraso_p50_min !== null);
        if (conDato.length) {
          const peor = conDato.slice().sort((a: any, b: any) =>
            Number(b.atraso_p50_min) - Number(a.atraso_p50_min))[0];
          const tardias = conDato.reduce((s: number, r: any) => s + Number(r.atraso_tardias || 0), 0);
          const puntos  = conDato.reduce((s: number, r: any) => s + Number(r.puntos || 0), 0);
          // ⛔ El umbral del texto es el mismo 20 min de la vigilancia, para que el parte y
          // el aviso no se contradigan: dos umbrales a mano se desincronizan.
          l.push(Number(peor.atraso_p50_min) > 20
            ? `🟠 *El proveedor entregó tarde*: la peor unidad fue ${peor.cam}, con la mitad ` +
              `de sus posiciones a más de ${Math.round(Number(peor.atraso_p50_min))} min. ` +
              `${tardias} de ${puntos} posiciones del día llegaron con más de 30 min. ` +
              `Nada se perdió, pero durante ese rato el mapa de ellos iba atrasado.`
            : `⏱️ Entrega del proveedor: al día (la peor unidad, ${peor.cam}, con la mitad ` +
              `de sus posiciones dentro de ${Number(peor.atraso_p50_min).toFixed(1)} min).`);
        }
        if (!cuadre.length) {
          l.push(`No hay posiciones guardadas del ${ayer}. Eso lo mira el vigilante del ` +
                 `sondeo, no este parte.`);
        }

        const msg = `🛰️ *Reenvío a la Alcaldía — parte del ${ayer.slice(8)}/${ayer.slice(5, 7)}*\n\n` +
                    l.join("\n\n");
        const clave = `gps-reenvio-parte-${ayer}`;

        // Silencio en verde (2026-12-21): solo mandar parte diario si el reenvío está
        // apagado, si faltan posiciones o no hay cuadre. Si salió 100% cuadrado, callar.
        const parteConProblema = !activo || faltan.length > 0 || nada.length > 0 || !cuadre.length;
        if (!dry && parteConProblema && !(await yaAviso(clave))) {
          await encolar([{ tipo: "gps_reenvio", telefono: AVISAR_A, mensaje: msg, ref: clave }]);
          await marcar(clave);
        }
        return new Response(JSON.stringify({
          ok: true, modo: "reenvio", parte: true, dry, activo, dia: ayer,
          posiciones: totPos, enviadas: totEnv,
          faltan: faltan.length, nada: nada.length, cuadran: cuadran.length,
          clave, mensaje: msg,
        }), { headers: { "Content-Type": "application/json" } });
      }

      // ── LA VIGILANCIA ──────────────────────────────────────────────────────
      // Apagado a propósito = no se avisa. Avisar de algo que alguien apagó es
      // el aviso que salta siempre, y un aviso que salta siempre no avisa de
      // nada. Que siga apagado lo dice el PARTE, todos los días.
      if (!activo && !ensayo) {
        return new Response(JSON.stringify({
          ok: true, modo: "reenvio", apagado: true,
          nota: "gps_reenvio_activo=false: la vigilancia se calla a propósito. " +
                "Que esté apagado lo dice el parte diario, todos los días.",
        }), { headers: { "Content-Type": "application/json" } });
      }

      const cola: any[] = [];
      const claves: string[] = [];
      const detalle: Record<string, unknown> = {};

      // (1) ¿CORRIÓ? Es la pregunta de FLOTA y va primero.
      // ⛔ Un reenviador muerto, mostrado unidad por unidad, se lee como diez
      // fallas distintas. Cada línea sería correcta y el sujeto estaría mal:
      // la misma lección que el apagón del 31/08.
      const corridas = estados
        .map((e: any) => (e.ultima_corrida ? new Date(e.ultima_corrida).getTime() : 0));
      const ultimaCorrida = Math.max(0, ...corridas);
      const minDesde = ultimaCorrida ? (ahora - ultimaCorrida) / 60000 : Infinity;
      const pendTotal = atraso.reduce((a: number, r: any) => a + Number(r.pendientes || 0), 0);

      if (minDesde > minSinCorrer) {
        // Una clave por instante de parada: mientras siga clavado en el mismo
        // momento no vuelve a avisar. Un reenvío caído el viernes avisa una vez,
        // no una cada cinco minutos todo el fin de semana.
        const clave = `gps-reenvio-detenido-${ultimaCorrida || "nunca"}`;
        const errores = [...new Set(estados.map((e: any) => e.ultimo_error).filter(Boolean))];
        const texto =
          `🛰️ *El reenvío a la Alcaldía está detenido*\n\n` +
          (ultimaCorrida
            ? `La última vez que se le mandó algo fue ${horaVE(new Date(ultimaCorrida).toISOString())} ` +
              `(${hace(ahora - ultimaCorrida)}).\n`
            : `*Nunca se le ha mandado nada.* La tarea no ha corrido ni una vez.\n`) +
          `Quedan *${pendTotal.toLocaleString("es-VE")} posiciones* sin mandar de ` +
          `${atraso.filter((r: any) => Number(r.pendientes) > 0).length} camiones.\n\n` +
          `⚠️ Mientras esté detenido, en el mapa de la Alcaldía a esos camiones les ` +
          `falta el recorrido de este rato — y un recorrido que falta se lee como que ` +
          `el camión no estuvo ahí.\n\n` +
          (errores.length
            ? `Lo último que falló: ${String(errores[0]).slice(0, 180)}`
            : `No quedó ningún error escrito: lo más probable es que la tarea no se esté ` +
              `ejecutando.`) +
          `\n\n✅ Lo guardado NO se pierde: cuando vuelva, sigue desde donde quedó.`;

        if (!dry && !(await yaAviso(clave))) { cola.push({ tipo: "gps_reenvio", telefono: AVISAR_A, mensaje: texto, ref: clave }); claves.push(clave); }
        detalle.detenido = { desde: ultimaCorrida ? horaVE(new Date(ultimaCorrida).toISOString()) : null, pendientes: pendTotal, clave, mensaje: texto };
      } else {
        // (2) ¿ALGUNA UNIDAD SE QUEDÓ ATRÁS? Solo si el reenvío SÍ está corriendo:
        // Filtrar micro-atrasos de 1 sola posición (2026-12-21): solo avisar si hay
        // atasco real (>=10 posiciones acumuladas o >=180 min trabada).
        const atrasadas = atraso.filter((r: any) =>
          Number(r.pendientes) > 0 &&
          Number(r.atraso_min) > minAtraso &&
          (ensayo || Number(r.pendientes) >= 10 || Number(r.atraso_min) >= 180));

        if (atrasadas.length) {
          // ⛔ LA CLAVE ES EL INSTANTE EN QUE SE TRANCÓ CADA UNA, no su atraso.
          // La primera versión la armaba con los minutos de atraso redondeados a
          // media hora: una unidad trancada habría avisado CADA 30 MINUTOS para
          // siempre, y un aviso que salta siempre no avisa de nada. Con el corte,
          // mientras el cursor no se mueva es el mismo episodio y se avisa una
          // vez; en cuanto avanza y se vuelve a trancar, es otro y vuelve a
          // avisar. Mismo criterio que el apagón de flota.
          const corte = (cam: string) =>
            estados.find((e: any) => e.cam === cam)?.enviado_hasta || "?";
          const clave = `gps-reenvio-atraso-` +
            atrasadas.map((r: any) => `${r.cam}:${new Date(corte(r.cam)).getTime()}`).join("_");
          const texto =
            `🟡 *Reenvío atrasado en ${atrasadas.length} camión${atrasadas.length > 1 ? "es" : ""}*\n\n` +
            atrasadas.map((r: any) =>
              `• ${r.cam} — ${r.pendientes} posiciones sin mandar, la más vieja de ` +
              `hace ${Math.round(Number(r.atraso_min))} min` +
              (r.ultimo_error ? `\n   falló: ${String(r.ultimo_error).slice(0, 120)}` : ""),
            ).join("\n") +
            // ⛔ ESTA FRASE SE DICE SOLO SI ES VERDAD. Antes salía siempre, y el 23/10 —con
            // la flota entera esperando— habría afirmado que «el resto sí está saliendo» y
            // mandado a buscar el problema en los camiones o en la Alcaldía, cuando era el
            // proveedor entregándonos tarde. Una aserción mal escrita acusa al producto, y
            // acá acusaba al cliente.
            (atrasadas.length < atraso.length
              ? `\n\nEl resto de la flota sí está saliendo, así que no es la tarea: es algo ` +
                `de esos camiones o de cómo los recibe el otro lado.`
              : `\n\n⚠️ Son TODAS las unidades, así que no es de un camión en particular. ` +
                (entrega?.pasa_el_tope
                  ? `Y el proveedor nos está entregando con ${mins(entrega.p50_min)} min ` +
                    `de atraso: no hay nada trabado de este lado, estamos esperando el dato.`
                  : `El proveedor sí nos está entregando al día, así que lo trabado está ` +
                    `entre nosotros y la plataforma de ellos.`));

          if (!dry && !(await yaAviso(clave))) { cola.push({ tipo: "gps_reenvio", telefono: AVISAR_A, mensaje: texto, ref: clave }); claves.push(clave); }
          detalle.atrasadas = { unidades: atrasadas.map((r: any) => r.cam), clave, mensaje: texto };
        }
      }

      // (2.b) EL PROVEEDOR NOS ESTÁ ENTREGANDO TARDE. Causa distinta de todo lo de arriba:
      // acá el reenvío funciona perfecto y no hay nada trabado — lo que no llega es el dato.
      //
      // ⛔ POR QUÉ IMPORTA Y NO ES UN DETALLE TÉCNICO: mientras el dato no llega, el mapa de
      // la Alcaldía muestra al camión quieto donde estuvo por última vez. No se pierde nada
      // (el peor día, 23/10, cuadró completo), pero su pantalla dice algo que no es cierto, y
      // eso es exactamente «pensar que no estuve en un sitio que sí estuve». El único momento
      // en que esto se puede explicar es MIENTRAS pasa.
      //
      // ⛔ EL UMBRAL ES LA MEDIANA DE LOS ÚLTIMOS 30 MIN, no el p95, y vale 20 minutos.
      // Calibrado sobre 358 ventanas de 12 días: con el p95 habría hablado en 10 de 12 días
      // —porque el p95 caza las posiciones rezagadas de una unidad que volvió de un hueco de
      // cobertura, o sea el sistema recuperándose— y con la mediana habla en 3, que son los 3
      // incidentes reales. La función también exige 20 muestras: de madrugada entran 4 o 5 y
      // una mediana sobre 5 muestras es ruido, no medición.
      if (entrega?.pasa_el_tope) {
        // La clave lleva la HORA REDONDEADA A LA BAJA cada 3 h, no los minutos de atraso:
        // un episodio largo —el 23/10 duró 11 horas— avisa cada 3 h, no cada 10 minutos.
        // Mismo criterio que el resto: mirar seguido y avisar seguido son cosas distintas.
        const bloque = new Date(Math.floor(Date.now() / (3 * 3600 * 1000)) * 3 * 3600 * 1000);
        const clave = `gps-entrega-atrasada-${bloque.toISOString().slice(0, 13)}`;
        const piso = entrega.sondeo_cada_min;
        const texto =
          `🟠 *El proveedor del GPS nos está entregando tarde*\n\n` +
          `De las últimas ${entrega.posiciones} posiciones que entraron, la mitad llegó con ` +
          `más de *${mins(entrega.p50_min)} min* de retraso ` +
          `(la peor, ${mins(entrega.peor_min)} min).\n\n` +
          `El reenvío a la Alcaldía está funcionando: le mandamos cada posición en cuanto la ` +
          `tenemos. Lo que pasa es que todavía no la tenemos — así que *en su mapa los ` +
          `camiones se ven detenidos donde estuvieron por última vez*, aunque estén andando.\n\n` +
          `⚠️ Nada se pierde: lo que llega tarde llega igual y se le reenvía igual. Pero si ` +
          `hoy reclaman que una unidad estuvo parada, esta es la explicación.` +
          (piso ? `\n\nNuestro lado consulta cada ${piso} min, así que el retraso no es de acá.` : "");

        if (!dry && !(await yaAviso(clave))) {
          cola.push({ tipo: "gps_reenvio", telefono: AVISAR_A, mensaje: texto, ref: clave });
          claves.push(clave);
        }
        detalle.entrega_atrasada = { ...entrega, clave, mensaje: texto };
      }

      // (3) UN EQUIPO REPORTANDO EN OTRO CAMIÓN. No es atraso, es identidad:
      // la Alcaldía estaría viendo un camión donde hay otro.
      if (imeiRaros.length) {
        const clave = `gps-reenvio-imei-${imeiRaros.map((r: any) => r.cam).join("_")}`;
        const texto =
          `🔴 *Un equipo de GPS está reportando en otro camión*\n\n` +
          imeiRaros.map((r: any) =>
            `• ${r.cam}: declarado ${r.imei_declarado}, está llegando ${r.imei_que_llego} ` +
            `(${r.posiciones} posiciones desde ${horaVE(r.desde)})`,
          ).join("\n") +
          `\n\n⚠️ El camión que la Alcaldía ve en el mapa NO es el que creemos. Hay que ` +
          `revisar si cambiaron un equipo de unidad antes de seguir mandando.`;
        if (!dry && !(await yaAviso(clave))) { cola.push({ tipo: "gps_reenvio", telefono: AVISAR_A, mensaje: texto, ref: clave }); claves.push(clave); }
        detalle.imei_discrepante = { clave, mensaje: texto };
      }

      if (!dry && cola.length) {
        await encolar(cola);
        for (const k of claves) await marcar(k);
      }

      return new Response(JSON.stringify({
        ok: true, modo: "reenvio", dry, ensayo, activo,
        avisos: cola.length,
        sin_correr_min: Number.isFinite(minDesde) ? Math.round(minDesde) : null,
        pendientes: pendTotal,
        ...(Object.keys(detalle).length ? { detalle } : { sin_novedad: true }),
      }), { headers: { "Content-Type": "application/json" } });
    }

    if (!equipos.length) {
      return new Response(JSON.stringify({ ok: true, aviso: "no hay unidades activas" }), {
        headers: { "Content-Type": "application/json" } });
    }
    const estados = await sel("gps_sync_estado?select=cam,bajado_hasta,ultima_corrida,ultimo_ok,ultimo_error");
    const porCam: Record<string, any> = {};
    estados.forEach((e) => { porCam[e.cam] = e; });

    const lineas: string[] = [];
    // ⛔ DOS BOLSAS, DOS DESTINATARIOS. Lo del EQUIPO y lo del PROVEEDOR va a Enyuli,
    //    que es quien lo puede resolver; lo operativo —el conector nuestro, las calles
    //    vigiladas, un informe incompleto— se queda en la casa. Mezclarlos hacía que al
    //    proveedor le llegara lo que no le toca, y a la casa ruido que no puede atender.
    const lineasGps: string[] = [];
    // ⛔ Y LAS MARCAS TAMBIÉN VAN SEPARADAS. Si lo del proveedor no sale por la hora,
    //    sus claves no se marcan —para que salga en la próxima corrida— pero las de la
    //    casa SÍ, porque ese mensaje ya se mandó. Con una sola lista, no mandarle al
    //    proveedor hacía que a la casa le llegara todo repetido.
    const clavesGps: string[] = [];
    const claves: string[] = [];

    // ── 1. ¿Está corriendo el conector? ──────────────────────────────────────
    // Se mira la corrida MÁS RECIENTE de todas: alcanza con que una unidad haya
    // sido consultada para saber que el sondeo pasó.
    const corridas = estados.map((e) => e.ultima_corrida).filter(Boolean)
      .map((t: string) => new Date(t).getTime());
    const ultimaCorrida = corridas.length ? Math.max(...corridas) : 0;
    const minSinCorrer = ultimaCorrida ? (ahora - ultimaCorrida) / 60000 : 99999;

    if (minSinCorrer > MIN_CONECTOR) {
      // La clave lleva el momento de la última corrida: mientras siga caído desde
      // el mismo instante, no vuelve a avisar.
      const k = `gps-conector-caido-${ultimaCorrida || "nunca"}`;
      claves.push(k);
      if (!(await yaAviso(k))) {
        lineas.push(
          `🔴 *El rastreo NO se está guardando.*\n` +
          `La última consulta al GPS fue ${ultimaCorrida ? horaVE(new Date(ultimaCorrida).toISOString()) + " (" + hace(ahora - ultimaCorrida) + ")" : "nunca"}, ` +
          `y debería pasar cada 2 minutos.\n` +
          `⚠️ Todo lo que no se guarde ahora NO se recupera después: el proveedor no ` +
          `guarda historial que podamos bajar.`
        );
      } else { claves.pop(); }
    }

    // ── 2. ¿Qué unidades se callaron? ────────────────────────────────────────
    // ⛔ ESTO VA AL PROVEEDOR, no a la casa: es el equipo el que dejó de reportar y es
    //    él quien lo tiene que resolver. Va a `lineasGps`, que se manda aparte.
    // ⛔ Y SÓLO EN JORNADA. Un equipo callado a las 3 de la mañana con el camión en el
    //    patio no es una falla; avisarlo enseña a ignorar el aviso.
    const mudas: string[] = [];
    const enJornada = horaNegocio() >= 6 && horaNegocio() < 19;
    // ⛔ ENSAYO, ATADO A `dry`. Este mensaje SALE DE LA EMPRESA, a un proveedor. Un
    //    texto que nadie leyó nunca se estrena el día que hay un problema de verdad, y
    //    ahí ya es tarde para notar que dice algo torpe o de más.
    //    `?dry=1&ensayo=mudo` lo fuerza con las unidades reales, sin mandar nada.
    //    [[norma-probar-el-camino-no-la-pieza]]
    const ensayoMudo = dry && new URL(req.url).searchParams.get("ensayo") === "mudo";
    for (const eq of equipos) {
      if (ensayoMudo) {
        const st0 = porCam[eq.cam];
        mudas.push(`• ${eq.cam} — último reporte ${st0?.bajado_hasta ? horaVE(st0.bajado_hasta) : "nunca"} (ENSAYO)`);
        continue;
      }
      if (!enJornada) break;
      const st = porCam[eq.cam];
      const ult = st?.bajado_hasta ? new Date(st.bajado_hasta).getTime() : 0;
      const min = ult ? (ahora - ult) / 60000 : 99999;
      if (min <= MIN_MUDO) continue;

      // Clave por EPISODIO (el momento desde el que está muda), no por día.
      const k = `gps-mudo-${eq.cam}-${ult || "nunca"}`;
      if (await yaAviso(k)) continue;
      clavesGps.push(k);
      mudas.push(
        ult ? `• ${eq.cam} — último reporte ${horaVE(st.bajado_hasta)} (${hace(ahora - ult)})`
            : `• ${eq.cam} — nunca ha reportado`
      );
    }
    if (mudas.length) {
      // ⛔ «Las demás sí reportan» SÓLO SI ES CIERTO. Si están calladas TODAS, esa frase
      //    es falsa y además apunta al lugar equivocado: lo que falla entonces no son
      //    los equipos sino la entrega, y eso cambia el reclamo entero.
      //    [[norma-una-asercion-mal-escrita-acusa-al-producto]]
      const siguen = equipos.length - mudas.length;
      lineasGps.push(
        `🟡 *${mudas.length} unidad${mudas.length > 1 ? "es" : ""} sin reportar* hace más de ` +
        `${MIN_MUDO} minutos:\n` + mudas.join("\n") +
        (siguen > 0
          ? `\nLas otras ${siguen} sí están reportando, así que la entrega viene andando.`
          : `\n⚠️ NINGUNA unidad está reportando: esto no parece de los equipos.`)
      );
    }

    // ── 3. ERRORES: ¿DE QUIÉN? ────────────────────────────────────
    // ⛔ ANTES DECÍA SIEMPRE «el proveedor de GPS está devolviendo error», y eso ES
    //    FALSO cuando el que falló fue el INSERT en NUESTRA base. El 2/11/2026, con la
    //    base caída 2 h 36 min, `ultimo_error` guardó «insert: PGRST002 Could not query
    //    the database» — un error nuestro — y el vigilante lo iba a reportar como culpa
    //    del proveedor.
    // ⛔ Y NO ES COSMÉTICO: Máximo pidió ese mismo día que estos avisos vayan al
    //    PROVEEDOR para reclamarle. Mandarle un reclamo por una falla nuestra destruye
    //    la credibilidad del reclamo de verdad.
    //    [[norma-una-asercion-mal-escrita-acusa-al-producto]]
    const esNuestro = (t: string) =>
      /PGRST|Could not query the database|Connection terminated|insert:|statement timeout|fetch failed|ECONNRESET/i.test(t);
    const conError = estados.filter((e) => e.ultimo_error);
    const errs: string[] = [], errsNuestros: string[] = [];
    for (const e of conError) {
      const txt = String(e.ultimo_error);
      const k = `gps-error-${e.cam}-${txt.slice(0, 40)}`;
      if (await yaAviso(k)) continue;
      const nuestro = esNuestro(txt);
      (nuestro ? claves : clavesGps).push(k);
      (nuestro ? errsNuestros : errs).push(`• ${e.cam}: ${txt.slice(0, 90)}`);
    }
    if (errsNuestros.length) {
      lineas.push(
        `🟡 *${errsNuestros.length} unidad(es) con error AL GUARDAR, de nuestro lado* ` +
        `(no es el proveedor):\n` + errsNuestros.join("\n") +
        `\nSi la base estuvo caída, es el rastro de eso y se limpia solo en la próxima corrida.`
      );
    }
    if (errs.length) {
      lineasGps.push(`🟡 *El proveedor de GPS está devolviendo error:*\n` + errs.join("\n"));
    }

    // ── 4. LAS CALLES FIJAS DEL DIA ────────────────────────────────
    // Hay calles con camion EXIGIDO fijo: cuando toca esa parroquia, esa unidad las
    // tiene que recorrer, sin ambiguedad. Esto comprueba, calle por calle, si paso.
    // ⛔ SOLO EN LA CORRIDA DE LA TARDE. El cron corre 10:40 y 17:40 VE; a las 10:40
    //    la unidad todavia no llego y avisar seria una falsa alarma que ensena a
    //    ignorar el aviso. A las 17:40 queda margen para mandar a alguien.
    // ⛔ Y SI NO SE PUDO PREGUNTAR, SE DICE. Un `[]` por error se lee igual que «esta
    //    todo recorrido», y aca el silencio es justo lo que no puede pasar.
    if (horaNegocio() >= 14) {
      const fijas = await rpc("calles_fijas_del_dia", { p_fecha: null });
      if (rpcFallado.includes("calles_fijas_del_dia")) {
        const k = `calles-fijas-sin-poder-mirar-${hoyVE()}`;
        claves.push(k);
        if (!(await yaAviso(k))) {
          lineas.push(
            `🔴 *No se pudo comprobar las calles vigiladas.* La consulta fallo, ` +
            `asi que hoy NO se sabe si se recorrieron. No es «estan bien».`
          );
        } else { claves.pop(); }
      } else {
        // ⛔ ENSAYO, ATADO A `dry`. Medido: los tres dias de Olegario (22, 26 y 29/10)
        //    las cuatro calles quedaron recorridas, asi que NO HAY un caso real donde
        //    ver disparar esta alarma — y una alarma que nunca se vio funcionar se
        //    estrenaria el dia que hace falta que funcione. Con `?dry=1&ensayo=calles`
        //    se fuerza el caso positivo sobre las calles de verdad, sin mandar nada.
        //    [[norma-probar-el-camino-no-la-pieza]]
        const ensayoCalles = dry && new URL(req.url).searchParams.get("ensayo") === "calles";
        const tocaban = ensayoCalles ? fijas : fijas.filter((f: any) => f.le_tocaba);
        const faltan = ensayoCalles ? tocaban : tocaban.filter((f: any) => !f.recorrida);
        if (faltan.length) {
          const k = `calles-fijas-${hoyVE()}`;
          claves.push(k);
          if (!(await yaAviso(k))) {
            lineas.push(
              `🔴 *${faltan.length} de ${tocaban.length} calle(s) vigilada(s) sin recorrer hoy.*\n` +
              // ⛔ LA REFERENCIA VA SÍ O SÍ. El ensayo del 31/10 sacó esto, cuatro veces:
              //    «• (sin nombre en el callejero) (634 m) — exigida a JAC-B006».
              //    Correcto y COMPLETAMENTE INÚTIL: con eso no se puede mandar a nadie,
              //    y es la alarma que más importa del sistema. Los tramos vigilados no
              //    tienen nombre en el callejero, así que `referencia` trae la calle con
              //    nombre más cercana. Sólo se ve leyendo el texto que saldría.
              //    [[norma-probar-el-camino-no-la-pieza]]
              faltan.map((f: any) => {
                const donde = f.referencia ? ` cerca de ${f.referencia}` : "";
                const como = f.nombre && !String(f.nombre).startsWith("(sin nombre")
                  ? f.nombre : `tramo de ${f.metros} m`;
                return `• ${como}${donde} — exigida a ${f.cam_exigido}`;
              }).join("\n") +
              `\nTodavia hay tiempo de mandar la unidad.`
            );
          } else { claves.pop(); }
        }
      }
    }

    // ⛔ UN INFORME INCOMPLETO LO DICE. Si alguna consulta no se pudo hacer, el
    //    «sin novedad» de abajo seria mentira: se avisa igual.
    if (rpcFallado.length) {
      lineas.push(
        `⚠️ *Este informe puede estar incompleto:* no se pudo consultar ` +
        rpcFallado.join(", ") + `. Lo que no aparezca abajo no quiere decir que este bien.`
      );
    }

    if (!lineas.length && !lineasGps.length) {
      return new Response(JSON.stringify({
        ok: true, sin_novedad: true, unidades: equipos.length,
        min_sin_correr: Math.round(minSinCorrer),
        fallos: rpcDetalle.length ? rpcDetalle : undefined,
      }), { headers: { "Content-Type": "application/json" } });
    }

    const msg = lineas.length ? `🛰️ *Rastreo GPS*\n\n` + lineas.join("\n\n") : null;

    // ⛔ EL MENSAJE AL PROVEEDOR SE ESCRIBE DISTINTO. Es alguien de afuera: tiene que
    //    saber de quién le llega, qué se le pide y en qué unidades. Y NADA de lo
    //    nuestro — ni el conector, ni las calles vigiladas, ni el estado de la base.
    const msgGps = lineasGps.length
      ? `*Inversiones Betangar, C.A.* — rastreo de flota\n\n` + lineasGps.join("\n\n") +
        `\n\nAgradecemos revisar y confirmar.`
      : null;

    // ⛔ LA FRANJA ES PARA EL DE AFUERA. A la casa se le escribe a cualquier hora; a un
    //    tercero, entre las ${FRANJA_DESDE} y las ${FRANJA_HASTA}. Fuera de eso NO se
    //    manda y NO se marca la clave, así el aviso sale solo en la próxima corrida en
    //    vez de perderse. [[norma-hora-del-destinatario-antes-de-enviar]]
    const hora = horaNegocio();
    const puedeAlProveedor = hora >= FRANJA_DESDE && hora < FRANJA_HASTA;

    if (!dry) {
      const cola = [];
      if (msg) cola.push({ tipo: "gps_vigilante", telefono: AVISAR_A, mensaje: msg, ref: "gps-vigilante" });
      if (msgGps && puedeAlProveedor)
        cola.push({ tipo: "gps_proveedor", telefono: AVISAR_GPS, mensaje: msgGps, ref: "gps-proveedor" });
      if (cola.length) await encolar(cola);
      // Lo de la casa se marca siempre que se haya mandado; lo del proveedor, sólo si
      // de verdad salió. Así un aviso retenido por la hora reaparece en la próxima.
      if (msg) for (const k of claves) await marcar(k);
      if (msgGps && puedeAlProveedor) for (const k of clavesGps) await marcar(k);
    }

    return new Response(JSON.stringify({
      ok: true, dry,
      avisos: lineas.length, mensaje: msg,
      avisos_proveedor: lineasGps.length, mensaje_proveedor: msgGps,
      al_proveedor: msgGps ? (puedeAlProveedor ? AVISAR_GPS : "fuera de franja, sale en la proxima corrida") : null,
      claves, claves_proveedor: clavesGps,
      fallos: rpcDetalle.length ? rpcDetalle : undefined,
    }), { headers: { "Content-Type": "application/json" } });

  } catch (e) {
    // El error se devuelve, no se traga: un vigilante que falla en silencio es
    // peor que no tener vigilante, porque encima da tranquilidad.
    return new Response(JSON.stringify({ ok: false, error: String(e) }), {
      status: 200, headers: { "Content-Type": "application/json" } });
  }
});
