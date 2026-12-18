/**
 * Snow5 Next-Gen Cloudflare Worker (KV Forecast Cache + Homelab Proxy + Web Push VAPID)
 */
export interface Env {
  SNOW5_KV: KVNamespace;
  UPLOAD_TOKEN: string;
  HOMELAB_TUNNEL_URL?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

interface PushSubscriptionRecord {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  preferences: {
    towns: string[];
    heavySnowCm: number;
    rainOnSnow: boolean;
    valleyFrost: boolean;
    newRunReady: boolean;
    quietStartHour: number;
    quietEndHour: number;
    lang: 'en' | 'ro';
  };
  updatedAt: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Snow5-Token',
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

function isAuthorizedUpload(req: Request, env: Env): boolean {
  const token = env.UPLOAD_TOKEN;
  if (!token) return false;
  const auth = req.headers.get('Authorization') || '';
  const xToken = req.headers.get('X-Snow5-Token') || '';
  return auth === `Bearer ${token}` || xToken === token;
}

function base64UrlToBytes(input: string): Uint8Array {
  const pad = '='.repeat((4 - (input.length % 4)) % 4);
  const b64 = (input + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let str = '';
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createVapidJwt(audience: string, subject: string, publicKeyB64: string, privateKeyB64: string): Promise<string> {
  const pubBytes = base64UrlToBytes(publicKeyB64);
  const x = bytesToBase64Url(pubBytes.slice(1, 33));
  const y = bytesToBase64Url(pubBytes.slice(33, 65));

  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x,
    y,
    d: privateKeyB64,
    ext: true,
  };

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const enc = new TextEncoder();
  const header = bytesToBase64Url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payload = bytesToBase64Url(enc.encode(JSON.stringify({ aud: audience, exp, sub: subject })));
  const signingInput = `${header}.${payload}`;
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, cryptoKey, enc.encode(signingInput))
  );
  return `${signingInput}.${bytesToBase64Url(sig)}`;
}

async function sendWebPushAlert(sub: PushSubscriptionRecord, payloadObj: unknown, env: Env): Promise<{ ok: boolean; status: number }> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return { ok: false, status: 500 };
  }
  const endpointUrl = new URL(sub.endpoint);
  const audience = `${endpointUrl.protocol}//${endpointUrl.host}`;
  const jwt = await createVapidJwt(
    audience,
    env.VAPID_SUBJECT || 'mailto:observatory@snow5.ro',
    env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY
  );

  // Note: For full RFC 8291 aes128gcm payload encryption in Workers without Node crypto,
  // pair with an ECDH P-256 + HKDF helper or trigger a payload-free wake signal so SW fetches /api/alerts/latest.
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      TTL: '3600',
      Urgency: 'high',
      Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payloadObj),
  });
  return { ok: res.ok, status: res.status };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(req.url);
    const path = url.pathname;

    // 1. Health & Cache Status
    if (path === '/api/health') {
      if (env.HOMELAB_TUNNEL_URL) {
        try {
          const live = await fetch(`${env.HOMELAB_TUNNEL_URL}/api/health`, { signal: AbortSignal.timeout(2500) });
          if (live.ok) {
            const data = await live.json();
            return jsonResponse({ ...data, origin: 'live' });
          }
        } catch {
          // Tunnel offline -> fall back gracefully to KV cache
        }
      }
      const meta = await env.SNOW5_KV.get('meta:status', 'json') as Record<string, unknown> | null;
      return jsonResponse({
        ok: true,
        origin: 'kv_cache',
        device: 'cloudflare-kv',
        updated_at_utc: meta?.updated_at_utc || null,
        horizons: meta?.horizons || ['minutecast', 'daycast', 'weekcast', 'monthcast'],
      });
    }

    if (path === '/api/cache' && req.method === 'GET') {
      const id = url.searchParams.get('id');
      if (id) {
        const entry = await env.SNOW5_KV.get(`archive:${id}`, 'json');
        return entry ? jsonResponse({ ok: true, data: entry }) : jsonResponse({ ok: false, error: { code: 'NOT_FOUND', title: 'Archive entry missing' } }, 404);
      }
      const meta = await env.SNOW5_KV.get('meta:status', 'json') as Record<string, unknown> | null;
      const archiveList = (await env.SNOW5_KV.get('meta:archive_list', 'json')) || [];
      return jsonResponse({
        ok: true,
        origin: env.HOMELAB_TUNNEL_URL ? 'live' : 'cache',
        updated_at_utc: meta?.updated_at_utc || new Date().toISOString(),
        horizons: meta?.horizons || ['minutecast', 'daycast', 'weekcast', 'monthcast'],
        entries: archiveList,
      });
    }

    // 2. Forecast / Feeds / Grid / Timeline KV Reads
    if (path === '/api/forecast') {
      const mode = url.searchParams.get('mode') || 'minutecast';
      const step = url.searchParams.get('step_hours') || '336';
      const key = mode === 'minutecast' ? `forecast:minutecast:${step}` : `forecast:${mode}`;
      const data = await env.SNOW5_KV.get(key, 'json');
      if (!data) return jsonResponse({ ok: false, available: false }, 404);
      return jsonResponse({ ok: true, available: true, origin: 'kv_cache', data });
    }

    if (path === '/api/feeds') {
      const feeds = await env.SNOW5_KV.get('feeds:latest', 'json');
      return feeds ? jsonResponse({ ok: true, feeds }) : jsonResponse({ ok: false }, 404);
    }

    if (path === '/api/grid') {
      const day = url.searchParams.get('day') || '0';
      const grid = await env.SNOW5_KV.get(`grid:day:${day}`, 'json');
      return grid ? jsonResponse({ ok: true, grid }) : jsonResponse({ ok: false }, 404);
    }

    if (path === '/api/grid_timeline') {
      const horizon = url.searchParams.get('horizon') || 'hourly';
      const timeline = await env.SNOW5_KV.get(`timeline:${horizon}`, 'json');
      return timeline ? jsonResponse({ ok: true, timeline }) : jsonResponse({ ok: false }, 404);
    }

    // 3. Homelab Snapshot Upload Endpoint (Secured by UPLOAD_TOKEN)
    if (path === '/api/upload' && req.method === 'POST') {
      if (!isAuthorizedUpload(req, env)) {
        return jsonResponse({ ok: false, error: 'Unauthorized' }, 401);
      }
      const body = await req.json() as { key: string; value: unknown; ttlSeconds?: number };
      if (!body?.key) return jsonResponse({ ok: false, error: 'Missing key' }, 400);
      await env.SNOW5_KV.put(body.key, JSON.stringify(body.value), {
        expirationTtl: body.ttlSeconds || 60 * 60 * 24 * 7,
      });
      return jsonResponse({ ok: true, key: body.key });
    }

    // 4. Web Push Subscription & Alert Dispatch
    if (path === '/api/push/vapid-key') {
      return jsonResponse({ ok: true, publicKey: env.VAPID_PUBLIC_KEY || '' });
    }

    if (path === '/api/push/subscribe' && req.method === 'POST') {
      const body = await req.json() as PushSubscriptionRecord;
      if (!body?.endpoint) return jsonResponse({ ok: false, error: 'Missing endpoint' }, 400);
      const subId = bytesToBase64Url(new TextEncoder().encode(body.endpoint)).slice(0, 48);
      await env.SNOW5_KV.put(`push:sub:${subId}`, JSON.stringify({ ...body, updatedAt: new Date().toISOString() }));
      return jsonResponse({ ok: true, id: subId });
    }

    if (path === '/api/push/unsubscribe' && req.method === 'POST') {
      const body = await req.json() as { endpoint: string };
      if (!body?.endpoint) return jsonResponse({ ok: false, error: 'Missing endpoint' }, 400);
      const subId = bytesToBase64Url(new TextEncoder().encode(body.endpoint)).slice(0, 48);
      await env.SNOW5_KV.delete(`push:sub:${subId}`);
      return jsonResponse({ ok: true });
    }

    if (path === '/api/push/notify' && req.method === 'POST') {
      if (!isAuthorizedUpload(req, env)) {
        return jsonResponse({ ok: false, error: 'Unauthorized' }, 401);
      }
      const alertPayload = await req.json() as {
        town: string;
        snowCm?: number;
        rainOnSnow?: boolean;
        valleyFrost?: boolean;
        titleEn: string;
        bodyEn: string;
        titleRo: string;
        bodyRo: string;
      };
      const listed = await env.SNOW5_KV.list({ prefix: 'push:sub:' });
      let sent = 0;
      let pruned = 0;
      const currentUtcHour = new Date().getUTCHours();
      const bucharestHour = (currentUtcHour + 2) % 24;

      for (const k of listed.keys) {
        const sub = await env.SNOW5_KV.get(k.name, 'json') as PushSubscriptionRecord | null;
        if (!sub) continue;
        const prefs = sub.preferences;
        if (prefs.towns.length && !prefs.towns.includes(alertPayload.town)) continue;

        // Quiet hours check
        const inQuiet = prefs.quietStartHour <= prefs.quietEndHour
          ? bucharestHour >= prefs.quietStartHour && bucharestHour < prefs.quietEndHour
          : bucharestHour >= prefs.quietStartHour || bucharestHour < prefs.quietEndHour;
        if (inQuiet) continue;

        const isRo = prefs.lang === 'ro';
        const res = await sendWebPushAlert(sub, {
          title: isRo ? alertPayload.titleRo : alertPayload.titleEn,
          body: isRo ? alertPayload.bodyRo : alertPayload.bodyEn,
          town: alertPayload.town,
          url: `/?town=${encodeURIComponent(alertPayload.town)}`,
        }, env);

        if (res.ok) sent++;
        else if (res.status === 404 || res.status === 410) {
          await env.SNOW5_KV.delete(k.name);
          pruned++;
        }
      }
      return jsonResponse({ ok: true, sent, pruned });
    }

    // 5. Homelab Tunnel Passthrough for /api/run & /api/logs
    if (path === '/api/run' || path === '/api/logs') {
      if (!env.HOMELAB_TUNNEL_URL) {
        return jsonResponse({
          ok: false,
          error: {
            code: 'HOMELAB_OFFLINE',
            title: 'Homelab Engine Offline',
            message: 'Viewing cached KV forecast. Start snow5_backend.py tunnel to run live model inference.',
            fix_steps: ['Launch snow5_backend.py --mode serve on your homelab PC.', 'Expose via Cloudflare Tunnel and set HOMELAB_TUNNEL_URL.'],
          },
        }, 503);
      }
      return fetch(`${env.HOMELAB_TUNNEL_URL}${path}`, {
        method: req.method,
        headers: req.headers,
        body: req.method === 'POST' ? req.body : undefined,
      });
    }

    return jsonResponse({ ok: false, error: 'Route not found' }, 404);
  },
};
