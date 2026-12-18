import type { ForecastPayload, HourlyPoint, Language } from '../types/weather';

export const BUCHAREST_TZ = 'Europe/Bucharest';

const FMT_BUC_PARTS = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUCHAREST_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  hourCycle: 'h23',
  timeZoneName: 'short',
});

export interface BucharestParts {
  dateYmd: string;
  dateMd: string;
  timeHm: string;
  dateTimeMd: string;
  full: string;
  tz: string;
  ms: number;
}

export function fmt1(v: unknown, fallback = '--'): string {
  const n = Number(v);
  return v === null || v === undefined || !Number.isFinite(n) ? fallback : n.toFixed(1);
}

export function fmt2(v: unknown, fallback = '--'): string {
  const n = Number(v);
  return v === null || v === undefined || !Number.isFinite(n) ? fallback : n.toFixed(2);
}

export function fmt0(v: unknown, fallback = '--'): string {
  const n = Number(v);
  return v === null || v === undefined || !Number.isFinite(n) ? fallback : String(Math.round(n));
}

export function parseUtcHourDate(raw: unknown): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return null;
  let iso = s.includes(' ') && !s.includes('T') ? s.replace(' ', 'T') : s;
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(iso)) iso += 'Z';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatBucharestParts(raw: unknown): BucharestParts | null {
  const d = raw instanceof Date ? raw : parseUtcHourDate(raw);
  if (!d) return null;
  const parts = FMT_BUC_PARTS.formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  const hh = map.hour === '24' ? '00' : map.hour;
  return {
    dateYmd: `${map.year}-${map.month}-${map.day}`,
    dateMd: `${map.month}-${map.day}`,
    timeHm: `${hh}:${map.minute}`,
    dateTimeMd: `${map.month}-${map.day} ${hh}:${map.minute}`,
    full: `${map.year}-${map.month}-${map.day} ${hh}:${map.minute}`,
    tz: map.timeZoneName || 'EET',
    ms: d.getTime(),
  };
}

export function isFrozenPrecipHour(h: Partial<HourlyPoint> | null | undefined): boolean {
  const tw = Number(h?.Tw);
  const phase = Number(h?.snow_phase);
  return (Number.isFinite(tw) && tw <= 0.35) || (Number.isFinite(phase) && phase >= 0.5);
}

export function getLiquidRainMm(h: Partial<HourlyPoint> | null | undefined): number {
  const prcp = Number(h?.prcp_mm || 0);
  if (prcp <= 0) return 0;
  if (isFrozenPrecipHour(h)) return 0;
  const phase = Number(h?.snow_phase);
  const liqFrac = Number.isFinite(phase) ? Math.max(0, 1 - phase) : 1;
  return Math.max(0, prcp * liqFrac);
}

export interface MinuteCastDayGroup {
  startIdx: number;
  endIdx: number;
  dateYmd: string;
  dateMd: string;
  hrs: HourlyPoint[];
}

export function buildMinuteCastDayGroups(allHrs: HourlyPoint[]): MinuteCastDayGroup[] {
  if (!allHrs || !allHrs.length) return [];
  if (allHrs.length <= 24) {
    const firstP = formatBucharestParts(allHrs[0]?.time_utc);
    const dMd = firstP ? firstP.dateMd : allHrs[0]?.time_utc?.slice(5, 10) || '24h';
    return [{ startIdx: 0, endIdx: allHrs.length, dateYmd: firstP ? firstP.dateYmd : dMd, dateMd: dMd, hrs: allHrs }];
  }
  const groups: MinuteCastDayGroup[] = [];
  for (let i = 0; i < allHrs.length; i++) {
    const h = allHrs[i];
    const bp = formatBucharestParts(h.time_utc);
    const key = bp ? bp.dateYmd : `chunk_${Math.floor(i / 24)}`;
    const md = bp ? bp.dateMd : h.time_utc?.slice(5, 10) || `D+${Math.floor(i / 24)}`;
    const last = groups[groups.length - 1];
    if (!last || last.dateYmd !== key) {
      groups.push({ startIdx: i, endIdx: i + 1, dateYmd: key, dateMd: md, hrs: [h] });
    } else {
      last.endIdx = i + 1;
      last.hrs.push(h);
    }
  }
  return groups;
}

export function getDefaultNowHourIdx(allHrs: HourlyPoint[]): number {
  if (!allHrs || !allHrs.length) return 0;
  const nowMs = Date.now();
  const t0 = parseUtcHourDate(allHrs[0]?.time_utc);
  const tEnd = parseUtcHourDate(allHrs[allHrs.length - 1]?.time_utc);
  if (!t0 || !tEnd || nowMs < t0.getTime() - 3600000 || nowMs > tEnd.getTime() + 3600000) return 0;
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < allHrs.length; i++) {
    const d = parseUtcHourDate(allHrs[i].time_utc);
    if (!d) continue;
    const diff = Math.abs(d.getTime() - nowMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function inferMinuteCastStep(payload: ForecastPayload | null | undefined): 24 | 72 | 336 {
  const sampleT = Object.values(payload?.towns || {})[0];
  const rawLen = Array.isArray(sampleT?.hourly)
    ? sampleT.hourly.length
    : Array.isArray(sampleT?.hourly_cm_24h)
      ? sampleT.hourly_cm_24h.length
      : 24;
  const s = Number(payload?.step_hours) || rawLen;
  return s >= 120 ? 336 : s >= 48 ? 72 : 24;
}

export function compassDir(deg: number, lang: Language = 'en'): string {
  const dirs = lang === 'ro'
    ? ['N', 'NE', 'E', 'SE', 'S', 'SV', 'V', 'NV']
    : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}

export function translatePhaseVerdict(verdict: string | undefined, lang: Language): string {
  if (!verdict) return '--';
  if (lang === 'en') return verdict;
  const v = verdict.toLowerCase();
  if (v.includes('snow') && !v.includes('mix')) return 'Ninsoare';
  if (v.includes('mix')) return 'Lapoviță / Mixt';
  if (v.includes('rain')) return 'Ploaie';
  if (v.includes('dry')) return 'Uscat / Rece';
  return verdict;
}
