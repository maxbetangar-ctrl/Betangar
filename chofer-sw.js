// ═══════════════════════════════════════════════════
// BETANGAR — Service Worker para chofer.html
// PWA Offline-First para choferes
// ═══════════════════════════════════════════════════

const CACHE_NAME = 'betangar-chofer-20261222-mecanicos-lista'  // v81: Mecánicos (Juan Carlos Dávila y Néstor Briñez) visibles directo en lista de choferes para movimientos de patio (km/combustible). // v80: Fix TypeError .catch() en chofer_gps_movil_guardar + fallback móvil al abrir urlImau tras await.
;// v66: LA JORNADA LE GANA AL CALENDARIO. Maximo, 14/11/2026: «me siguen escribiendo los choferes por diferentes turnos y estan colapsados porque unos no pueden cerrar, otros abrir; todo se complico desde que abrimos los turnos». `hoy` era una fecha de CALENDARIO y a las 00:00 rodaba llevandose el turno. Medido en el B008 en 36 horas: Yurvenis cerro su noche a las 02:39, el telefono lo tiro al dia nuevo, y ahi abrio y cerro una JORNADA DE DOS MINUTOS (02:39->02:41) peleando por registrar su llegada; despues su turno de DIA (06:08-15:58) quedo guardado como NOCTURNO porque el telefono seguia en modo noche, y con el cupo nocturno ocupado y cerrado el chofer de esa noche NO PODIA ABRIR. Cuatro jornadas fantasma asi desde el 04/11, todas de 1 a 4 minutos y todas pegadas a un cambio de turno. Ahora: mientras una jornada NOCTURNA este abierta manda ella y la medianoche no la corta -- `hoy` y el turno se quedan pegados a la jornada, que se abre al guardar la SALIDA y se cierra al registrar la LLEGADA. ⛔ Y tiene HORA DE CORTE a las 05:00: sin eso, un telefono que nadie cerro se quedaria pegado a anoche para siempre y el chofer de la mañana escribiria en el dia de ayer. El corte no esta puesto a ojo -- medido sobre la operacion real, el trabajo de noche nunca paso de la 01:50 y la salida mas temprana de la mañana fue 05:34: las 05:00 es el unico hueco donde no se pisa ninguna de las dos. Tambien se ato a la jornada la IDENTIDAD del chofer (vencia a medianoche y lo devolvia a «¿Quien maneja hoy?» en plena jornada) y el recargado automatico (comparaba contra el calendario: con la jornada mandando habria recargado en bucle). Probado en navegador con el reloj corrido: a las 02:00 sigue en su jornada y puede cerrar; a las 06:30 el dia amanece limpio y el rescate de v65 sigue andando. ⚠️ Este bump es para el telefono que estuvo SIN senal. ;// v65: SE PUEDE CERRAR EL TURNO DE LA NOCHE QUE CRUZO LA MEDIANOCHE. Maximo, 13/11/2026: «hay choferes que no logran cerrar lo del turno de la noche». La jornada nocturna cruza las 00:00 y `hoy` es una fecha de calendario: a medianoche rueda, y con ella ruedan la llave del turno, las 13 claves locales del dia y hasta la identidad del chofer (`btg_chofer_dia_<cam>` se guarda con la fecha). A las 02:00, con su jornada abierta, al chofer lo devuelve a «¿Quien maneja hoy?» y despues aterriza en un checklist DIURNO en blanco del dia nuevo: su jornada queda SIN NINGUNA PUERTA desde el telefono. Medido en la base: las dos unicas nocturnas (06/11, B004 y B009) abrieron 18:35 y 19:15 y NINGUNA cerro; el B009 registraba viajes a la 01:50 del 07/11, con fecha del 07 mientras su checklist vive en el 06. Ahora, si quedo una jornada nocturna de ayer sin llegada, sale un aviso en TODAS las pestañas —el chofer vive en VIAJES— con un formulario que pide SOLO lo de esa noche: km, hora, nivel de combustible y los cm si los midio. ⛔ NO toca `hoy` ni `CL_TURNO`: escribe esa fila con (fecha, cam, turno) explicitos y nada mas, asi un chofer que lo toque a las 6:30 de la mañana no registra su jornada nueva con la fecha de ayer. Y manda SOLO las claves de la llegada, porque la RPC solo pisa lo que viene: mandar de mas le borraria la inspeccion que ese chofer lleno al salir. El odometro que BAJA se rechaza igual que en el checklist normal (lo mas comun es escribir ahi los cm del tanque). ⚠️ Que `hoy` deje de rodar a medianoche es el arreglo de fondo y NO esta hecho: toca la pieza que usan los doce a las 5:40 y va aparte. Probado en navegador: `pruebas/ver-dos-turnos-chofer.mjs`, 25 comprobaciones. ⚠️ Este bump es para el telefono que estuvo SIN senal. ;// v64: SE PIDE EL MEDIO CENTIMETRO. En este tanque 1 cm son 11,94 L, asi que redondear al centimetro mete +-34 L de incertidumbre en la jornada -- mas que todo lo que consume un turno (~29 L), y por eso el cuadre por turno no tenia resolucion. Anotando el medio, la incertidumbre baja a 17 L. La casilla ya aceptaba decimales (step=0.1); lo que faltaba era PEDIRLO. Y la tolerancia de la auditoria ahora se ajusta SOLA a la precision de cada lectura: entera +-1 cm, media +-0,5, mas fina +-0,25 -- premia al que mide mejor en vez de castigar a todos igual. ⚠️ Este bump es para el telefono que estuvo SIN senal. ;// v63: LA MEDICION DEL TANQUE TAMBIEN ES POR TURNO, y faltaba. La v61 metio el turno en la llave del checklist y la v62 en la de la cuadrilla; `combustible_mediciones` quedo con la llave vieja `(vehiculo_id, fecha, momento)`, asi que el segundo chofer del dia NO agregaba su medicion: PISABA la del primero. Medido el 06/11/2026: Jorwin salio con el JAC-B009 marcando 37 cm, el nocturno registro su salida con 34, y la auditoria mostro 34 -> 34, o sea CERO consumo en 103 km. Ese dia hubo exactamente 2 unidades con dos turnos (B004 y B009) y exactamente esas 2 perdieron la salida del diurno. Lo reporto Maximo, que revisa esa auditoria todos los dias. Ahora el turno viaja en la fila y entra en la llave unica; ademas la BASE lo DEDUCE del checklist por el nombre de quien registra, porque un telefono con la app vieja en cache mandaria 'diurno' siempre -- que es justo el bug. ⚠️ Este bump es para el telefono que estuvo SIN senal. ;// v62: LA CUADRILLA TAMBIEN ES POR TURNO. La v61 cambio la llave de `cuadrilla_dia` y dejo rota `cuadrilla_declarar`, que nombraba la llave vieja en su `on conflict`: la funcion que llama CADA CHOFER al declarar su cuadrilla a las 5:40 habria devuelto un error de base. Se detecto buscando a mano quien mas usaba las llaves viejas, no porque algo avisara. Y el borrado de adentro tambien se acoto: sin eso, el chofer de la noche le borraba la cuadrilla al de la manana al declarar la suya. ;// v61: DOS TURNOS AL DIA. La operatividad cambio (Maximo, 04/11/2026): en el turno nocturno los choferes CAMBIAN DE UNIDAD y con ellos los ayudantes, asi que cada turno lleva su propio checklist de salida y llegada, sus viajes y su cuadrilla. Hasta hoy era imposible y no por la pantalla: `checklist` era UNIQUE (fecha, cam) -- UNA fila por unidad por dia -- y el segundo turno no tenia donde escribir. Ahora el turno entra en la llave, el banner de "dia cerrado" ofrece ENTREGAR LA UNIDAD (suelta la identidad del chofer y su cuadrilla para que entre el siguiente) y el turno se ve en el ENCABEZADO desde cualquier pestana -- no alcanzaba con ponerlo en el checklist, porque el chofer pasa casi todo el rato en VIAJES y ahi es donde toca los botones. ⛔ Lo delicado eran las CLAVES LOCALES: las 13 claves del dia llevan ahora sufijo de turno, porque sin eso el chofer de la noche abre la app y se encuentra "dia cerrado" sin haber salido -- el mismo accidente del 31/07 con el 0 como odometro, y se ve igual: "la app no deja". El DIURNO se queda SIN sufijo a proposito para que ningun telefono pierda lo que ya tiene cargado de hoy. ⚠️ Este bump es para el telefono que estuvo SIN senal. ;// v60: LA CAMARA BLOQUEADA AHORA LA SABE LA OFICINA, NO SOLO EL CHOFER. `dispositivo_permisos` estuvo VACIA — 0 filas — desde que la pieza existe, el 11/08/2026 (b4ad0eb), mientras la oficina seguia recibiendo «dice que no tomo la foto cuando si la tomo», que es el sintoma exacto de un telefono con la camara bloqueada. El 02/11/2026 Maximo lo reporto como «esta caido el sistema». Medido el 03/11: el camino del SERVIDOR anda (se llamo `permiso_reportar` con la llave anon, igual que el telefono, HTTP 204 y la fila aparecio), `permisos.js` se sirve, y en un navegador real las cuatro condiciones de `reportarPermisos()` se cumplen. Lo que fallaba era de diseno: `if(!e[t]) return` TIRABA el dato cuando el navegador no sabia contestar, y entonces «este telefono no te lo puede decir» se leia IGUAL que «esta pantalla nunca corrio» — las dos cosas eran cero filas, y por eso tres meses de silencio no se pudieron interpretar. Ahora: `desconocido` se GUARDA, la falla real de getUserMedia se reporta con su nombre de error y con lo que dice el permiso (son tres arreglos distintos en el telefono: NotAllowedError / NotFoundError / NotReadableError), se cuenta la RACHA de fallas, y cuando la camara abre bien la marca se APAGA — sin eso un telefono arreglado queda marcado como roto para siempre y la pantalla de la oficina se vuelve un cementerio que nadie mira. ⛔ Y OJO con la causa: el caché viejo NO era el culpable, se descarto midiendo (este archivo subio de version el 29/10, 26/10, 15/10, 12/10 y 07/10, todas despues del 11/08, asi que los telefonos SI bajaron el codigo nuevo). Por que no reportaba en los telefonos sigue SIN PROBARSE; este cambio es justamente lo que convierte ese silencio en un dato. ⚠️ Este bump es para el telefono que estuvo SIN senal. ;// v59: LA MEDICION DE HOY YA NO PUEDE VENIR DE AYER. El 29/10/2026 Andry Ortega (JAC-B010) midio la regla al salir y marcaba 12 cm, pero la casilla "CM al SALIR del galpon" ya traia 18 puestos: los de la jornada anterior. Se guardaron los 18 — 201,50 L en vez de 129,86 L, 71,64 litros que nadie echo. En la MISMA fila el odometro repitio 24233 km, el mismo del 28/10 y el mismo con el que la unidad llego el 27/10, aunque el 28 hizo tres viajes. NADIE escribia ese numero: el navegador repone el valor de una casilla de texto cuando la pagina se recarga, y esta app se recarga SOLA al cambiar el dia. Pasada la medianoche con la app abierta, los numeros de ayer vuelven a la pantalla de hoy, donde ya no hay base ni borrador que los pise. Ahora: autocomplete="off" en las ocho casillas, las casillas se vacian a proposito al arrancar (UNA vez por carga, en DOMContentLoaded y no al volver internet, que le borraria al chofer lo que esta escribiendo), y el cm de la manana se LEE DE LA BASE — antes la etiqueta decia "ya registrado esta manana" y mostraba lo que habia quedado en el DOM, asi que recargada salia vacia afirmando que ahi habia un dato. Medido: 15 salidas repiten exacto el cm de la salida anterior (11 con una llegada distinta en medio) y 9 repiten el km_salida, sobre 1.089 pares de dias consecutivos. Probado: 6 casos x 6 repos, con verificacion al reves contra el archivo anterior. ⚠️ Este bump es para el telefono que estuvo SIN senal. ;// v58: EL AVISO DE QUE FALTA EL NIVEL DE COMBUSTIBLE AL LLEGAR SE QUEDA PUESTO. Era un toast y se desvanecia: el 24/10/2026 Melvin Barboza (JAC-B004) lleno el km de llegada (26.313) y los centimetros del tanque, toco Guardar, y el checklist NO se guardo porque no habia marcado el nivel. El aviso salio y se fue; el se quedo viendo sus datos escritos en la pantalla, creyendo que estaban guardados, y reporto «algo no anda bien». Le paso lo mismo a Jhan Roa (B006) y a Andry Ortega (B010) ESE MISMO DIA: tres unidades sin cerrar. La alarma de las 20:00 funciono y les aviso a los tres, pero desde el telefono eso se lee como que la app miente. Ahora el motivo queda A LA VISTA (recuadro rojo + contorno en los botones) hasta que se marque, y se apaga solo al marcarlo. ⚠️ Con senal el documento ya baja fresco (network-first con no-store); este bump es para el telefono que estuvo SIN senal. ;// v57: EL CACHE DEL TANQUE EN EL TELEFONO CADUCA A LAS 24 h. `btg_tanque_<unidad>` se guardaba y no caducaba NUNCA, asi que un telefono que no recargara seguia convirtiendo centimetros a litros con una tabla vieja. El 12/10/2026 dejo de ser teorico: al corregir el recorrido de la regla de una unidad y una unidad de 27 a 48 cm, una lectura de 37 paso de RECHAZADA a valida, asi que un telefono con la tabla de 27 escribia litros un 30% altos y el servidor ya no los marcaba -- subir un tope apago la alarma que tapaba el cache viejo. Es el MISMO agujero que ya se tapo al lado en `btg_flags_` (24 h, por el caso de Eugenio Espina). Vencido se cae del lado SEGURO: sin tabla no se inventan litros, la pantalla dice que salen despues y la medida en cm se guarda igual. Y de fondo: desde hoy los litros los calcula LA BASE (`tanque_veredicto`), que ignora lo que manda el telefono, asi que un cache viejo ya no puede ensuciar el dato guardado -- solo lo que el chofer VE mientras escribe. Probado: 5 casos (sin cache, fresco, 25 h, formato viejo sin `en`, cache corrupto) x 6 repos. ⚠️ Este bump es para el telefono que estuvo SIN senal: con senal el documento ya baja fresco (network-first con no-store). ;// v56: LA APP DEL CHOFER HABLA DE USTED, Y ESTA VEZ EN LOS SEIS. El cambio se hizo el 28/09 y quedo A MEDIAS: solo en Betangar — que encima es el repo con menos texto, porque ni instructivo tiene. Los otros cinco seguian con el instructivo entero en voseo (Escaneas / elegis / pones / tu camion / vos manejaste), la identificacion en tuteo (Ingresa a tu unidad, Escribi tu nombre, Ultimos 4 de tu cedula, Elegi tu nombre en la lista, Escribi tu clave) y el cartel de permisos diciendo «mejor hacelo ahora» — que es justo la captura que mando Yohendry Tapia el 07/10. Lo decidio Maximo el 18/08: de USTED al dueno, al director, al chofer y al ayudante; nunca de vos ni de tu.    // 28/09/2026: el tope del dia pasa de 4 a 8 viajes (turno de noche). El telefono que tenga el HTML viejo en cache seguiria viendo 4 botones.;  // v55: LA LECTURA DE LA REGLA SE CLASIFICA EN TRES. Pasarse por poco (el tope puede estar CORTO, como el una unidad que marcaba 48 con el tope en 27) no es lo mismo que escribir los LITROS en el campo de los centimetros (una unidad marco 75 y su tanque tiene 76,8 L; una unidad marco 600, que es su capacidad; una unidad marco 7.129), ni que escribir un numero que no es de este mundo. Cada caso pregunta otra cosa, y lo imposible es lo unico que no se guarda. ⛔ Y EN BETANGAR, TONY GAS, VIDECA Y LAS DOS DEMOS ADEMAS: este camino RECHAZABA todo con un return seco, asi que con el tope mal cargado el chofer NO podia cerrar su jornada salvo anotando un numero mas bajo — una medicion inventada con cara de buena. Eso se convirtio en una PREGUNTA en flotilla-app el 12/09 y nunca llego a los otros cinco. Y de paso: el aviso decia «Tu tanque» en cuatro de los seis repos, y en esta casa se habla de USTED.  v54: AL TOCAR EL NUMERO DEL VIAJE AHORA SALE CONFIRMAR O CANCELAR. Lo pidio Alejandra Castillo el 21/09: «por error de dedo marcan sin querer los viajes». Y el chofer NO puede desmarcarlo desde el telefono, asi que el toque de mas lo tenia que corregir la oficina. La confirmacion sola no alcanzaba —el segundo toque del reflejo cae sobre el «Si»— asi que el boton de confirmar NACE DESHABILITADO y solo toma a los 600 ms. Probado en un navegador: el toque no registra, el toque-reflejo tampoco, cancelar no registra, y confirmando SI registra. ⛔ Y EN VIDECA Y LA DEMO ADEMAS: el viaje se escribia DIRECTO a `viajes_chofer`, que no tiene INSERT para `anon` desde el 14/09 — el upsert fallaba y el codigo lo mandaba a la cola offline, asi que el chofer veia «Viaje registrado» y no llegaba nunca. Los otros tres repos ya pasaban por la RPC `chofer_viaje_guardar`; estos dos quedaron afuera de esa tanda. Latente: videca tiene 0 viajes y la demo ninguno desde el 13/08. // v53: anomalias, porteria y el aviso de km salen por RPC. La tabla se le cerro a `anon` el 14/09 y el chofer entra SIN login: con el HTML viejo en cache esas tres dan 401. El sw es network-first con no-store para el documento, asi que un telefono CON senal ya baja el fresco — este bump es para el que estuvo SIN senal, que es justo el que tiene la cola llena.  // v52: AHORA SE PREGUNTA QUIEN MANEJA. Hasta hoy el nombre del chofer salia de un mapa camion→nombre escrito a mano en chofer.html, uno fijo por unidad. Medido contra las planillas (01/06→11/09): de 746 checklists comparables, 217 (29,1%) estaban firmados por quien NO manejo — JAC-B003 decia «MANUEL» y manejaba ANDRY CUBA 60 veces; B005 decia HELY URDANETA y manejaba ALEXANDER HERNANDEZ 43; B009 decia RICHARD VILLALOBOS y manejaba JORWIN FARIA 35. Y Hely y Richard estan INACTIVOS: 55 checklists de 30 dias firmados por dos personas que ya no trabajan aca. Ahora se identifica con nombre + los ultimos 4 de la cedula, validado EN EL TELEFONO contra el hash de `empleados_publicos` (anda sin senal), una vez por dia y por unidad. Es OBLIGATORIO por decision de Maximo: sin identificarse no se guarda el checklist. Y un paso 2, NO obligatorio: hasta 3 ayudantes, que van a `cuadrilla_dia` — NO a asistencia: un chofer no puede crearle el dia a nadie. // v51: la app dejaba de distinguir NO PUDE LLEGAR de ME DIJERON QUE NO. Cuando el servidor rechazaba la surtida, mostraba el error y acto seguido lo PISABA con un toast de exito: "Guardada (se sube al reconectar)". Eso tuvo la carga de combustible rota TRES DIAS (26 al 29/08) sin que nadie reportara nada — a nadie le aparece un problema cuando la pantalla dice guardada. Ahora son tres mensajes distintos, y la cola deja de reintentar callada: al tercer rechazo del servidor avisa que NO es falta de senal. El dato NUNCA se tira. // 🔴 v50 ARREGLA LO QUE DE VERDAD IMPEDIA CARGAR LA SURTIDA, y no era el cambio del dia: el candado del precio del 26/08 llamaba a `_surPrecioSel()`, una funcion que NO EXISTE, para validar una casilla `sur-precio` que tampoco existe en la app del chofer (aca el costo sale solo; el precio se teclea en la app de OFICINA). Como esa linea corre antes de la foto y del GPS, tocar Registrar lanzaba un ReferenceError y NO PASABA NADA: sin mensaje, sin error a la vista. Estuvo roto TRES DIAS (26 al 29) y no se noto porque se surte los sabados. // v49: vuelve el cambio de la v47 (el selector "de donde surtiste" ya no trae respuesta puesta: ese default mando 1.811 L a la cuenta equivocada) pero SIN rechazar al guardar. La v47 sacaba un error rojo donde antes daba Registrar y listo, y hubo que revertirla en caliente un sabado con la flota surtiendo. Ahora se avisa ANTES: el boton dice "Primero toca de donde surtiste" y los tres quedan en ambar hasta que se elija; el chequeo al guardar es la ultima red y lleva al chofer hasta los botones. Probado en un navegador de verdad, no con curl: al abrir, al elegir, y tocando Registrar sin elegir. // v48 REVIERTE la v47. La v47 quito el valor por defecto de "de donde surtiste" y exigio elegir antes de guardar; salio un SABADO a las 17:15 y los choferes surten los sabados de tarde (el 22/08 cargaron 7 unidades entre 17:31 y 20:04). A los minutos llamaban todos diciendo que no podian cargar. El cambio era correcto de fondo -- el default mando 1.811 L a la cuenta equivocada -- pero se metio en caliente, sin avisarle a nadie y una hora antes de la tanda semanal. Se rehace con la flota parada y avisando primero. ⛔ El numero SUBE aunque el contenido vuelva atras: si se reusara un CACHE_NAME viejo, los telefonos que ya tomaron la v47 no verian nunca la correccion. // v47: el selector "de donde surtiste" ya NO trae "Galpon 1" preseleccionado y no se puede guardar sin elegir. Medido el 29/08 cruzando las surtidas con la ubicacion: 8 cargas quedaron registradas como salidas del tanque del galpon y las 8 se hicieron DENTRO de una estacion de servicio (1.811 L). Fueron 8 choferes distintos, UNA vez cada uno, y todos usan "Estacion" el resto del tiempo: no fue gente despistada, fue la marca que ya venia puesta. Y era la opcion que casi nunca corresponde — 64 surtidas en estacion contra 8 del galpon, y "Galpon 2" no se uso jamas. // el campo de kilometraje ahora fuerza el teclado NUMERICO (type=tel + pattern): inputmode es solo una sugerencia y hay teclados que la ignoran, y al chofer le abria el de letras. Lo reporto Omar Nava, Betangar (2026-08-19) // v-borrador: el checklist guarda lo que el chofer va llenando y lo repone si la app se recarga; el nivel de combustible al llegar pasa a ser OBLIGATORIO; y si la unidad no se puede medir con regla ya no se le exigen los centimetros (2026-08-19) // v46: en Modo Llegada los CM de SALIDA quedan bloqueados: al regresar en la noche volvia a pedir la medida de la mañana como si hubiera que medir otra vez (lo reporto el jefe de operaciones de otra empresa, 2026-08-18). Se BLOQUEA y no se oculta: el chofer necesita ver con cuanto salio // v45: el km de SALIDA que va para ATRAS se RECHAZA (el candado de «bajo» existia solo en la llegada) — un chofer puso 43 km, que eran los CENTIMETROS DEL TANQUE, y entro sin aviso (2026-08-18). Y el mensaje explica el POR QUE, el numero de referencia y que escribir: un error que no se explica preocupa al chofer y no resuelve // v44: una altura IMPOSIBLE se RECHAZA, ya no se topa — 175 cm en un tanque de 52,5 salia por pantalla como «596,06 L» y se leia como una medicion real (2026-08-17). Gracia de 2 cm para el tanque al borde: las lecturas de 53/54 son legitimas y no se trancan // las fotos de trazabilidad Y de la surtida se toman con la CÁMARA EN VIVO: ya no se pueden sacar de la biblioteca (2026-08-03) // // v41: URGENTE — el km de entrada en 0 (camion que salio y no ha vuelto) mandaba la pantalla a 'dia cerrado' y trancaba al chofer: un 0 NO es un odometro // v40: la medicion del tanque ya no se duplica (upsert + candado en la BD), la pantalla dice cuando el dia ya quedo registrado y sincronizarCola no corre dos veces a la vez // v38: los MILES se ponen solos en los numeros que escribe el chofer (km y litros) + tope duro por surtida // v37: cubicacion REAL del tanque JAC (medido 60x52,5x199, esquinas r=12,54) — la recta de 13,04 L/cm era 600/46 y topaba en 46 cm lecturas legitimas de 50 // v36: banner de AVISO por unidad (RPC aviso_unidad, caduca solo) — ej. corrección de km // v35: fotos nunca en base64 dentro de la fila (cola local + reintentos) + compresión 0.7 // // v34: entregas — guardar SIN GPS ya no revienta + mensaje que dice qué tocar si la ubicación está bloqueada // v33: quitado ítem "Repuesto" del checklist (no se lleva caucho de repuesto en vía) // v31: + módulo Surtir combustible (por surtida) // v29: huecos chofer — incidencia offline no se pierde (COLA_INC), checklist en cola se fusiona, fecha 'hoy' se recalcula al amanecer


