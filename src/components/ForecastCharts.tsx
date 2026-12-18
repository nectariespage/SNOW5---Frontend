import { useMemo } from 'react';
import { TOWN_ORDER, getTownDisplayName } from '../data/towns';
import type {
  DailyPoint,
  ForecastPayload,
  HourlyPoint,
  Language,
  MinuteCastStep,
  MonthCastTown,
} from '../types/weather';
import type { Translations } from '../i18n/translations';
import {
  buildMinuteCastDayGroups,
  fmt0,
  fmt1,
  formatBucharestParts,
  getDefaultNowHourIdx,
  getLiquidRainMm,
} from '../utils/formatting';
import { getMinuteCastStatsForTown } from '../utils/weatherLogic';

interface MinuteCastChartProps {
  mcData: ForecastPayload | null;
  selectedTown: string;
  stepHours: MinuteCastStep;
  selectedDateKey: string;
  onSelectDateKey: (key: string) => void;
  hoveredHourIdx: number;
  onHoverHourIdx: (idx: number) => void;
  simpleMode: boolean;
  lang: Language;
  t: Translations;
}

export function MinuteCastPanel({
  mcData,
  selectedTown,
  stepHours,
  selectedDateKey,
  onSelectDateKey,
  hoveredHourIdx,
  onHoverHourIdx,
  simpleMode,
  lang,
  t,
}: MinuteCastChartProps) {
  const stats = useMemo(
    () => getMinuteCastStatsForTown(mcData, selectedTown, stepHours),
    [mcData, selectedTown, stepHours]
  );

  const allHours = stats?.hrs || [];
  const dayGroups = useMemo(() => buildMinuteCastDayGroups(allHours), [allHours]);
  const nowIdx = useMemo(() => getDefaultNowHourIdx(allHours), [allHours]);

  const visibleHours: HourlyPoint[] = useMemo(() => {
    if (selectedDateKey === 'all') return allHours;
    const grp = dayGroups.find((g) => g.dateYmd === selectedDateKey);
    return grp ? grp.hrs : allHours;
  }, [allHours, dayGroups, selectedDateKey]);

  const w = 720;
  const h = 210;
  const padL = 40;
  const padR = 38;
  const padT = 18;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxSnowBar = useMemo(
    () => Math.max(2.0, ...visibleHours.map((pt) => Math.max(pt.snow_cm, getLiquidRainMm(pt)))),
    [visibleHours]
  );
  const temps = useMemo(() => visibleHours.flatMap((pt) => [pt.T, pt.Tw]), [visibleHours]);
  const minT = temps.length ? Math.floor(Math.min(...temps) - 1.5) : -8;
  const maxT = temps.length ? Math.ceil(Math.max(...temps) + 1.5) : 8;
  const spanT = Math.max(4, maxT - minT);

  const xFor = (i: number) => {
    if (visibleHours.length <= 1) return padL + plotW / 2;
    return padL + (i / (visibleHours.length - 1)) * plotW;
  };
  const yTemp = (deg: number) => padT + plotH - ((deg - minT) / spanT) * plotH;
  const yZero = yTemp(0);

  const tempPath = visibleHours
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yTemp(pt.T).toFixed(1)}`)
    .join(' ');
  const twPath = visibleHours
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yTemp(pt.Tw).toFixed(1)}`)
    .join(' ');

  const activePoint: HourlyPoint | undefined =
    visibleHours.find((p) => p.hour_index === hoveredHourIdx) || visibleHours[0];
  const activeLocalIdx = activePoint ? visibleHours.indexOf(activePoint) : 0;
  const activeParts = activePoint ? formatBucharestParts(activePoint.time_utc) : null;

  return (
    <div className="snow-card rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            {getTownDisplayName(selectedTown)} · {simpleMode ? t.modesSimple.minutecast : t.modes.minutecast} ({stepHours}h)
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            {activeParts ? `${activeParts.dateTimeMd} ${activeParts.tz}` : '--'} ·{' '}
            <span className="font-mono-num text-[var(--text-secondary)]">
              T {fmt1(activePoint?.T)}°C / Tw {fmt1(activePoint?.Tw)}°C ·{' '}
              {lang === 'ro' ? 'Zăpadă' : 'Snow'} {fmt1(activePoint?.snow_cm)} cm/h ·{' '}
              {lang === 'ro' ? 'Strat' : 'Pack'} {fmt1(activePoint?.snowpack_depth_cm)} cm
            </span>
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono-num">
          <span className="text-sky-300">
            {stepHours <= 24 ? `${fmt1(stats?.snow24)} cm / 24h` : `${fmt1(stats?.snowTotal)} cm / ${stepHours}h`}
          </span>
          {!simpleMode && (
            <span className="text-amber-300">
              Q85: {fmt1(stepHours <= 24 ? stats?.q85_24 : stats?.q85Total)} cm
            </span>
          )}
        </div>
      </div>

      {/* Day 0..14 Local-Date Filter Pills for 72h/336h */}
      {dayGroups.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => onSelectDateKey('all')}
            className={`px-2.5 py-1 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
              selectedDateKey === 'all'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent font-semibold'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5'
            }`}
          >
            {t.charts.allDays}
          </button>
          {dayGroups.map((dg, idx) => (
            <button
              key={dg.dateYmd}
              type="button"
              onClick={() => {
                onSelectDateKey(dg.dateYmd);
                if (dg.hrs[0]) onHoverHourIdx(dg.hrs[0].hour_index);
              }}
              className={`px-2.5 py-1 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                selectedDateKey === dg.dateYmd
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent font-semibold'
                  : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5'
              }`}
            >
              {idx === 0 ? `${t.charts.today} (${dg.dateMd})` : dg.dateMd}
            </button>
          ))}
        </div>
      )}

      {/* Interactive SVG Chart */}
      <div className="relative w-full overflow-hidden">
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto block" role="img" aria-label="MinuteCast hourly forecast chart">
          {yZero >= padT && yZero <= padT + plotH && (
            <g>
              <line
                x1={padL}
                x2={w - padR}
                y1={yZero}
                y2={yZero}
                stroke="rgba(125,211,252,0.45)"
                strokeDasharray="4 4"
              />
              <text x={4} y={yZero + 3} fontSize="10" fill="rgba(125,211,252,0.85)" className="font-mono-num">
                0°C
              </text>
            </g>
          )}

          <text x={4} y={padT + 8} fontSize="10" fill="rgba(148,163,184,0.85)" className="font-mono-num">
            {maxT}°
          </text>
          <text x={4} y={padT + plotH} fontSize="10" fill="rgba(148,163,184,0.85)" className="font-mono-num">
            {minT}°
          </text>
          <text x={w - padR + 4} y={padT + 8} fontSize="10" fill="rgba(56,189,248,0.85)" className="font-mono-num">
            {fmt1(maxSnowBar)}cm
          </text>

          {visibleHours.map((pt, i) => {
            const bx = xFor(i);
            const bw = Math.max(2, Math.min(12, plotW / Math.max(12, visibleHours.length) - 1));
            const snH = (pt.snow_cm / maxSnowBar) * (plotH * 0.75);
            const rnH = (getLiquidRainMm(pt) / maxSnowBar) * (plotH * 0.75);
            const isSel = pt.hour_index === activePoint?.hour_index;
            return (
              <g key={pt.hour_index}>
                {snH > 0.5 && (
                  <rect
                    x={bx - bw / 2}
                    y={padT + plotH - snH}
                    width={bw}
                    height={snH}
                    rx={1.5}
                    fill={isSel ? '#f8fafc' : 'rgba(125, 211, 252, 0.72)'}
                  />
                )}
                {rnH > 0.5 && (
                  <rect
                    x={bx - bw / 2}
                    y={padT + plotH - rnH}
                    width={bw}
                    height={rnH}
                    rx={1.5}
                    fill="rgba(14, 165, 233, 0.55)"
                  />
                )}
              </g>
            );
          })}

          {tempPath && (
            <path d={tempPath} fill="none" stroke="#fbbf24" strokeWidth="2.2" strokeLinecap="round" />
          )}
          {!simpleMode && twPath && (
            <path d={twPath} fill="none" stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="3 3" />
          )}

          {visibleHours.some((p) => p.hour_index === nowIdx) && (
            <g>
              {(() => {
                const ni = visibleHours.findIndex((p) => p.hour_index === nowIdx);
                const nx = xFor(ni);
                return (
                  <>
                    <line x1={nx} x2={nx} y1={padT} y2={padT + plotH} stroke="#f59e0b" strokeWidth="1.5" />
                    <text x={nx + 4} y={padT + 10} fontSize="10" fill="#fbbf24" fontWeight="600">
                      {t.charts.now}
                    </text>
                  </>
                );
              })()}
            </g>
          )}

          {activeLocalIdx >= 0 && (
            <line
              x1={xFor(activeLocalIdx)}
              x2={xFor(activeLocalIdx)}
              y1={padT}
              y2={padT + plotH}
              stroke="rgba(255,255,255,0.6)"
              strokeWidth="1.2"
            />
          )}

          {visibleHours.map((pt, i) => {
            const stride = Math.max(1, Math.floor(visibleHours.length / 6));
            if (i % stride !== 0 && i !== visibleHours.length - 1) return null;
            const loc = formatBucharestParts(pt.time_utc);
            const lbl = visibleHours.length > 36 ? loc?.dateMd || `H+${pt.hour_index}` : loc?.timeHm || `H+${pt.hour_index}`;
            return (
              <text
                key={`tick-${pt.hour_index}`}
                x={xFor(i)}
                y={h - 6}
                textAnchor="middle"
                fontSize="10"
                fill="rgba(148,163,184,0.9)"
                className="font-mono-num"
              >
                {lbl}
              </text>
            );
          })}

          <rect
            x={padL}
            y={padT}
            width={plotW}
            height={plotH}
            fill="transparent"
            className="cursor-crosshair"
            onPointerMove={(e) => {
              if (!visibleHours.length) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const idx = Math.round(ratio * (visibleHours.length - 1));
              if (visibleHours[idx]) onHoverHourIdx(visibleHours[idx].hour_index);
            }}
            onClick={(e) => {
              if (!visibleHours.length) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const idx = Math.round(ratio * (visibleHours.length - 1));
              if (visibleHours[idx]) onHoverHourIdx(visibleHours[idx].hour_index);
            }}
          />
        </svg>
      </div>

      {/* Horizontal Hourly Cards */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {visibleHours.slice(0, 36).map((pt) => {
          const loc = formatBucharestParts(pt.time_utc);
          const isSel = pt.hour_index === activePoint?.hour_index;
          return (
            <button
              key={pt.hour_index}
              type="button"
              onClick={() => onHoverHourIdx(pt.hour_index)}
              className={`px-2.5 py-1.5 rounded-xl border text-left shrink-0 cursor-pointer transition-colors ${
                isSel
                  ? 'bg-[var(--accent)]/20 border-[var(--accent)] text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] hover:bg-white/5 text-[var(--text-secondary)]'
              }`}
            >
              <div className="text-[10px] font-mono-num text-[var(--text-muted)]">
                {loc ? loc.timeHm : `+${pt.hour_index}h`}
              </div>
              <div className="text-xs font-mono-num font-semibold">{fmt1(pt.T)}°</div>
              <div className="text-[10px] font-mono-num text-sky-300">
                {pt.snow_cm >= 0.05 ? `${fmt1(pt.snow_cm)}cm` : pt.prcp_mm >= 0.1 ? `${fmt1(pt.prcp_mm)}mm` : '—'}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface DayWeekCastProps {
  mode: 'daycast' | 'weekcast';
  dailyData: ForecastPayload | null;
  selectedTown: string;
  selectedDayIdx: number;
  onSelectDayIdx: (idx: number) => void;
  simpleMode: boolean;
  lang: Language;
  t: Translations;
}

export function DayWeekCastPanel({
  mode,
  dailyData,
  selectedTown,
  selectedDayIdx,
  onSelectDayIdx,
  simpleMode,
  lang,
  t,
}: DayWeekCastProps) {
  const days: DailyPoint[] = dailyData?.towns_daily?.[selectedTown] || [];
  const w = 680;
  const h = 195;
  const padL = 42;
  const padR = 32;
  const padT = 18;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxY = Math.max(8, ...days.map((d) => Math.max(d.snow_p90_cm || d.fresh_snow_cm, d.eod_snowpack_depth_cm)));
  const xFor = (i: number) => (days.length <= 1 ? padL + plotW / 2 : padL + (i / (days.length - 1)) * plotW);
  const yFor = (val: number) => padT + plotH - (val / maxY) * plotH;

  const packLine = days
    .map((d, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(d.eod_snowpack_depth_cm).toFixed(1)}`)
    .join(' ');

  return (
    <div className="snow-card rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {getTownDisplayName(selectedTown)} ·{' '}
            {mode === 'daycast'
              ? simpleMode
                ? t.modesSimple.daycast
                : t.modes.daycast
              : simpleMode
                ? t.modesSimple.weekcast
                : t.modes.weekcast}
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            {simpleMode
              ? lang === 'ro'
                ? 'Zăpadă zilnică estimată, minim/maxim probabil și strat pe sol'
                : 'Daily projected snowfall, upside range, and snowpack on ground'
              : lang === 'ro'
                ? 'Ansamblu P10–P90, mediană P50 și evoluția stratului EOD'
                : 'Ensemble P10–P90 whiskers, P50 median fresh snow & EOD snowpack curve'}
          </p>
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto block" role="img" aria-label="7-day ensemble snowfall chart">
        <text x={4} y={padT + 8} fontSize="10" fill="rgba(148,163,184,0.85)" className="font-mono-num">
          {fmt0(maxY)}cm
        </text>
        <text x={4} y={padT + plotH} fontSize="10" fill="rgba(148,163,184,0.85)" className="font-mono-num">
          0cm
        </text>

        {days.map((d, i) => {
          const cx = xFor(i);
          const barW = 24;
          const p50Y = yFor(d.fresh_snow_cm);
          const p90Y = yFor(d.snow_p90_cm || d.fresh_snow_cm);
          const p10Y = yFor(d.snow_p10_cm || 0);
          const isSel = i === selectedDayIdx;
          return (
            <g key={d.date} className="cursor-pointer" onClick={() => onSelectDayIdx(i)}>
              <rect
                x={cx - barW / 2}
                y={p50Y}
                width={barW}
                height={Math.max(2, padT + plotH - p50Y)}
                rx={4}
                fill={isSel ? '#38bdf8' : 'rgba(125,211,252,0.52)'}
              />
              {!simpleMode && d.snow_p90_cm > d.snow_p10_cm && (
                <g stroke="#fbbf24" strokeWidth="1.6">
                  <line x1={cx} x2={cx} y1={p90Y} y2={p10Y} />
                  <line x1={cx - 5} x2={cx + 5} y1={p90Y} y2={p90Y} />
                  <line x1={cx - 5} x2={cx + 5} y1={p10Y} y2={p10Y} />
                </g>
              )}
              <text
                x={cx}
                y={h - 6}
                textAnchor="middle"
                fontSize="10"
                fill={isSel ? '#fbbf24' : 'rgba(148,163,184,0.9)'}
                className="font-mono-num"
              >
                {d.date.slice(5)}
              </text>
            </g>
          );
        })}

        {packLine && <path d={packLine} fill="none" stroke="#f8fafc" strokeWidth="2" strokeDasharray="4 3" />}
      </svg>

      {/* Clickable Day Rows */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2">
        {days.map((d, i) => {
          const isSel = i === selectedDayIdx;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => onSelectDayIdx(i)}
              className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                isSel
                  ? 'bg-[var(--accent)]/18 border-[var(--accent)]'
                  : 'border-[var(--border-subtle)] hover:bg-white/5'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-mono-num text-[var(--text-muted)]">
                <span>{d.date.slice(5)}</span>
                <span>{Math.round(d.snow_prob * 100)}%</span>
              </div>
              <div className="text-sm font-mono-num font-semibold text-sky-300 mt-0.5">
                +{fmt1(d.fresh_snow_cm)} cm
              </div>
              <div className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                {fmt0(d.t_min_c)}° / {fmt0(d.t_max_c)}°C
              </div>
              <div className="text-[10px] text-[var(--text-muted)] mt-1 truncate">
                {lang === 'ro' ? 'Strat' : 'Pack'} {fmt1(d.eod_snowpack_depth_cm)}cm · {lang === 'ro' ? 'Topire' : 'Melt'}{' '}
                {fmt1(d.daily_melt_cm)}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface MonthCastProps {
  monthData: ForecastPayload | null;
  selectedTown: string;
  onSelectTown: (town: string) => void;
  lang: Language;
  t: Translations;
}

export function MonthCastPanel({ monthData, selectedTown, onSelectTown, lang, t }: MonthCastProps) {
  const mo: MonthCastTown | undefined = monthData?.towns_month?.[selectedTown];
  const allMonth = monthData?.towns_month || {};

  const rankedTowns = useMemo(() => {
    return TOWN_ORDER.map((tk) => ({
      key: tk,
      label: getTownDisplayName(tk),
      snow: allMonth[tk]?.precip_snowfall?.projected_snow_cm ?? 0,
      clim: allMonth[tk]?.precip_snowfall?.clim_snow_cm ?? 0,
    }));
  }, [allMonth]);

  const maxBar = Math.max(10, ...rankedTowns.map((r) => Math.max(r.snow, r.clim)));

  if (!mo) {
    return (
      <div className="snow-card rounded-2xl p-4 text-xs text-[var(--text-muted)]">
        {t.charts.noMonthCast}
      </div>
    );
  }

  return (
    <div className="snow-card rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {getTownDisplayName(selectedTown)} · {t.modes.monthcast} ({mo.month_name} {mo.year})
          </h3>
          <p className="text-xs text-[var(--text-muted)]">
            {lang === 'ro' ? 'Amestec dinamic + Climatologie ERA5 1995–2022' : '5-Category Synoptic Blend vs. 1995–2022 ERA5 Baseline'}
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full text-xs font-mono-num bg-sky-500/15 border border-sky-400/30 text-sky-200">
          {mo.operational_notes.travel_risk} RISK
        </span>
      </div>

      {/* 5-Category Blend Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
        <div className="snow-card-elevated rounded-xl p-3 space-y-1">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            {lang === 'ro' ? 'Regim Termic' : 'Thermal Regime'}
          </div>
          <div className="text-base font-mono-num font-semibold">{fmt1(mo.thermal_regime.blended_mean_t_c)}°C</div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {lang === 'ro' ? 'Anomalie' : 'Anomaly'}: {mo.thermal_regime.anomaly_c >= 0 ? '+' : ''}
            {fmt1(mo.thermal_regime.anomaly_c)}°C
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {lang === 'ro' ? 'Zile îngheț' : 'Frost days'}: {mo.thermal_regime.expected_frost_days}
          </div>
        </div>

        <div className="snow-card-elevated rounded-xl p-3 space-y-1">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            {lang === 'ro' ? 'Precipitații & Ninsoare' : 'Precip & Snowfall'}
          </div>
          <div className="text-base font-mono-num font-semibold text-sky-300">
            {fmt1(mo.precip_snowfall.projected_snow_cm)} cm
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {fmt0(mo.precip_snowfall.snow_pct_of_normal)}{t.hero.pctNormal}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            SLR {fmt1(mo.precip_snowfall.mean_slr)}:1 · {mo.precip_snowfall.expected_snow_days}d
          </div>
        </div>

        <div className="snow-card-elevated rounded-xl p-3 space-y-1">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            {lang === 'ro' ? 'Strat Zăpadă & Topire' : 'Snowpack & Melt'}
          </div>
          <div className="text-base font-mono-num font-semibold">
            {fmt1(mo.snowpack_melt.projected_month_end_depth_cm)} cm
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">{mo.snowpack_melt.balance_status}</div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {lang === 'ro' ? 'Persistență' : 'Persistence'}: {fmt0(mo.snowpack_melt.persistence_index_pct)}%
          </div>
        </div>

        <div className="snow-card-elevated rounded-xl p-3 space-y-1">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            {lang === 'ro' ? 'Vânt & Contrast Orografic' : 'Wind & Orography'}
          </div>
          <div className="text-base font-mono-num font-semibold">
            {fmt1(mo.wind_orographic_contrast.mean_wind_ms)} m/s
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            P95: {fmt1(mo.wind_orographic_contrast.p95_wind_ms)} m/s
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {lang === 'ro' ? 'Amplif. orogr.' : 'Orographic'}: ×{fmt1(mo.wind_orographic_contrast.orographic_precip_multiplier)}
          </div>
        </div>

        <div className="snow-card-elevated rounded-xl p-3 space-y-1">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            {lang === 'ro' ? 'Note Operaționale' : 'Operational Notes'}
          </div>
          <div className="text-base font-mono-num font-semibold">
            {fmt0(mo.operational_notes.est_snow_load_kg_m2)} kg/m²
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {t.hero.freezingLevel}: {fmt0(mo.operational_notes.mean_freezing_level_m)} m
          </div>
          <div className="text-[11px] text-[var(--text-muted)] truncate">
            {mo.operational_notes.advisories[0] || '—'}
          </div>
        </div>
      </div>

      {/* All-37 Locations Bar Comparison vs ERA5 */}
      <div className="space-y-1.5">
        <div className="text-xs font-medium text-[var(--text-secondary)]">{t.charts.monthCompareTitle}</div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1 max-h-64 overflow-y-auto pr-1">
          {rankedTowns.map((item) => {
            const isSel = item.key === selectedTown;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectTown(item.key)}
                className={`flex items-center gap-2 text-left text-xs py-1 px-2 rounded-lg cursor-pointer transition-colors ${
                  isSel ? 'bg-[var(--accent)]/15 text-[var(--text-primary)]' : 'hover:bg-white/5 text-[var(--text-secondary)]'
                }`}
              >
                <span className="w-28 truncate">{item.label}</span>
                <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden relative">
                  <div
                    className="h-full bg-sky-400 rounded-full"
                    style={{ width: `${Math.min(100, (item.snow / maxBar) * 100)}%` }}
                  />
                </div>
                <span className="w-14 text-right font-mono-num text-[11px]">{fmt1(item.snow)}cm</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
