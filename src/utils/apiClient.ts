import type { BackendErrorInfo, KvCacheStatus } from '../types/weather';

export function getApiBase(): string {
  if (typeof window === 'undefined') return 'http://127.0.0.1:8000';
  const configured = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SNOW5_API_BASE;
  if (configured) return configured.replace(/\/+$/, '');
  return window.location.protocol === 'http:' || window.location.protocol === 'https:'
    ? window.location.origin
    : 'http://127.0.0.1:8000';
}

export async function apiFetchJson<T = Record<string, unknown>>(
  path: string,
  opts: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const apiBase = getApiBase();
  const timeoutMs = Number(opts.timeoutMs || 0);
  const controller = timeoutMs > 0 ? new AbortController() : null;
  const timer = timeoutMs > 0 ? setTimeout(() => controller?.abort(), timeoutMs) : null;

  try {
    const resp = await fetch(`${apiBase}${path}`, {
      ...opts,
      signal: controller ? controller.signal : opts.signal,
    });
    const text = await resp.text();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    if (!resp.ok || (parsed && parsed.ok === false)) {
      const err: BackendErrorInfo = (parsed?.error as BackendErrorInfo) || {
        code: `HTTP_${resp.status}`,
        title: `Backend HTTP ${resp.status}`,
        message: text.slice(0, 280) || resp.statusText,
        stage: path,
        fix_steps: ['Verify Cloudflare Worker KV or snow5_backend.py --mode serve is reachable.'],
        traceback: text.slice(0, 800),
      };
      throw err;
    }
    if (!parsed) {
      throw {
        code: 'NON_JSON_RESPONSE',
        title: 'API returned non-JSON payload',
        message: `Endpoint ${path} did not return JSON.`,
        stage: path,
      } satisfies BackendErrorInfo;
    }
    return parsed as T;
  } catch (e: unknown) {
    if (e && typeof e === 'object' && 'code' in e && 'title' in e) throw e;
    const msg = e instanceof Error ? e.message : String(e);
    throw {
      code: 'SERVER_UNREACHABLE',
      title: 'SNOW5 backend offline — using offline/KV fallback',
      message: `Could not reach ${apiBase}${path} (${msg}).`,
      stage: path,
      fix_steps: [
        'Deploy the Cloudflare Worker + KV cache for serverless edge reads.',
        'Or run: python snow5_backend.py --mode serve --port 8000 for live homelab runs.',
      ],
      traceback: e instanceof Error ? e.stack || msg : msg,
    } satisfies BackendErrorInfo;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function fetchKvCacheStatus(): Promise<KvCacheStatus> {
  try {
    const res = await apiFetchJson<KvCacheStatus>('/api/cache', { timeoutMs: 3500 });
    return {
      origin: res.origin === 'live' ? 'live' : 'cache',
      updated_at_utc: res.updated_at_utc || new Date().toISOString(),
      horizons: Array.isArray(res.horizons) ? res.horizons : ['minutecast', 'daycast', 'weekcast', 'monthcast'],
      entries: res.entries || [],
    };
  } catch {
    return {
      origin: 'offline',
      updated_at_utc: null,
      horizons: [],
      entries: [],
    };
  }
}
