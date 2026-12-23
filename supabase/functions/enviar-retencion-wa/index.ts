// ════════════════════════════════════════════════════════════════════════════
// Betangar / Maxware — Envío directo de Comprobante de Retención PDF por WhatsApp
// Sube el PDF generado por la app a wa.maxware.app (/v1/files, con dedupe 409)
// y lo envía por /v1/messages como documento adjunto con su detalle en el pie.
// ════════════════════════════════════════════════════════════════════════════
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MARCA_PROHIBIDA: Array<[string, RegExp]> = [
  ['inteligencia artificial', /inteligencia\s+artificial/i],
  ['IA (sigla)',              /\bI\.?A\.?\b/],
  ['LLM',                     /\bLLM\b/i],
  ['modelo de lenguaje',      /modelo\s+de\s+lenguaje/i],
  ['chatgpt / gpt',           /\bchat\s?gpt\b|\bgpt[\s-]?\d|\bgpt\b/i],
  ['chatbot',                 /\bchat\s?bots?\b/i],
  ['gemini',                  /\bgemini\b/i],
  ['claude',                  /\bclaude\b/i],
  ['openai',                  /\bopen\s?ai\b/i],
  ['anthropic',               /\banthropic\b/i],
  ['copilot',                 /\bcopilot\b/i],
  ['asistente virtual',       /asistente\s+virtual/i],
  ['generado por IA',         /generad[oa]s?\s+por\s+(una?\s+)?(inteligencia|ia\b|modelo|m[aá]quina)/i],
];

function insinuaMaquina(txt: string): string | null {
  const t = String(txt || '');
  for (const [etq, re] of MARCA_PROHIBIDA) if (re.test(t)) return etq;
  return null;
}

function normTel(raw: string): string {
  let d = String(raw || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('580')) d = '58' + d.slice(3);
  else if (d.length === 11 && d.startsWith('0')) d = '58' + d.slice(1);
  else if (d.length === 10 && d.startsWith('4')) d = '58' + d;
  return '+' + d;
}

function b64ToBytes(b64: string): Uint8Array {
  const clean = String(b64 || '').replace(/^data:application\/pdf;base64,/i, '').replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const supaUrl = Deno.env.get('SUPABASE_URL')!;
    const supaKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const sb = createClient(supaUrl, supaKey);

    // 1) Verificar sesión y rol autorizado (superadmin, admin, revisor, rrhh)
    const tok = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!tok) return json({ ok: false, error: 'Falta autorización de sesión.' }, 401);
    const uRes = await fetch(`${supaUrl}/auth/v1/user`, {
      headers: { apikey: supaKey, Authorization: `Bearer ${tok}` },
    });
    if (!uRes.ok) return json({ ok: false, error: 'Sesión expirada. Recarga e inicia sesión.' }, 401);
    const uData = await uRes.json();
    const uid = String(uData?.id || '');
    const { data: uRow } = await sb.from('btg_usuarios').select('rol').eq('auth_user_id', uid).maybeSingle();
    const rol = String(uRow?.rol || '');
    if (!['superadmin', 'admin', 'revisor', 'rrhh'].includes(rol)) {
      return json({ ok: false, error: `Tu rol (${rol || 'sin rol'}) no puede enviar comprobantes por WhatsApp.` }, 403);
    }

    // 2) Validar entrada
    const body = await req.json().catch(() => ({}));
    const phone = normTel(body.telefono || '');
    const filename = String(body.filename || 'Comprobante_Retencion.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    const caption = String(body.caption || '').trim();
    const pdfB64 = String(body.pdf_base64 || '');

    if (!phone || phone.length < 11) return json({ ok: false, error: 'Número de WhatsApp destino inválido.' }, 400);
    if (!pdfB64) return json({ ok: false, error: 'Falta el archivo PDF del comprobante.' }, 400);
    const hit = insinuaMaquina(caption);
    if (hit) return json({ ok: false, error: `Texto bloqueado por norma de marca (${hit}).` }, 400);

    const bytes = b64ToBytes(pdfB64);
    if (bytes.length < 100 || bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46) {
      return json({ ok: false, error: 'El archivo generado no es un PDF válido (%PDF-).' }, 400);
    }
    if (bytes.length > 8 * 1024 * 1024) {
      return json({ ok: false, error: 'El PDF excede el límite de 8 MB.' }, 400);
    }

    // 3) Leer credenciales WhatsApp (configuracion.wassenger)
    const { data: cfgRow } = await sb.from('configuracion').select('valor').eq('clave', 'wassenger').maybeSingle();
    let cfg: any = {};
    try { cfg = cfgRow?.valor ? (typeof cfgRow.valor === 'string' ? JSON.parse(cfgRow.valor) : cfgRow.valor) : {}; } catch { cfg = {}; }
    if (!cfg?.activo || !cfg?.token) {
      return json({ ok: false, error: 'El envío automático por WhatsApp no está configurado o activo.' }, 400);
    }

    // 4) Subir PDF a wa.maxware.app/v1/files (con dedupe 409)
    const fd = new FormData();
    fd.append('file', new Blob([bytes], { type: 'application/pdf' }), filename);
    const sub = await fetch('https://wa.maxware.app/v1/files', {
      method: 'POST',
      headers: { Token: cfg.token },
      body: fd,
    });
    let fid = '';
    if (!sub.ok) {
      const crudo = await sub.text();
      const ya = sub.status === 409 && crudo.match(/ID\s+([a-f0-9]{16,})/i);
      if (!ya) return json({ ok: false, error: `No se pudo subir el PDF (HTTP ${sub.status}): ${crudo.slice(0, 160)}` }, 502);
      fid = ya[1];
    } else {
      const s = await sub.json();
      const item = Array.isArray(s) ? s[0] : s;
      fid = String(item?.id || item?._id || '');
    }
    if (!fid) return json({ ok: false, error: 'El servidor de archivos no devolvió ID para el PDF.' }, 502);

    // 5) Enviar mensaje con el PDF adjunto
    const env = await fetch('https://wa.maxware.app/v1/messages', {
      method: 'POST',
      headers: { Token: cfg.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone,
        message: caption,
        ...(cfg.device ? { device: cfg.device } : {}),
        media: { file: fid },
      }),
    });
    if (!env.ok) {
      const txt = await env.text();
      return json({ ok: false, error: `No se pudo enviar por WhatsApp (HTTP ${env.status}): ${txt.slice(0, 180)}` }, 502);
    }
    const creado = await env.json();
    return json({ ok: true, id: creado?.id || creado?._id || 'enviado', phone, filename, bytes: bytes.length });
  } catch (e) {
    return json({ ok: false, error: String(e) }, 500);
  }
});