// Credenciales anon (públicas, ya expuestas en chofer.html) para que el SW pueda subir
// directo por REST cuando la app está cerrada. RLS protege la base igual que en la app.
const SUPA_URL = 'https://hrkjddehqnzcqwlkklqm.supabase.co';
const SUPA_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imhya2pkZGVocW56Y3F3bGtrbHFtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc2NTk1NzIsImV4cCI6MjA5MzIzNTU3Mn0.kqWKthyZfPZ86toql7shGByF-ZhUpcQUS4Jw4RnG_ko';

// Archivos a cachear para funcionar sin internet
const ARCHIVOS_CACHE = [
  '/chofer.html',
  '/permisos.js',
  '/nativo-bridge.js',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js'
];

// ══ INSTALL — cachear archivos al instalar ══
self.addEventListener('install', function(event) {
  console.log('[SW] Instalando Betangar Chofer SW...');
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      console.log('[SW] Cacheando archivos...');
      return cache.addAll(ARCHIVOS_CACHE).catch(function(err) {
        console.log('[SW] Error cacheando (normal en desarrollo):', err);
      });
    })
  );
  // Activar inmediatamente sin esperar
  self.skipWaiting();
});

// ══ ACTIVATE — limpiar caches viejos ══
self.addEventListener('activate', function(event) {
  console.log('[SW] Activando...');
  event.waitUntil(
    caches.keys().then(function(cacheNames) {
      return Promise.all(
        cacheNames
          .filter(function(name) { return name !== CACHE_NAME; })
          .map(function(name) {
            console.log('[SW] Eliminando cache viejo:', name);
            return caches.delete(name);
          })
      );
    })
  );
  // Tomar control inmediato de todas las pestañas
  self.clients.claim();
});

