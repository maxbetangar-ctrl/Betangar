// ════════════════════════════════════════════════════════════════════════════════════════════
// RESUMEN-SOCIOS — Informe Semanal Fijo (Lunes a Domingo) estándar CFO / Auditoría
//
// Reglas estructurales (29/12/2026):
//   1. Ventana fija e invariable Lunes a Domingo (`btg_ciclo_alcaldia_listo()`), alineada con
//      Planillas, Nómina y Combustible. Cero micro-ciclos erráticos.
//   2. Aduana de Pre-Cierre los lunes (`motivo = 'precierre_lunes'`): el lunes a las 09:00 VE NO
//      envía borrador crudo a los socios; envía un aviso de Pre-Cierre a Máximo y Administración
//      para clasificar movimientos pendientes y asignar facturas antes del martes a las 09:00 VE.
//   3. Conciliación bancaria exacta al céntimo separando:
//      · Cuenta Operativa BNC (...2653): Saldo Inicial + Entradas - Salidas = Saldo Final (en Bs,
//        y en US$ incluyendo el Diferencial Cambiario explícito para cuadrar con calculadora).
//      · Cuenta Fiscal Retenciones/SENIAT (...8290): mostrada aparte (no es caja repartible).
//      · Fondo de Divisas.
//   4. Posición al Cierre del Domingo (viajes producidos en la semana, Fiel 10% por cobrar,
//      CxP abiertas y obligaciones SENIAT) + Hechos Posteriores (cobros recibidos lunes/martes).
//   5. Redactado en primera persona y firmado por Máximo. Cero emojis en PDF (WinAnsi) y cero
//      lenguaje artificial.
// ════════════════════════════════════════════════════════════════════════════════════════════
import { PDFDocument, StandardFonts, rgb } from "https://esm.sh/pdf-lib@1.17.1";
import QRCode from "https://esm.sh/qrcode@1.5.4";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const HDR = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };

const HORA_DESDE = 8;
const HORA_HASTA = 20;
const ROLES = ["socios", "admin", "banco"];

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", ...CORS } });

const FN_SECRET = Deno.env.get("BTG_FN_SECRET") || "";
function autorizado(req: Request): boolean {
  if (!FN_SECRET) return false;
  const k = req.headers.get("x-api-key") || "";
  if (k.length !== FN_SECRET.length) return false;
  let d = 0;
  for (let i = 0; i < k.length; i++) d |= k.charCodeAt(i) ^ FN_SECRET.charCodeAt(i);
  return d === 0;
}

async function puedeVerDesdeLaApp(req: Request): Promise<boolean> {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.toLowerCase().startsWith("bearer ")) return false;
  const token = auth.slice(7).trim();
  if (!token || token === SERVICE_KEY) return false;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/btg_ve_financiero`, {
      method: "POST",
      headers: {
        apikey: Deno.env.get("SUPABASE_ANON_KEY") || "",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    if (!r.ok) return false;
    return (await r.json()) === true;
  } catch (e) {
    console.error("puedeVerDesdeLaApp", String(e));
    return false;
  }
}

async function sel(path: string): Promise<any[]> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: HDR });
  if (!r.ok) { console.error("sel", path, r.status, await r.text()); return []; }
  return await r.json();
}
async function rpc(fn: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { ...HDR, "Content-Type": "application/json" }, body: JSON.stringify(args),
  });
  if (!r.ok) { console.error("rpc", fn, r.status, await r.text()); return null; }
  return await r.json();
}
async function enqueue(filas: any[]): Promise<boolean> {
  if (!filas.length) return true;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/cola_mensajes`, {
    method: "POST", headers: { ...HDR, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(filas),
  });
  if (!r.ok) console.error("enqueue", r.status, await r.text());
  return r.ok;
}

