// Edge Function: imau-sync
// Sincroniza los puntos críticos / denuncias públicas de IMAU Maracaibo
// (`https://imau-flota-production.up.railway.app/<slug>`) hacia `public.imau_puntos_criticos`
// y registra el estado real del sync en `public.imau_sync_estado` (para nunca mostrar "0"
// si el sitio de IMAU falló o cambió de formato).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

const PARROQUIAS_BASE: Array<{ slug: string; nombre: string }> = [
  { slug: "olegariovillalobos", nombre: "Olegario Villalobos" },
  { slug: "santalucia", nombre: "Santa Lucía" },
  { slug: "caraccioloparra", nombre: "Caracciolo Parra Pérez" },
  { slug: "caciquemara", nombre: "Cacique Mara" },
  { slug: "cristodearanza", nombre: "Cristo de Aranza" },
];

const IMAU_ORIGIN = "https://imau-flota-production.up.railway.app";

interface PuntoExtraido {
  id: string;
  imau_id: string;
  parroquia_slug: string;
  parroquia_nombre: string;
  lat: number;
  lng: number;
  foto_url: string | null;
  reportado_por: string | null;
  fecha_reporte_txt: string | null;
  dias_antiguedad: number;
  nivel: number;
  url_imau: string;
}

function parseDias(txt: string): number {
  const m = txt.match(/hace\s+(\d+)\s+d[ií]a/i);
  if (m) return parseInt(m[1], 10) || 0;
  return 0;
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function parsearPaginaImau(html: string, slug: string, nombre: string): { ok: boolean; puntos: PuntoExtraido[]; error?: string } {
  const urlParroquia = `${IMAU_ORIGIN}/${slug}`;
  // Verificar que la página sí corresponde al formato esperado de reporte de basuras
  const datosMatch = html.match(/<script[^>]*id=["']datos["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!datosMatch) {
    return { ok: false, puntos: [], error: "No se encontró el bloque JSON #datos (¿cambió el HTML de IMAU?)" };
  }

  let datosJson: { puntos?: Array<[number, number, number, number, number]> } = {};
  try {
    datosJson = JSON.parse(datosMatch[1]);
  } catch (e) {
    return { ok: false, puntos: [], error: `JSON #datos inválido: ${String(e)}` };
  }

  // Mapa rápido n -> nivel desde #datos.puntos: [lat, lon, num, resuelta(0|1), nivel(0|1|2)]
  const nivelPorNum = new Map<number, number>();
  for (const pt of datosJson.puntos || []) {
    if (Array.isArray(pt) && pt.length >= 5) {
      nivelPorNum.set(Number(pt[2]), Number(pt[4]));
    }
  }

  // Solo sección "Sin atender" (antes de cualquier <details> de atendidas)
  const sinAtenderParte = html.split(/<details/i)[0] || html;

  // Cada tarjeta pendiente viene como <div class="it">...</div></div></div>
  const bloques = sinAtenderParte.split(/<div class="it">/i).slice(1);
  const puntos: PuntoExtraido[] = [];

  for (const blk of bloques) {
    const btnMatch = blk.match(/data-res=["']([^"']+)["'][^>]*data-n=["'](\d+)["'][^>]*data-lat=["']([^"']+)["'][^>]*data-lon=["']([^"']+)["']/i);
    if (!btnMatch) continue;

    const imauId = btnMatch[1];
    const num = parseInt(btnMatch[2], 10);
    const lat = parseFloat(btnMatch[3]);
    const lng = parseFloat(btnMatch[4]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const imgMatch = blk.match(/<img[^>]*src=["']([^"']+)["']/i);
    const fotoUrl = imgMatch
      ? (imgMatch[1].startsWith("http") ? imgMatch[1] : `${IMAU_ORIGIN}${imgMatch[1]}`)
      : null;

    const fechaMatch = blk.match(/<b>([\s\S]*?)<\/b>/i);
    const fechaTxt = fechaMatch ? stripTags(fechaMatch[1]) : null;

    const emMatch = blk.match(/<em[^>]*>([\s\S]*?)<\/em>/i);
    const estadoTxt = emMatch ? stripTags(emMatch[1]) : "";
    const dias = parseDias(estadoTxt);

    const repMatch = blk.match(/Report[oó]:\s*([^<]+)/i);
    const reportadoPor = repMatch ? repMatch[1].trim() : null;

    const nivel = nivelPorNum.has(num) ? (nivelPorNum.get(num) as number) : (dias >= 3 ? 2 : dias >= 1 ? 1 : 0);

    puntos.push({
      id: `imau-${imauId}`,
      imau_id: imauId,
      parroquia_slug: slug,
      parroquia_nombre: nombre,
      lat,
      lng,
      foto_url: fotoUrl,
      reportado_por: reportadoPor,
      fecha_reporte_txt: fechaTxt,
      dias_antiguedad: dias,
      nivel,
      url_imau: urlParroquia,
    });
  }

  return { ok: true, puntos };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const supa = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Permite pasar parroquias extra en el body (ej. turnos nocturnos o domingos a discreción)
  let extras: Array<{ slug: string; nombre: string }> = [];
  if (req.method === "POST") {
    try {
      const body = await req.json();
      if (Array.isArray(body?.parroquias)) {
        extras = body.parroquias
          .filter((x: unknown) => x && typeof x === "object" && "slug" in x)
          .map((x: { slug: string; nombre?: string }) => ({
            slug: String(x.slug).toLowerCase().replace(/[^a-z0-9-]/g, ""),
            nombre: String(x.nombre || x.slug),
          }))
          .filter((x: { slug: string }) => x.slug.length > 0);
      }
    } catch {
      // body vacío o no JSON: usar solo parroquias base
    }
  }

  const mapa = new Map<string, { slug: string; nombre: string }>();
  for (const p of [...PARROQUIAS_BASE, ...extras]) mapa.set(p.slug, p);

  // Sumar automáticamente cualquier parroquia extra asignada por oficina hoy/anoche (noches o domingos)
  try {
    const { data: din } = await supa.rpc("parroquias_activas_imau_hoy");
    if (Array.isArray(din)) {
      for (const d of din) {
        if (d && d.slug && !mapa.has(d.slug)) {
          mapa.set(String(d.slug), { slug: String(d.slug), nombre: String(d.nombre || d.slug) });
        }
      }
    }
  } catch {
    // Si la RPC aún no está disponible, continuar con las base + extras
  }

  const lista = Array.from(mapa.values());

  const resumen: Array<Record<string, unknown>> = [];

  for (const parr of lista) {
    const ahora = new Date().toISOString();
    try {
      const resp = await fetch(`${IMAU_ORIGIN}/${parr.slug}`, {
        headers: { "User-Agent": "Betangar-IMAU-Sync/1.0" },
      });
      if (!resp.ok) {
        await supa.from("imau_sync_estado").upsert({
          parroquia_slug: parr.slug,
          parroquia_nombre: parr.nombre,
          ok: false,
          ultimo_sync: ahora,
          error_msg: `HTTP ${resp.status}`,
        });
        resumen.push({ slug: parr.slug, ok: false, error: `HTTP ${resp.status}` });
        continue;
      }

      const html = await resp.text();
      const parsed = parsearPaginaImau(html, parr.slug, parr.nombre);
      if (!parsed.ok) {
        await supa.from("imau_sync_estado").upsert({
          parroquia_slug: parr.slug,
          parroquia_nombre: parr.nombre,
          ok: false,
          ultimo_sync: ahora,
          error_msg: parsed.error || "Error parseando HTML",
        });
        resumen.push({ slug: parr.slug, ok: false, error: parsed.error });
        continue;
      }

      const idsActivos = new Set(parsed.puntos.map((p) => p.id));

      // Consultar qué puntos de esta parroquia ya fueron marcados como atendidos por Betangar
      // para NO pisarles `estado = 'atendido_betangar'` mientras IMAU aún no los saca de su web.
      const { data: yaAtendidos } = await supa
        .from("imau_puntos_criticos")
        .select("id")
        .eq("parroquia_slug", parr.slug)
        .eq("estado", "atendido_betangar");
      const setAtendidos = new Set((yaAtendidos || []).map((x: { id: string }) => x.id));

      for (const pt of parsed.puntos) {
        if (setAtendidos.has(pt.id)) {
          await supa
            .from("imau_puntos_criticos")
            .update({
              dias_antiguedad: pt.dias_antiguedad,
              nivel: pt.nivel,
              foto_url: pt.foto_url,
              updated_at: ahora,
            })
            .eq("id", pt.id);
        } else {
          await supa.from("imau_puntos_criticos").upsert(
            {
              ...pt,
              estado: "pendiente",
              updated_at: ahora,
            },
            { onConflict: "id" },
          );
        }
      }

      // Marcar como `resuelto_imau` los que antes estaban pendientes o atendidos_betangar y ya salieron de IMAU
      const { data: previos } = await supa
        .from("imau_puntos_criticos")
        .select("id")
        .eq("parroquia_slug", parr.slug)
        .in("estado", ["pendiente", "atendido_betangar"]);

      for (const prev of previos || []) {
        if (!idsActivos.has(prev.id)) {
          await supa
            .from("imau_puntos_criticos")
            .update({ estado: "resuelto_imau", updated_at: ahora })
            .eq("id", prev.id);
        }
      }

      await supa.from("imau_sync_estado").upsert({
        parroquia_slug: parr.slug,
        parroquia_nombre: parr.nombre,
        ok: true,
        puntos_pendientes: parsed.puntos.length,
        ultimo_sync: ahora,
        error_msg: null,
      });

      resumen.push({ slug: parr.slug, ok: true, pendientes: parsed.puntos.length });
    } catch (e) {
      await supa.from("imau_sync_estado").upsert({
        parroquia_slug: parr.slug,
        parroquia_nombre: parr.nombre,
        ok: false,
        ultimo_sync: ahora,
        error_msg: String(e).slice(0, 200),
      });
      resumen.push({ slug: parr.slug, ok: false, error: String(e) });
    }
  }

  return new Response(JSON.stringify({ ok: true, resumen }), {
    headers: { ...CORS, "Content-Type": "application/json" },
  });
});