// ══ FETCH — estrategia: Network First, Cache Fallback ══
self.addEventListener('fetch', function(event) {
  var url = event.request.url;

  // No interceptar peticiones a Supabase (siempre van a red)
  if (url.includes('supabase.co') || url.includes('callmebot.com')) {
    return;
  }

  // El DOCUMENTO (chofer.html) se pide SIEMPRE fresco a la red (bypass de la caché HTTP de
  // GitHub Pages) para que el chofer no se quede con una versión vieja. El resto: network-first normal.
  var esDoc = (event.request.mode === 'navigate') || url.indexOf('chofer.html') >= 0;

  // Para el chofer.html y sus recursos: Network First
  event.respondWith(
    // ⛔ `no-cache`, NO `no-store`: los dos piden a la red, pero `no-store` saltea el pedido
    // CONDICIONAL, asi que el servidor no puede contestar 304 y el telefono se baja el
    // chofer.html entero en cada apertura. `no-cache` revalida siempre y la frescura es la
    // misma. Medido en FlotaMax: unas 13 MB por mes por chofer de mas.
    (esDoc ? fetch(url, { cache: 'no-cache' }) : fetch(event.request))
      .then(function(response) {
        // Si la respuesta es válida, actualizar cache
        if (response && response.status === 200) {
          var responseClone = response.clone();
          caches.open(CACHE_NAME).then(function(cache) {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      })
      .catch(function() {
        // Sin internet: servir desde cache
        console.log('[SW] Sin internet, sirviendo desde cache:', url);
        return caches.match(event.request).then(function(cached) {
          if (cached) return cached;
          // Si no hay cache y es el chofer.html, servir la versión cacheada principal
          if (url.includes('chofer.html')) {
            return caches.match('/chofer.html');
          }
          return new Response('Sin conexión', { status: 503 });
        });
      })
  );
});

// ══ SYNC — background sync: sube los pendientes AUNQUE la app esté cerrada (Android) ══
// Lee el espejo en IndexedDB (que chofer.html llena al encolar) y sube por REST a Supabase.
// Además avisa a los clientes abiertos para que refresquen su UI. iPhone no dispara este
// evento → allí sube cuando el chofer abre la app.
self.addEventListener('sync', function(event) {
  if (event.tag === 'sync-viajes') {
    console.log('[SW] Background sync viajes...');
    event.waitUntil(Promise.all([
      flushStore('vj', 'chofer_viaje_guardar'),
      notificarClientes('SYNC_VIAJES')
    ]));
  }
  if (event.tag === 'sync-checklist') {
    console.log('[SW] Background sync checklist...');
    event.waitUntil(Promise.all([
      flushStore('cl', 'chofer_checklist_guardar'),
      notificarClientes('SYNC_CHECKLIST')
    ]));
  }
});

async function notificarClientes(tipo) {
  const clients = await self.clients.matchAll();
  clients.forEach(function(client) { client.postMessage({ type: tipo }); });
}

// ── IndexedDB (el SW no puede leer localStorage, sí IndexedDB) ──
function idbOpenSW() {
  return new Promise(function(res, rej) {
    var rq = indexedDB.open('btg_chofer', 1);
    rq.onupgradeneeded = function() { var db = rq.result; if (!db.objectStoreNames.contains('cl')) db.createObjectStore('cl'); if (!db.objectStoreNames.contains('vj')) db.createObjectStore('vj'); };
    rq.onsuccess = function() { res(rq.result); };
    rq.onerror = function() { rej(rq.error); };
  });
}
function idbEntriesSW(db, store) {
  return new Promise(function(res) {
    try {
      var out = [], cur = db.transaction(store, 'readonly').objectStore(store).openCursor();
      cur.onsuccess = function() { var c = cur.result; if (c) { out.push({ key: c.key, val: c.value }); c.continue(); } else res(out); };
      cur.onerror = function() { res(out); };
    } catch (e) { res([]); }
  });
}
function idbDelSW(db, store, key) { try { db.transaction(store, 'readwrite').objectStore(store).delete(key); } catch (e) {} }

// Sube todos los pendientes de un store por REST. Idempotente (on_conflict + merge-duplicates).
// Borra del espejo solo lo que subió OK; lo que falle (sin señal) queda para el próximo sync.
// ⛔ SUBE POR RPC, NO CONTRA LA TABLA. La llave `anon` que usa este worker ya no tiene permisos
// sobre `viajes_chofer` ni `checklist`: se los quitamos el 15/08 para que nadie pueda leer la
// operación con la llave que está en el JS público. Si esto siguiera apuntando a
// `/rest/v1/<tabla>`, la cola de fondo moriría EN SILENCIO — el chofer cierra la app creyendo que
// lo suyo sube solo, y no sube nunca.
async function flushStore(store, rpc) {
  var db;
  try { db = await idbOpenSW(); } catch (e) { return; }
  var items = await idbEntriesSW(db, store);
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    try {
      var r = await fetch(SUPA_URL + '/rest/v1/rpc/' + rpc, {
        method: 'POST',
        headers: {
          'apikey': SUPA_KEY,
          'Authorization': 'Bearer ' + SUPA_KEY,
          'Content-Type': 'application/json',
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify({ p: it.val })
      });
      if (r.ok) idbDelSW(db, store, it.key);
    } catch (e) { /* sin señal: se reintenta en el próximo sync */ }
  }
}

// ══ MESSAGE — recibir mensajes del cliente ══
self.addEventListener('message', function(event) {
  if (event.data && (event.data.type === 'SKIP_WAITING' || event.data.tipo === 'skipWaiting')) {
    self.skipWaiting();
  }
});

console.log('[SW] Betangar Chofer Service Worker cargado v2');