const ahoraVE = () => new Date(Date.now() - 4 * 3600 * 1000);
const hoyIsoVE = () => ahoraVE().toISOString().slice(0, 10);
const horaVE = () => ahoraVE().getUTCHours();
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const ddmm = (s: string) => { const p = String(s).slice(0, 10).split("-"); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(s); };
function diaDe(s: string): string {
  const p = String(s).slice(0, 10).split("-");
  return p.length === 3 ? DIAS[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()] : "";
}
const n2 = (v: unknown, d = 2) =>
  Number(v || 0).toLocaleString("es-VE", { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = (v: unknown) => {
  const num = Number(v || 0);
  return (num < 0 ? "-US$ " : "US$ ") + n2(Math.abs(num));
};
const usdSign = (v: unknown) => {
  const num = Number(v || 0);
  return (num >= 0 ? "+US$ " : "-US$ ") + n2(Math.abs(num));
};
const bs = (v: unknown) => {
  const num = Number(v || 0);
  return (num < 0 ? "-Bs " : "Bs ") + n2(Math.abs(num));
};
const bsSign = (v: unknown) => {
  const num = Number(v || 0);
  return (num >= 0 ? "+Bs " : "-Bs ") + n2(Math.abs(num));
};
const limpio = (s: unknown) =>
  String(s ?? "").replace(/[^\x20-\x7E\xA0-\xFF]/g, "").trim();
const corto = (s: unknown, n: number) => { const t = limpio(s); return t.length <= n ? t : t.slice(0, n - 1) + "."; };

const NOMBRE_GASTO: Record<string, string> = {
  nomina: "Nómina del personal",
  combustible: "Combustible (gasoil)",
  mantenimiento: "Mantenimiento y repuestos",
  impuestos: "Impuestos y retenciones",
  seguro: "Seguros",
  servicios: "Servicios",
  alquiler: "Alquiler",
  resp_social: "Responsabilidad social (3%)",
  asignacion_1b: "Asignación 1B",
  pago_socio: "Pagos a socios",
  software: "Software y sistemas",
  comision_banco: "Comisiones bancarias",
  otro: "Otros gastos operativos",
  sin_clasificar: "Pendientes por clasificar en administración",
};

const VERIFY_BASE_URL = "https://betangar.com/verificar.html?c=";

async function obtenerOCrearCodigoVerif(r: any, firmante: string): Promise<string | null> {
  try {
    const p = r?.periodo || {};
    const tes = r?.tesoreria || {};
    const op = tes.operativa || {};
    const fi = tes.fiscal_seniat || {};
    const cu = tes.cuenta_divisas_bnc || {};
    const pos = r?.posicion_cierre || {};
    const canon = JSON.stringify({
      d: p.desde, h: p.hasta,
      c1: Number(op.saldo_final_bs || 0).toFixed(2),
      c2: Number(fi.saldo_final_bs || 0).toFixed(2),
      c3: Number(cu.saldo_final_usd || 0).toFixed(2),
      fd: Number(tes.fondo_divisas_usd || 0).toFixed(2),
      v: Number(pos.viajes_semana || 0),
    });
    const hashBuf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canon));
    const huella = Array.from(new Uint8Array(hashBuf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);

    const ex = await sel(`documentos_verificacion?tipo=eq.resumen_socios&huella=eq.${huella}&estado=eq.vigente&select=codigo&limit=1`);
    if (ex[0]?.codigo) return String(ex[0].codigo);

    const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const rnd = new Uint8Array(8);
    for (let i = 0; i < 5; i++) {
      crypto.getRandomValues(rnd);
      const cod = "DC-" + Array.from(rnd).map((b) => ABC[b % ABC.length]).join("");
      const ins = await fetch(`${SUPABASE_URL}/rest/v1/documentos_verificacion`, {
        method: "POST",
        headers: { ...HDR, "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify([{
          codigo: cod,
          tipo: "resumen_socios",
          huella,
          titulo: "Informe Semanal de Tesorería y Posición",
          referencia: `Del ${ddmm(String(p.desde))} al ${ddmm(String(p.hasta))}`,
          resumen: {
            desde: p.desde,
            hasta: p.hasta,
            cuenta1_fin_bs: Number(op.saldo_final_bs || 0),
            cuenta1_fin_usd: Number(op.saldo_final_usd || 0),
            cuenta2_fin_bs: Number(fi.saldo_final_bs || 0),
            cuenta3_fin_usd: Number(cu.saldo_final_usd || 0),
            fondo_divisas_usd: Number(tes.fondo_divisas_usd || 0),
            viajes_semana: Number(pos.viajes_semana || 0),
          },
          estado: "vigente",
          emitido_por: firmante || "Máximo Alberto Betancourt García",
        }]),
      });
      if (ins.ok) return cod;
    }
    return null;
  } catch (e) {
    console.error("obtenerOCrearCodigoVerif", String(e));
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// EL PDF ESTÁNDAR CFO / AUDITORÍA (A4, WinAnsi limpio, 4 Hojas + Firma/Sello + QR Verificación)
// ─────────────────────────────────────────────────────────────────────────────────────────────
async function armarPdf(r: any, empresa: string, membrete: any, selloDataUrl: string | null, codVerif: string | null): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const TINTA = rgb(0.10, 0.12, 0.16);
  const AZUL = rgb(0.06, 0.17, 0.30);
  const SUAVE = rgb(0.40, 0.42, 0.47);
  const RAYA = rgb(0.82, 0.84, 0.87);
  const ROJO = rgb(0.68, 0.12, 0.12);
  const VERDE = rgb(0.06, 0.42, 0.24);
  const FONDO_CAJA = rgb(0.96, 0.97, 0.99);

  const ANCHO = 595.28, ALTO = 841.89, M = 46;
  let pag = doc.addPage([ANCHO, ALTO]);
  let y = ALTO - M;

  const sitio = (h: number) => { if (y - h < M + 28) { pag = doc.addPage([ANCHO, ALTO]); y = ALTO - M; } };
  const txt = (s: string, x: number, size = 9.3, f = normal, color = TINTA) =>
    pag.drawText(limpio(s), { x, y, size, font: f, color });

  const RESPIRO = 12;
  const fila = (etq: string, der: string, opts: { size?: number; bold?: boolean; color?: any; sangria?: number; margenDer?: number } = {}) => {
    const size = opts.size ?? 9.2;
    const f = opts.bold ? negrita : normal;
    sitio(size + 6);
    const d = limpio(der);
    const anchoD = f.widthOfTextAtSize(d, size);
    const x = M + (opts.sangria ?? 0);
    const xDer = ANCHO - M - (opts.margenDer ?? 0);
    const disponible = (xDer - anchoD - RESPIRO) - x;
    let e = limpio(etq);
    if (f.widthOfTextAtSize(e, size) > disponible) {
      while (e.length > 1 && f.widthOfTextAtSize(e + "...", size) > disponible) e = e.slice(0, -1);
      e = e.replace(/[\s,(-]+$/, "") + "...";
    }
    pag.drawText(e, { x, y, size, font: f, color: opts.color ?? TINTA });
    pag.drawText(d, { x: xDer - anchoD, y, size, font: f, color: opts.color ?? TINTA });
    y -= size + 4.8;
  };

  const titulo = (s: string) => {
    sitio(34);
    y -= 9;
    txt(s.toUpperCase(), M, 9.8, negrita, AZUL);
    y -= 4.5;
    pag.drawLine({ start: { x: M, y }, end: { x: ANCHO - M, y }, thickness: 0.8, color: RAYA });
    y -= 12.5;
  };

  function partir(s: string, n: number): string[] {
    const out: string[] = []; let l = "";
    for (const p of s.split(" ")) {
      if ((l + " " + p).trim().length > n) { out.push(l.trim()); l = p; }
      else l += " " + p;
    }
    if (l.trim()) out.push(l.trim());
    return out;
  }

  const nota = (s: string, color = SUAVE) => {
    for (const linea of partir(limpio(s), 104)) {
      sitio(12.5);
      txt(linea, M, 7.9, normal, color);
      y -= 10.2;
    }
  };

  // ── MEMBRETE ──
  let logoImg: any = null;
  if (membrete?.logo_png_b64) {
    try {
      logoImg = await doc.embedPng(Uint8Array.from(atob(membrete.logo_png_b64), (c) => c.charCodeAt(0)));
    } catch (e) { console.error("logo", String(e)); logoImg = null; }
  }
  const der = (s: string, yy: number, size: number, f: any, color: any) =>
    pag.drawText(limpio(s), { x: ANCHO - M - f.widthOfTextAtSize(limpio(s), size), y: yy, size, font: f, color });
  const p = r.periodo;
  const dibujarMembrete = (tituloHoja: string) => {
    let altoLogo = 0;
    if (logoImg) {
      const anchoLogo = 132;
      altoLogo = (logoImg.height / logoImg.width) * anchoLogo;
      pag.drawImage(logoImg, { x: M, y: y - altoLogo, width: anchoLogo, height: altoLogo });
    }
    if (!altoLogo) { txt(empresa.toUpperCase(), M, 14.5, negrita, AZUL); altoLogo = 19; }
    der(tituloHoja, y - 10, 10.5, negrita, AZUL);
    der(`Semana fija: ${diaDe(p.desde)} ${ddmm(p.desde)} al ${diaDe(p.hasta)} ${ddmm(p.hasta)} (${p.dias} días)`, y - 24, 8.8, negrita, TINTA);
    der(`Emitido el ${ddmm(ahoraVE().toISOString())}`, y - 36, 8, normal, SUAVE);
    y -= Math.max(altoLogo, 40) + 12;
    pag.drawLine({ start: { x: M, y }, end: { x: ANCHO - M, y }, thickness: 1.3, color: AZUL });
    y -= 16;
  };
  dibujarMembrete("INFORME SEMANAL DE TESORERÍA Y POSICIÓN");

  // ── SALUDO EN PRIMERA PERSONA ──
  txt("Para mis socios:", M, 9.8, negrita); y -= 13.5;
  const intro = `Les presento el cierre financiero de la semana del ${ddmm(p.desde)} al ${ddmm(p.hasta)} `
    + `(corte fijo de lunes a domingo, alineado con nuestra operación y nómina). Para que las cuentas `
    + `cuadren al céntimo sin distorsiones, arriba está la conciliación exacta de la cuenta operativa `
    + `(separada de la cuenta de impuestos retenidos) y abajo la foto de lo producido y pendiente.`;
  for (const l of partir(intro, 103)) { sitio(13); txt(l, M, 9.1, normal, TINTA); y -= 11.8; }
  y -= 5;

  // ── HECHOS POSTERIORES DESTACADOS ARRIBA SI YA ENTRÓ UN PAGO LUNES/MARTES ──
  const postCobros: any[] = r.hechos_posteriores?.cobros_alcaldia || [];
  if (postCobros.length > 0) {
    const boxH = 26 + postCobros.length * 14;
    sitio(boxH + 10);
    const boxTop = y + 8;
    pag.drawRectangle({ x: M, y: boxTop - boxH, width: ANCHO - M * 2, height: boxH, color: FONDO_CAJA, borderColor: VERDE, borderWidth: 0.9 });
    y -= 4;
    txt("COBRO YA RECIBIDO DESPUÉS DEL CIERRE DEL DOMINGO (ENTRA EN LA SEMANA EN CURSO):", M + 9, 8.2, negrita, VERDE);
    y -= 13;
    for (const pc of postCobros) {
      const etqFac = pc.factura && !String(pc.factura).includes("pendiente")
        ? `Factura ${pc.factura} (${pc.pata === "fiel" ? "fiel 10%" : "neto"})`
        : "Depósito Alcaldía en BNC (por asignar N° factura)";
      fila(`${diaDe(pc.fecha)} ${ddmm(pc.fecha)} - ${etqFac}`, `${bs(pc.bs)}   (${usd(pc.usd)})`, { size: 8.6, bold: true, sangria: 9, margenDer: 9, color: TINTA });
    }
    y = boxTop - boxH - 8;
  }

  // ── BLOQUE 1: CONCILIACIÓN BANCARIA EXACTA (CUENTA OPERATIVA ...2653) ──
  const tes = r.tesoreria || {};
  const op = tes.operativa || {};
  const fi = tes.fiscal_seniat || {};
  let paso = 1;

  titulo("1. Conciliación Bancaria - Cuenta Operativa BNC (0191...2653)");
  fila(`${paso++}. Saldo inicial el lunes ${ddmm(p.desde)} (tasa BCV ${n2(tes.tasa_inicio, 2)})`,
       `${bs(op.saldo_inicial_bs)}   |   ${usd(op.saldo_inicial_usd)}`, { bold: true });

  const alc: any[] = r.entro?.alcaldia || [];
  if (Number(op.entradas_alcaldia_bs) > 0 || alc.length > 0) {
    fila(`${paso++}. + Cobros de la Alcaldía en la semana`,
         `${bsSign(op.entradas_alcaldia_bs)}   |   ${usdSign(op.entradas_alcaldia_usd)}`, { color: VERDE, bold: true });
    for (const c of alc) {
      const d = c.detalle;
      let detLbl = "";
      if (d && Number(d.n) > 0) {
        const que = d.pata === "fiel" ? "fiel cumplimiento 10%" : String(d.pata ?? "cobro");
        const cuales = Number(d.n) === 1 ? `factura ${d.desde}` : `${d.n} facturas (${d.desde} a ${d.hasta})`;
        detLbl = `${ddmm(c.fecha)}: ${que} de ${cuales}`;
      } else {
        const pata = c.pata === "fiel" ? "fiel cumplimiento 10%" : c.pata === "neto" ? "neto factura" : "cobro";
        const qf = c.factura && c.factura !== "(sin número)" ? `${pata} ${c.factura}` : "depósito por asignar factura";
        detLbl = `${diaDe(c.fecha)} ${ddmm(c.fecha)}: ${qf}`;
      }
      fila(`- ${detLbl}`, `${bs(c.bs)}   (${usd(c.usd)})`, { size: 8.5, sangria: 14, color: SUAVE });
    }
  } else {
    fila(`${paso++}. + Cobros de la Alcaldía en la semana (Lun-Dom)`, "Bs 0,00   |   US$ 0,00", { color: SUAVE });
  }

  if (Number(op.entradas_otros_bs) > 0) {
    fila(`${paso++}. + Otras entradas / intereses bancarios`,
         `${bsSign(op.entradas_otros_bs)}   |   ${usdSign(op.entradas_otros_usd)}`);
  }

  fila(`${paso++}. - Pagos de gasto operativo de la semana`,
       `${bsSign(-Number(op.salidas_gasto_bs || 0))}   |   ${usdSign(-Number(op.salidas_gasto_usd || 0))}`, { color: ROJO });

  for (const cat of (r.salio_gasto?.por_categoria || [])) {
    const nomCat = NOMBRE_GASTO[cat.categoria] || cat.categoria;
    fila(`- ${nomCat} (${cat.n} ${cat.n === 1 ? "mov." : "movs."})`,
         `${bs(cat.bs)}   (${usd(cat.usd)})`,
         { size: 8.4, sangria: 14, color: cat.categoria === "sin_clasificar" ? ROJO : SUAVE });
  }

  if (Number(op.salidas_no_gasto_bs) > 0) {
    fila(`${paso++}. - Compra de divisas / amortización deuda camiones (no es gasto)`,
         `${bsSign(-Number(op.salidas_no_gasto_bs))}   |   ${usdSign(-Number(op.salidas_no_gasto_usd))}`);
  }
  if (Math.abs(Number(op.traspaso_a_fiscal_bs || 0)) > 0.01) {
    fila(`${paso++}. - Paso a Cuenta Fiscal de Retenciones IVA/SENIAT (0191...8290)`,
         `${bsSign(-Number(op.traspaso_a_fiscal_bs))}   |   ${usdSign(-Number(op.traspaso_a_fiscal_usd))}`);
  }
  if (Math.abs(Number(op.efecto_cambiario_usd || 0)) >= 0.01) {
    fila(`${paso++}. Efecto cambiario en US$ (brecha compra divisas y variación tasa BCV)`,
         `Bs 0,00   |   ${usdSign(op.efecto_cambiario_usd)}`, { size: 8.7, color: SUAVE });
  }
  const descuadreBs = Number(op.descuadre_bs || 0);
  const cuadraExacto = op.cuadra_exacto !== false && Math.abs(descuadreBs) < 0.01;
  if (!cuadraExacto) {
    fila(`${paso++}. Ajuste por partida duplicada o no sincronizada en extracto BNC (en revisión)`,
         `${bsSign(-descuadreBs)}   |   Bs solo`, { size: 8.5, bold: true, color: ROJO });
  }

  y -= 2;
  pag.drawLine({ start: { x: M, y: y + 7 }, end: { x: ANCHO - M, y: y + 7 }, thickness: 0.7, color: RAYA });
  fila(`= SALDO FINAL DOMINGO ${ddmm(p.hasta).slice(0, 5)} EN CTA. OPERATIVA (BCV ${n2(tes.tasa_fin, 2)})`,
       `${bs(op.saldo_final_bs)}   |   ${usd(op.saldo_final_usd)}`, { bold: true, size: 9.6, color: AZUL });

  if (cuadraExacto) {
    nota("Nota de auditoría: Verificado matemáticamente con diferencia 0,00 tanto en Bolívares como en Dólares "
       + "(Saldo Inicial + Entradas - Salidas + Efecto Cambiario = Saldo Final).");
  } else {
    nota(`Alerta de auditoría: Se detectó una diferencia de ${bs(Math.abs(descuadreBs))} entre el extracto BNC y el libro `
       + "de movimientos (posible partida duplicada o pendiente de sincronizar). Requiere revisión en Banco BNC.", ROJO);
  }

  // ── BLOQUE 2: RESUMEN DE OTRAS CUENTAS EN CUSTODIA (DETALLE COMPLETO EN HOJAS 3 Y 4) ──
  const cu = tes.cuenta_divisas_bnc || {};
  titulo("2. Resumen de Otras Cuentas en Custodia (ver detalle en Hojas 3 y 4)");
  fila("A. Cuenta 2 - Retenciones IVA / SENIAT (0191...8290) (ver Hoja 3)",
       `${bs(fi.saldo_final_bs)}   |   ${usd(fi.saldo_final_usd)}`, { color: TINTA });
  fila("B. Cuenta 3 - Divisas BNC Intervención (0191...1897) (ver Hoja 4)",
       usd(cu.saldo_final_usd), { bold: true, color: VERDE });
  fila(`C. Libro Fondo de Divisas al ${ddmm(p.hasta)} (custodia externa, ver Hoja 4)`,
       usd(tes.fondo_divisas_usd), { bold: true, color: TINTA });
  nota("Estas cuentas se reportan por separado en las hojas anexas porque no forman parte de la caja operativa "
     + "diaria en Bolívares (la Cuenta 2 resguarda retenciones del SENIAT y la Cuenta 3/Fondo resguardan divisas).");

  // ── BLOQUE 3: POSICIÓN PATRIMONIAL Y PRODUCCIÓN AL DOMINGO ──
  const pos = r.posicion_cierre || {};
  const dc = pos.deuda_camiones || {};
  titulo(`3. Producción de la Semana y Posición Patrimonial al Domingo ${ddmm(p.hasta)}`);
  fila(`Trabajo ejecutado Lun-Dom (para facturación/cobro): ${pos.viajes_semana || 0} viajes en ${pos.dias_operados || 0} días`,
       `${usd(pos.facturacion_generada_semana_usd)} generados`, { bold: true, color: VERDE });
  const facNetoN = Number(pos.facturas_neto_pendiente_n || 0);
  fila(facNetoN > 0
         ? `Facturas Alcaldía emitidas pendientes de cobro 90% neto (${facNetoN} ${facNetoN === 1 ? "factura" : "facturas"})`
         : "Facturas Alcaldía emitidas pendientes de cobro 90% neto al domingo",
       facNetoN > 0 ? usd(pos.facturas_neto_pendiente_usd) : "US$ 0,00 (al día)",
       { color: facNetoN > 0 ? TINTA : SUAVE });
  if (Number(pos.fiel_pendiente_bs) > 0) {
    fila(`Fiel cumplimiento 10% retenido por cobrar a la Alcaldía (${pos.fiel_pendiente_n} ${pos.fiel_pendiente_n === 1 ? "factura" : "facturas"})`,
         `${bs(pos.fiel_pendiente_bs)}   (${usd(pos.fiel_pendiente_usd)})`);
  }
  if (Number(dc.total_contrato_usd) > 0) {
    const semCam = Number(dc.abonado_semana_usd || 0);
    fila(`Deuda 12 camiones JAC Auto Unión (${semCam > 0 ? "sem. " + usd(semCam) + " / " : ""}acum. ${usd(dc.abonado_total_usd)})`,
         `Resta ${usd(dc.saldo_restante_usd)}`, { bold: true, color: AZUL });
  }
  fila(`Cuentas por pagar abiertas a proveedores al ${ddmm(p.hasta)} (${pos.cxp_abiertas_n || 0} registradas)`,
       usd(pos.cxp_abiertas_usd));
  if (Number(pos.seniat_pendiente_bs) > 0) {
    fila(`Retenciones SENIAT pendientes por enterar (${pos.seniat_pendiente_n || 0} períodos)`,
         `${bs(pos.seniat_pendiente_bs)}   (${usd(pos.seniat_pendiente_usd)})`, { color: SUAVE });
  }

  // ── BLOQUE 4: PROVEEDOR POR PROVEEDOR (CON AMARRE AL PUNTO 3 DE CONCILIACIÓN) ──
  titulo("4. Detalle de Pagos a Proveedores en la Semana (amarre con Gasto Operativo)");
  const prov: any[] = r.proveedores || [];
  const ident = prov.filter((x) => x.identificado);
  const anon = prov.filter((x) => !x.identificado);
  if (!prov.length) fila("No hubo pagos a proveedores en esta semana", "-");
  for (const x of ident) {
    fila(`${corto(x.nombre, 54)} (${x.n} ${x.n === 1 ? "pago" : "pagos"})`, `${bs(x.bs)}   (${usd(x.usd)})`);
  }
  for (const x of anon) {
    fila(`Beneficiarios por registrar en catálogo (${x.n} ${x.n === 1 ? "pago" : "pagos"})`,
         `${bs(x.bs)}   (${usd(x.usd)})`, { color: SUAVE });
    if (x.muestra) {
      fila(`ejemplo en banco: ${corto(limpio(x.muestra), 56)}`, "", { size: 8.2, sangria: 14, color: SUAVE });
    }
  }
  // Amarre cruzado con el total del Punto 3 (Página 1)
  const subProvBs = prov.reduce((a, x) => a + Number(x.bs || 0), 0);
  const subProvUsd = prov.reduce((a, x) => a + Number(x.usd || 0), 0);
  const totGastoBs = Number(op.salidas_gasto_bs || r.salio_gasto?.total_bs || 0);
  const totGastoUsd = Number(op.salidas_gasto_usd || r.salio_gasto?.total_usd || 0);
  const nomYComBs = Math.max(0, Math.round((totGastoBs - subProvBs) * 100) / 100);
  const nomYComUsd = Math.max(0, Math.round((totGastoUsd - subProvUsd) * 100) / 100);
  y -= 2;
  pag.drawLine({ start: { x: M, y: y + 7 }, end: { x: ANCHO - M, y: y + 7 }, thickness: 0.6, color: RAYA });
  fila("Subtotal pagos a proveedores y terceros", `${bs(subProvBs)}   (${usd(subProvUsd)})`, { size: 8.8, color: SUAVE });
  fila("+ Nómina, pagos a socios, comisiones bancarias e impuestos directos", `${bs(nomYComBs)}   (${usd(nomYComUsd)})`, { size: 8.8, color: SUAVE });
  fila("= TOTAL GASTO OPERATIVO (igual al punto 3 de Conciliación)", `${bs(totGastoBs)}   (${usd(totGastoUsd)})`, { bold: true, size: 9.2, color: AZUL });

  // ── HOJA SEPARADA: CUENTA 2 — CUENTA FISCAL RETENCIONES IVA / SENIAT (0191...8290) ──
  pag = doc.addPage([ANCHO, ALTO]);
  y = ALTO - M;
  dibujarMembrete("ANEXO CUENTA 2 - RETENCIONES IVA / SENIAT");

  let p2 = 1;
  titulo("Conciliación Bancaria - Cuenta 2 BNC (0191-0040-50-2140088290)");
  fila(`${p2++}. Saldo inicial el lunes ${ddmm(p.desde)} (tasa BCV ${n2(tes.tasa_inicio, 2)})`,
       `${bs(fi.saldo_inicial_bs)}   |   ${usd(fi.saldo_inicial_usd)}`, { bold: true });
  if (Number(fi.entradas_traspasos_bs || 0) > 0) {
    fila(`${p2++}. + Traspasos recibidos desde Cuenta 1 (apartado de retenciones)`,
         `${bsSign(fi.entradas_traspasos_bs)}   |   ${usdSign(fi.entradas_traspasos_usd)}`, { color: VERDE, bold: true });
  } else {
    fila(`${p2++}. + Traspasos recibidos desde Cuenta 1`, "Bs 0,00   |   US$ 0,00", { color: SUAVE });
  }
  if (Number(fi.entradas_otros_bs || 0) > 0) {
    fila(`${p2++}. + Otras entradas / intereses bancarios`,
         `${bsSign(fi.entradas_otros_bs)}   |   ${usdSign(fi.entradas_otros_usd)}`, { color: VERDE });
  }
  if (Number(fi.salidas_impuestos_bs || 0) > 0) {
    fila(`${p2++}. - Pagos de impuestos / SENIAT`,
         `${bsSign(-Number(fi.salidas_impuestos_bs))}   |   ${usdSign(-Number(fi.salidas_impuestos_usd))}`, { color: ROJO });
  } else {
    fila(`${p2++}. - Pagos de impuestos / SENIAT en la semana`, "Bs 0,00   |   US$ 0,00", { color: SUAVE });
  }
  if (Number(fi.salidas_divisas_bs || 0) > 0) {
    fila(`${p2++}. - Compra de divisas desde Cuenta 2`,
         `${bsSign(-Number(fi.salidas_divisas_bs))}   |   ${usdSign(-Number(fi.salidas_divisas_usd))}`);
  }
  if (Number(fi.salidas_traspasos_bs || 0) > 0) {
    fila(`${p2++}. - Traspasos enviados hacia Cuenta 1`,
         `${bsSign(-Number(fi.salidas_traspasos_bs))}   |   ${usdSign(-Number(fi.salidas_traspasos_usd))}`);
  }
  if (Number(fi.salidas_otros_bs || 0) > 0) {
    fila(`${p2++}. - Comisiones bancarias y otros débitos`,
         `${bsSign(-Number(fi.salidas_otros_bs))}   |   ${usdSign(-Number(fi.salidas_otros_usd))}`, { color: ROJO });
  }
  if (Math.abs(Number(fi.efecto_cambiario_usd || 0)) >= 0.01) {
    fila(`${p2++}. Efecto cambiario en US$ (variación tasa BCV)`,
         `Bs 0,00   |   ${usdSign(fi.efecto_cambiario_usd)}`, { size: 8.7, color: SUAVE });
  }
  const descC2 = Number(fi.descuadre_bs || 0);
  const cuadraC2 = fi.cuadra_exacto !== false && Math.abs(descC2) < 0.01;
  if (!cuadraC2) {
    fila(`${p2++}. Ajuste por partida en revisión en extracto BNC`,
         `${bsSign(-descC2)}   |   Bs solo`, { size: 8.5, bold: true, color: ROJO });
  }

  y -= 2;
  pag.drawLine({ start: { x: M, y: y + 7 }, end: { x: ANCHO - M, y: y + 7 }, thickness: 0.7, color: RAYA });
  fila(`= SALDO FINAL DOMINGO ${ddmm(p.hasta).slice(0, 5)} EN CUENTA 2 (BCV ${n2(tes.tasa_fin, 2)})`,
       `${bs(fi.saldo_final_bs)}   |   ${usd(fi.saldo_final_usd)}`, { bold: true, size: 9.6, color: AZUL });

  if (cuadraC2) {
    nota("Nota de auditoría Cuenta 2: Verificado matemáticamente con diferencia 0,00 en Bolívares y Dólares. "
       + "Esta cuenta resguarda retenciones apartadas para enterar al SENIAT.");
  } else {
    nota(`Alerta de auditoría Cuenta 2: Diferencia de ${bs(Math.abs(descC2))} detectada en extracto BNC (en revisión).`, ROJO);
  }

  // Detalle de movimientos de la Cuenta 2 en la semana
  titulo("Detalle de Movimientos de la Cuenta 2 en la Semana");
  const movsC2: any[] = fi.movimientos || [];
  if (!movsC2.length) {
    fila("Sin movimientos registrados en la Cuenta 2 durante esta semana", "-");
  } else {
    for (const m2 of movsC2) {
      const esCred = m2.tipo === "credito";
      const valStr = `${esCred ? bsSign(m2.bs) : bsSign(-Number(m2.bs || 0))}   (${esCred ? usdSign(m2.usd) : usdSign(-Number(m2.usd || 0))})`;
      fila(`${ddmm(m2.fecha)} - ${corto(m2.concepto, 56)}`, valStr,
           { size: 8.5, color: esCred ? VERDE : ROJO });
    }
  }

  // ── HOJA SEPARADA: CUENTA 3 — CUENTA EN DÓLARES BNC (0191...1897) Y LIBRO FONDO DE DIVISAS ──
  pag = doc.addPage([ANCHO, ALTO]);
  y = ALTO - M;
  dibujarMembrete("ANEXO CUENTA 3 - DÓLARES BNC Y FONDO DE DIVISAS");

  let p3 = 1;
  titulo("A. Conciliación Bancaria - Cuenta 3 BNC Divisas (0191-0040-52-2340021897)");
  fila(`${p3++}. Saldo inicial el lunes ${ddmm(p.desde)} en banco BNC`,
       usd(cu.saldo_inicial_usd), { bold: true });
  fila(`${p3++}. + Abonos / Intervenciones Cambiarias BCV recibidas en la semana`,
       Number(cu.entradas_usd || 0) > 0 ? usdSign(cu.entradas_usd) : "US$ 0,00",
       { color: Number(cu.entradas_usd || 0) > 0 ? VERDE : SUAVE });
  fila(`${p3++}. - Retiros en efectivo / salidas de la cuenta`,
       Number(cu.salidas_usd || 0) > 0 ? usdSign(-Number(cu.salidas_usd)) : "US$ 0,00",
       { color: Number(cu.salidas_usd || 0) > 0 ? ROJO : SUAVE });
  const descC3 = Number(cu.descuadre_usd || 0);
  if (Math.abs(descC3) >= 0.01) {
    fila(`${p3++}. Ajuste por partida en revisión en extracto BNC`, usdSign(-descC3), { size: 8.5, bold: true, color: ROJO });
  }
  y -= 2;
  pag.drawLine({ start: { x: M, y: y + 7 }, end: { x: ANCHO - M, y: y + 7 }, thickness: 0.7, color: RAYA });
  fila(`= SALDO FINAL DOMINGO ${ddmm(p.hasta).slice(0, 5)} EN CUENTA 3 DIVISAS BNC (...1897)`,
       usd(cu.saldo_final_usd), { bold: true, size: 9.6, color: AZUL });
  nota(Math.abs(descC3) < 0.01
    ? "Nota de auditoría Cuenta 3: Verificado matemáticamente con diferencia US$ 0,00 contra el libro bancario BNC."
    : `Alerta de auditoría Cuenta 3: Diferencia de ${usd(Math.abs(descC3))} detectada en extracto BNC.`);

  const movsC3: any[] = tes.movimientos_cuenta_usd || [];
  if (!movsC3.length) {
    fila("- Sin movimientos en la Cuenta 3 durante esta semana (saldo intacto en banco)", "US$ 0,00", { size: 8.5, sangria: 10, color: SUAVE });
  } else {
    for (const mu of movsC3) {
      const esCred = mu.tipo === "credito";
      fila(`- ${ddmm(mu.fecha)} - ${corto(mu.destino, 58)}`,
           esCred ? usdSign(mu.usd) : usdSign(-Number(mu.usd || 0)),
           { size: 8.5, sangria: 10, color: esCred ? VERDE : ROJO });
    }
  }

  // B. Conciliación semanal del Libro Fondo de Divisas (custodia externa + aplicaciones a deuda)
  const lfd = tes.libro_fondo_divisas || {};
  let p4 = 1;
  titulo("B. Conciliación Semanal - Libro Fondo de Divisas (Custodia y Deuda Camiones)");
  fila(`${p4++}. Saldo inicial el lunes ${ddmm(p.desde)}`, usd(lfd.saldo_inicial_usd ?? tes.fondo_divisas_usd), { bold: true });
  fila(`${p4++}. + Compras de divisas registradas en la semana`,
       Number(lfd.compras_semana_usd || 0) > 0 ? usdSign(lfd.compras_semana_usd) : "US$ 0,00",
       { color: Number(lfd.compras_semana_usd || 0) > 0 ? VERDE : SUAVE });
  fila(`${p4++}. - Aplicado a deuda de camiones Auto Unión en la semana`,
       Number(lfd.aplicado_deuda_semana_usd || 0) > 0 ? usdSign(-Number(lfd.aplicado_deuda_semana_usd)) : "US$ 0,00",
       { color: Number(lfd.aplicado_deuda_semana_usd || 0) > 0 ? AZUL : SUAVE });
  if (Math.abs(Number(lfd.otros_semana_usd || 0)) >= 0.01) {
    fila(`${p4++}. Ventas / ajustes del fondo en la semana`, usdSign(lfd.otros_semana_usd), { color: SUAVE });
  }
  y -= 2;
  pag.drawLine({ start: { x: M, y: y + 7 }, end: { x: ANCHO - M, y: y + 7 }, thickness: 0.7, color: RAYA });
  fila(`= SALDO FINAL DOMINGO ${ddmm(p.hasta).slice(0, 5)} EN LIBRO FONDO DE DIVISAS`,
       usd(lfd.saldo_final_usd ?? tes.fondo_divisas_usd), { bold: true, size: 9.6, color: VERDE });

  const movsFd: any[] = lfd.movimientos || [];
  if (!movsFd.length) {
    fila("- Sin movimientos en el Libro Fondo de Divisas durante esta semana", "US$ 0,00", { size: 8.5, sangria: 10, color: SUAVE });
  } else {
    for (const mf of movsFd) {
      const val = Number(mf.usd || 0);
      fila(`- ${ddmm(mf.fecha)} - ${corto(mf.concepto, 58)}${mf.tasa ? ` (tasa ${n2(mf.tasa, 2)})` : ""}`,
           usdSign(val), { size: 8.5, sangria: 10, color: val >= 0 ? VERDE : AZUL });
    }
  }

  // ── FIRMA + SELLO HÚMEDO OFICIAL + CÓDIGO QR DE VERIFICACIÓN ──
  sitio(128);
  y -= 18;
  const bloqueTopY = y;

  // Izquierda: Sello húmedo + firma azul de Máximo Betancourt (desde empresa_sello)
  if (selloDataUrl) {
    try {
      const b64 = selloDataUrl.replace(/^data:image\/\w+;base64,/, "");
      const imgSello = await doc.embedPng(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      const wSello = 178;
      const hSello = (imgSello.height / imgSello.width) * wSello;
      pag.drawImage(imgSello, { x: M + 4, y: bloqueTopY - hSello + 8, width: wSello, height: hSello });
      y = bloqueTopY - hSello + 6;
    } catch (e) {
      console.error("sello", String(e));
      y = bloqueTopY - 46;
    }
  } else {
    y = bloqueTopY - 46;
  }
  pag.drawLine({ start: { x: M, y }, end: { x: M + 195, y }, thickness: 0.9, color: TINTA });
  y -= 13;
  txt(membrete?.firmante || "Máximo Alberto Betancourt García", M, 10, negrita, TINTA);
  y -= 12;
  if (membrete?.cargo) { txt(membrete.cargo, M, 8.5, normal, SUAVE); y -= 11; }
  txt(empresa, M, 8.5, normal, SUAVE);

  // Derecha: QR vectorial nítido + código verificable en betangar.com/verificar.html
  if (codVerif) {
    try {
      const verifyUrl = VERIFY_BASE_URL + codVerif;
      const qr = QRCode.create(verifyUrl, { errorCorrectionLevel: "M" });
      const count = qr.modules.size;
      const qrBox = 76;
      const quiet = 4;
      const modSize = (qrBox - quiet * 2) / count;
      const qrX = ANCHO - M - qrBox;
      const qrY = bloqueTopY - qrBox + 6;

      pag.drawRectangle({ x: qrX, y: qrY, width: qrBox, height: qrBox, color: rgb(1, 1, 1), borderColor: RAYA, borderWidth: 0.7 });
      for (let row = 0; row < count; row++) {
        for (let col = 0; col < count; col++) {
          if (qr.modules.get(row, col)) {
            pag.drawRectangle({
              x: qrX + quiet + col * modSize,
              y: qrY + qrBox - quiet - (row + 1) * modSize,
              width: modSize + 0.12,
              height: modSize + 0.12,
              color: AZUL,
            });
          }
        }
      }
      const lblX = qrX - 134;
      pag.drawText(limpio("VERIFICACIÓN OFICIAL"), { x: lblX, y: bloqueTopY - 8, size: 7.8, font: negrita, color: AZUL });
      pag.drawText(limpio(`Código: ${codVerif}`), { x: lblX, y: bloqueTopY - 21, size: 8.6, font: negrita, color: TINTA });
      pag.drawText(limpio("Escanee el QR o ingrese en"), { x: lblX, y: bloqueTopY - 34, size: 7.4, font: normal, color: SUAVE });
      pag.drawText(limpio("betangar.com/verificar.html"), { x: lblX, y: bloqueTopY - 45, size: 7.6, font: negrita, color: AZUL });
      pag.drawText(limpio("para validar autenticidad."), { x: lblX, y: bloqueTopY - 56, size: 7.4, font: normal, color: SUAVE });
    } catch (e) {
      console.error("qr", String(e));
    }
  }

  return await doc.save();
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// TEXTO WHATSAPP EJECUTIVO A LOS SOCIOS (conciso, sin redundar las cifras que van en el PDF)
// ─────────────────────────────────────────────────────────────────────────────────────────────
function armarPieWhatsApp(r: any, desde: string, hasta: string, codVerif: string | null): string {
  const postCobros: any[] = r.hechos_posteriores?.cobros_alcaldia || [];

  let s = `Les paso el informe financiero semanal del *${ddmm(desde)} al ${ddmm(hasta)}* (lunes a domingo), firmado, sellado y con código QR de verificación`
    + (codVerif ? ` (*${codVerif}*)` : "") + `.\n\n`;
  s += `En el PDF adjunto está todo el detalle separado en hojas limpias:\n`;
  s += `• *Cuenta 1:* Operativa en Bolívares, producción de la flota, deuda de camiones y proveedores.\n`;
  s += `• *Cuenta 2:* Retenciones IVA / SENIAT.\n`;
  s += `• *Cuenta 3:* Dólares BNC y Libro Fondo de Divisas.`;

  if (postCobros.length > 0) {
    const fechas = postCobros.map((pc: any) => ddmm(pc.fecha)).join(" y ");
    s += `\n\nNota: los cobros de la Alcaldía recibidos el *${fechas}* (después del cierre del domingo) aparecen destacados al inicio de la primera hoja y entran en la semana en curso.`;
  }
  return s;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// ADUANA DE PRE-CIERRE DEL LUNES (solo a Máximo y Administración, nunca a socios en crudo)
// ─────────────────────────────────────────────────────────────────────────────────────────────
async function ejecutarPrecierreLunes(desde: string, hasta: string): Promise<Response> {
  const hoy = hoyIsoVE();
  const ya = await sel(`cola_mensajes?tipo=eq.resumen_precierre&created_at=gte.${hoy}T00:00:00Z&select=id&limit=1`);
  if (ya.length > 0) {
    return json({ ok: true, enviado: false, motivo: "precierre_ya_enviado_hoy", periodo: { desde, hasta } });
  }
  const r = await rpc("btg_resumen_socios", { p_desde: desde, p_hasta: hasta });
  if (!r) return json({ ok: false, error: "btg_resumen_socios fallo en precierre" }, 500);

  const sc = r.avisos?.sin_clasificar || { n: 0, bs: 0, usd: 0 };
  const scUsd = r.avisos?.usd_sin_clasificar || { n: 0, usd: 0 };
  const descBnc = Number(r.avisos?.descuadre_bnc_bs || 0);
  const auPend = Number(r.avisos?.autounion_por_aplicar_usd || 0);
  const anon = (r.proveedores || []).filter((p: any) => !p.identificado);
  const anonN = anon.reduce((a: number, x: any) => a + Number(x.n || 0), 0);
  const anonUsd = anon.reduce((a: number, x: any) => a + Number(x.usd || 0), 0);
  const alcSinFact = [
    ...(r.entro?.alcaldia || []).filter((c: any) => !c.factura || c.factura === "(sin número)"),
    ...(r.hechos_posteriores?.cobros_alcaldia || []).filter((c: any) => !c.factura || String(c.factura).includes("pendiente")),
  ];

  // Destinatarios del pre-cierre: SOLO Máximo + usuarios con rol administrativo (`admin`, ej. Keily).
  // No usar `superadmin` porque socios como Francisco tienen ese rol y no deben recibir alertas internas.
  const admins = await sel("btg_usuarios?rol=eq.admin&select=wa");
  const destSet = new Set<string>(["584147379886"]);
  for (const a of admins) {
    const num = String(a?.wa || "").replace(/\D/g, "");
    if (num.length >= 11) destSet.add(num);
  }
  const destinos = Array.from(destSet);

  const hayPend = Number(sc.n) > 0 || Number(scUsd.n) > 0 || anonN > 0 || alcSinFact.length > 0 || Math.abs(descBnc) >= 0.01 || auPend > 0.01;
  let msg = `🔎 *Pre-cierre semanal para revisión (${ddmm(desde)} al ${ddmm(hasta)})*\n\n`;
  msg += `Mañana martes a las 09:00 sale el informe financiero oficial a los socios. `;
  if (!hayPend) {
    msg += `✅ *Todo está 100% conciliado y clasificado* (cero movimientos pendientes).\n`;
  } else {
    msg += `Por favor revisar y conciliar hoy en *Banco BNC* antes del cierre:\n\n`;
    if (Math.abs(descBnc) >= 0.01) {
      msg += `• 🚨 *Diferencia de sincronización BNC:* ${bs(Math.abs(descBnc))} (revisar partida duplicada o faltante)\n`;
    }
    if (Number(sc.n) > 0) {
      msg += `• 🔴 *${sc.n} movimiento(s) en Bs sin categoría* (${bs(sc.bs)} / ${usd(sc.usd)})\n`;
    }
    if (Number(scUsd.n) > 0) {
      msg += `• 🔴 *${scUsd.n} movimiento(s) en Cuenta Divisas BNC (...1897) sin categoría* (${usd(scUsd.usd)})\n`;
    }
    if (anonN > 0) {
      msg += `• 🟠 *${anonN} pago(s) sin proveedor identificado* (${usd(anonUsd)})\n`;
    }
    if (alcSinFact.length > 0) {
      msg += `• 🟡 *${alcSinFact.length} cobro(s) de la Alcaldía sin N° de factura asignado*\n`;
    }
    if (auPend > 0.01) {
      msg += `• 🔵 *${usd(auPend)} transferidos a Auto Unión pendientes por formalizar en MaxDeudas*\n`;
    }
  }
  await enqueue(destinos.map((t) => ({ telefono: t, mensaje: msg, tipo: "resumen_precierre", estado: "pendiente" })));
  return json({ ok: true, precierre: true, periodo: { desde, hasta }, destinos, pendientes: { sin_clasificar_bs: sc.n, sin_clasificar_usd: scUsd.n, proveedores_sin_id: anonN, cobros_sin_factura: alcSinFact.length, descuadre_bnc_bs: descBnc, autounion_por_aplicar_usd: auPend } });
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// ACUSE DE ENTREGA (45 min después)
// ─────────────────────────────────────────────────────────────────────────────────────────────
async function avisarComoSalio(): Promise<Response> {
  const hoy = hoyIsoVE();
  const corridas = await sel(`btg_resumen_socios_corridas?acuse_at=is.null&enviado_at=gte.${hoy}T00:00:00Z&order=id.desc&limit=1`);
  const c = corridas[0];
  const cfgWA = await sel("configuracion?clave=eq.whatsapp&select=valor");
  let wa: any[] = [];
  try { wa = JSON.parse(cfgWA[0]?.valor || "[]"); } catch { wa = []; }
  const dueno = (Array.isArray(wa) ? wa : [])
    .filter((x: any) => x.num && x.activo && x.rol === "socios")
    .map((x: any) => String(x.num).replace(/[\s\-+]/g, ""));
  const destinoAviso = dueno.length ? [dueno[0]] : ["584147379886"];

  if (!c) {
    const cl = await rpc("btg_ciclo_alcaldia_listo");
    const estado = Array.isArray(cl) ? cl[0] : cl;
    if (!estado?.listo) {
      return json({ ok: true, acuse: false, corrida: null, motivo: estado?.motivo || "semana_no_lista" });
    }
    const msg = "⚠️ *El resumen semanal de socios no salió*\n\n" +
      `La semana cerrada (${ddmm(String(estado.desde))} al ${ddmm(String(estado.hasta))}) estaba lista para enviarse hoy martes, ` +
      "pero no quedó registrada la corrida.";
    await enqueue(destinoAviso.map((n) => ({ telefono: n, mensaje: msg, tipo: "resumen_acuse", estado: "pendiente" })));
    return json({ ok: true, acuse: true, corrida: null, aviso: "habia semana lista y no hubo corrida", estado });
  }

  const ids: number[] = Array.isArray(c.cola_ids) ? c.cola_ids : [];
  const filas = ids.length ? await sel(`cola_mensajes?id=in.(${ids.join(",")})&select=id,telefono,estado,error`) : [];
  const salio = filas.filter((f: any) => f.estado === "enviado");
  const fallo = filas.filter((f: any) => f.estado !== "enviado");

  const nombres = new Map<string, string>();
  for (const f of filas) {
    const t = String(f.telefono || "");
    if (!t || nombres.has(t)) continue;
    const n = await rpc("btg_quien_es_tel", { p_tel: t });
    if (typeof n === "string" && n.trim()) nombres.set(t, n.trim());
  }
  const quien = (tel: string) => nombres.get(String(tel)) || "…" + String(tel).replace(/\D/g, "").slice(-4);

  let msg = `📄 *Resumen del ${ddmm(String(c.desde))} al ${ddmm(String(c.hasta))}*\n\n`;
  if (!filas.length) {
    msg += `⚠️ No se pudo leer el estado en la cola para ${(c.destinos || []).length} destinatario(s).`;
  } else {
    msg += `✅ *Salió para ${salio.length} de ${filas.length}:*\n`;
    for (const f of salio) msg += `   • ${quien(f.telefono)}\n`;
    if (fallo.length) {
      msg += `\n⛔ *No salió para ${fallo.length}:*\n`;
      for (const f of fallo) {
        msg += `   • ${quien(f.telefono)} — ${f.estado}` + (f.error ? `: ${String(f.error).slice(0, 110)}` : "") + "\n";
      }
    }
  }

  const silenciado = filas.length > 0 && fallo.length === 0;
  if (!silenciado) {
    await enqueue(destinoAviso.map((n) => ({ telefono: n, mensaje: msg, tipo: "resumen_acuse", estado: "pendiente" })));
  }
  await fetch(`${SUPABASE_URL}/rest/v1/btg_resumen_socios_corridas?id=eq.${c.id}`, {
    method: "PATCH", headers: { ...HDR, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ acuse_at: new Date().toISOString() }),
  });
  return json({ ok: true, acuse: true, silenciado, corrida: c.id, salieron: salio.length, fallaron: fallo.length });
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const u = new URL(req.url);
  const dry = u.searchParams.get("dry") === "1";
  const soloPdf = u.searchParams.get("pdf") === "1";
  const acuse = u.searchParams.get("acuse") === "1";
  const precierre = u.searchParams.get("precierre") === "1";

  const conLlave = autorizado(req);
  const conSesion = conLlave ? false : await puedeVerDesdeLaApp(req);
  if (!conLlave && !conSesion) return json({ error: "No autorizado" }, 401);
  if (conSesion && !soloPdf && !dry) {
    return json({ error: "Desde la app el informe se mira y se imprime; el envío a los socios lo hace la corrida programada." }, 403);
  }

  try {
    if (acuse) return await avisarComoSalio();

    let desde = u.searchParams.get("desde");
    let hasta = u.searchParams.get("hasta");
    let ciclo: any = null;

    if (!desde || !hasta) {
      if (!soloPdf && !dry) {
        const cl = await rpc("btg_ciclo_alcaldia_listo");
        ciclo = Array.isArray(cl) ? cl[0] : cl;
        if (!ciclo) return json({ ok: false, error: "btg_ciclo_alcaldia_listo no devolvió nada" }, 500);
        if (precierre || ciclo.motivo === "precierre_lunes") {
          const h = horaVE();
          if (h < HORA_DESDE || h >= HORA_HASTA) return json({ ok: true, enviado: false, motivo: "fuera_de_franja_precierre" });
          return await ejecutarPrecierreLunes(String(ciclo.desde), String(ciclo.hasta));
        }
        if (!ciclo.listo) {
          return json({ ok: true, enviado: false, motivo: ciclo.motivo || "semana_no_lista", ciclo });
        }
        desde = ciclo.desde; hasta = ciclo.hasta;
      } else {
        const c = await rpc("btg_ciclo_alcaldia");
        ciclo = Array.isArray(c) ? c[0] : c;
        if (!ciclo) return json({ ok: false, error: "btg_ciclo_alcaldia no devolvió nada" }, 500);
        desde = ciclo.desde; hasta = ciclo.hasta;
      }
    } else if (precierre && conLlave) {
      return await ejecutarPrecierreLunes(String(desde), String(hasta));
    }

    const r = await rpc("btg_resumen_socios", { p_desde: desde, p_hasta: hasta });
    if (!r) return json({ ok: false, error: "btg_resumen_socios no devolvió nada" }, 500);

    const [cfgW, cfgM, cfgE, cfgWA, selloRows] = await Promise.all([
      sel("configuracion?clave=eq.wassenger&select=valor"),
      sel("configuracion?clave=eq.informe_membrete&select=valor"),
      sel("configuracion?clave=eq.empresa&select=valor"),
      sel("configuracion?clave=eq.whatsapp&select=valor"),
      sel("empresa_sello?clave=eq.retencion&select=png_dataurl&limit=1"),
    ]);
    const selloDataUrl: string | null = selloRows[0]?.png_dataurl || null;
    let w: any = {};
    try { w = JSON.parse(cfgW[0]?.valor ?? "{}"); } catch { w = typeof cfgW[0]?.valor === "object" ? cfgW[0]?.valor : {}; }
    let membrete: any = {};
    try { membrete = JSON.parse(cfgM[0]?.valor ?? "{}"); } catch { membrete = typeof cfgM[0]?.valor === "object" ? cfgM[0]?.valor : {}; }
    let emp: any = {};
    try { emp = JSON.parse(cfgE[0]?.valor ?? "{}"); } catch { emp = typeof cfgE[0]?.valor === "object" ? cfgE[0]?.valor : {}; }
    const empresa = (emp?.nombre || "Inversiones Betangar, C.A.").trim();

    let wa: any[] = [];
    try { wa = JSON.parse(cfgWA[0]?.valor || "[]"); } catch { wa = []; }
    const nums = Array.from(new Set((Array.isArray(wa) ? wa : [])
      .filter((x: any) => x.num && x.activo && ROLES.includes(x.rol))
      .map((x: any) => String(x.num).replace(/[\s\-+]/g, ""))));

    const faltan: string[] = [];
    if (!w?.token) faltan.push("configuracion.wassenger.token");
    if (!nums.length) faltan.push("configuracion.whatsapp sin ningún destino activo en los roles " + ROLES.join("/"));
    if (!membrete?.firmante) faltan.push("configuracion.informe_membrete sin `firmante`");
    const sinLogo = !membrete?.logo_png_b64;

    const codVerif = await obtenerOCrearCodigoVerif(r, membrete?.firmante || "Máximo Alberto Betancourt García");
    const pdf = await armarPdf(r, empresa, membrete, selloDataUrl, codVerif);
    const nombre = `Betangar - cierre semanal ${String(desde).slice(0, 10)} al ${String(hasta).slice(0, 10)}.pdf`;

    if (soloPdf) {
      return new Response(pdf, {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nombre}"`, ...CORS },
      });
    }

    const pie = armarPieWhatsApp(r, String(desde), String(hasta), codVerif);
    const h = horaVE();
    const enFranja = h >= HORA_DESDE && h < HORA_HASTA;

    if (dry) {
      return json({
        ok: true, dry: true, hora_ve: h, en_franja: enFranja, ciclo,
        periodo: { desde, hasta }, destinos: nums, faltan, sin_logo: sinLogo,
        firmante: membrete?.firmante ?? null, pdf_bytes: pdf.length, pie, resumen: r,
      });
    }
    if (faltan.length) return json({ ok: false, error: "faltan herramientas", faltan }, 500);
    if (!enFranja) return json({ ok: true, enviado: false, motivo: "fuera de la franja 8-20 de Venezuela", hora_ve: h });

    const fd = new FormData();
    fd.append("file", new Blob([pdf], { type: "application/pdf" }), nombre);
    const sub = await fetch("https://wa.maxware.app/v1/files", { method: "POST", headers: { Token: w.token }, body: fd });
    const subTxt = await sub.text();
    if (!sub.ok && sub.status !== 201) {
      return json({ ok: false, error: `no se pudo subir el PDF (HTTP ${sub.status})`, detalle: subTxt.slice(0, 400) }, 502);
    }
    let fid: string | null = null;
    try {
      const j = JSON.parse(subTxt);
      fid = j?.id || (Array.isArray(j) ? j[0]?.id : null);
    } catch { /* avisado abajo */ }
    if (!fid) return json({ ok: false, error: "el proveedor no devolvió el id del archivo", detalle: subTxt.slice(0, 400) }, 502);

    const filas = nums.map((t) => ({
      telefono: t, mensaje: pie, tipo: "resumen_socios", estado: "pendiente",
      media_file: fid, media_nombre: nombre,
    }));
    const enc = await fetch(`${SUPABASE_URL}/rest/v1/cola_mensajes`, {
      method: "POST", headers: { ...HDR, "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify(filas),
    });
    if (!enc.ok) return json({ ok: false, error: `no se pudo encolar (HTTP ${enc.status})`, detalle: (await enc.text()).slice(0, 300) }, 500);
    let colaIds: number[] = [];
    try { colaIds = (await enc.json()).map((f: any) => f.id).filter(Boolean); } catch { colaIds = []; }

    await fetch(`${SUPABASE_URL}/rest/v1/btg_resumen_socios_corridas`, {
      method: "POST", headers: { ...HDR, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ desde, hasta, destinos: nums, resumen: r, cola_ids: colaIds }),
    });

    return json({
      ok: true, enviado: true, periodo: { desde, hasta }, destinos: nums.length,
      archivo: nombre, pdf_bytes: pdf.length, arranque: ciclo?.motivo ?? "a mano",
    });
  } catch (e) {
    console.error("resumen-socios", String(e));
    return json({ ok: false, error: String((e as any)?.message || e) }, 500);
  }
});
