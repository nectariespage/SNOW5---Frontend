import { getTownDisplayName } from '../data/towns';
import type { Translations } from '../i18n/translations';
import type {
  EdgeCaseAlert,
  ForecastMode,
  Language,
  MeteorologySnapshot,
  TownFeedComparison,
} from '../types/weather';
import { compassDir, fmt0, fmt1, fmt2, translatePhaseVerdict } from '../utils/formatting';

interface TelemetryBentoProps {
  snapshot: MeteorologySnapshot;
  pressureHpa: number;
  windDirLabel: string;
  simpleMode: boolean;
  lang: Language;
  t: Translations;
  onPressureClick: () => void;
}

export function TelemetryBento({
  snapshot,
  pressureHpa,
  simpleMode,
  lang,
  t,
  onPressureClick,
}: TelemetryBentoProps) {
  return (
    <div className="snow-card rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            {simpleMode ? t.telemetry.kickerSimple : t.telemetry.kicker}
          </div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {simpleMode ? t.telemetry.titleSimple : t.telemetry.title}
          </h3>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div className="snow-card-elevated rounded-xl p-3">
          <div className="text-[11px] text-[var(--text-muted)]">
            {simpleMode ? t.hero.snowLineTemp : t.hero.wetBulb}
          </div>
          <div className="text-lg font-mono-num font-semibold text-sky-300 mt-0.5">
            {fmt1(snapshot.Tw)}°C
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            T: {fmt1(snapshot.T)}°C · RH {fmt0(snapshot.rh)}%
          </div>
        </div>

        <div className="snow-card-elevated rounded-xl p-3">
          <div className="text-[11px] text-[var(--text-muted)]">
            {lang === 'ro' ? 'Vânt & Direcție' : 'Wind & Direction'}
          </div>
          <div className="text-lg font-mono-num font-semibold mt-0.5">
            {Math.round(snapshot.windMs * 3.6)} km/h
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {fmt1(snapshot.windMs)} m/s · {compassDir(snapshot.windDir)} ({fmt0(snapshot.windDir)}°)
          </div>
        </div>

        <div className="snow-card-elevated rounded-xl p-3">
          <div className="text-[11px] text-[var(--text-muted)]">
            {simpleMode ? t.hero.localTempAdj : t.hero.cressmanNudge}
          </div>
          <div
            className={`text-lg font-mono-num font-semibold mt-0.5 ${
              snapshot.nudge <= -0.8 ? 'text-sky-300' : snapshot.nudge >= 0.8 ? 'text-amber-300' : ''
            }`}
          >
            {snapshot.nudge >= 0 ? '+' : ''}
            {fmt2(snapshot.nudge)}°C
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {lang === 'ro' ? 'Corecție stații ANM' : 'Live station assimilation'}
          </div>
        </div>

        <div className="snow-card-elevated rounded-xl p-3">
          <div className="text-[11px] text-[var(--text-muted)]">
            {lang === 'ro' ? 'Strat Zăpadă & Răcire' : 'Snowpack & Cloud'}
          </div>
          <div className="text-lg font-mono-num font-semibold text-slate-100 mt-0.5">
            {fmt1(snapshot.packDepth)} cm
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {lang === 'ro' ? 'Nori joși' : 'Low cloud'}: {fmt0(snapshot.cloudLow)}%
          </div>
        </div>

        <div className="snow-card-elevated rounded-xl p-3">
          <div className="text-[11px] text-[var(--text-muted)]">
            {lang === 'ro' ? 'Radiație & Precip.' : 'Solar & Rate'}
          </div>
          <div className="text-lg font-mono-num font-semibold mt-0.5">{fmt0(snapshot.solar)} W/m²</div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {snapshot.snowRate > 0.03
              ? `${fmt1(snapshot.snowRate)} cm/h`
              : snapshot.rainRate > 0.03
                ? `${fmt1(snapshot.rainRate)} mm/h`
                : lang === 'ro'
                  ? 'Uscat'
                  : 'Dry'}
          </div>
        </div>

        <button
          type="button"
          onClick={onPressureClick}
          title={lang === 'ro' ? 'Presiune atmosferică' : 'Surface pressure'}
          className="snow-card-elevated rounded-xl p-3 text-left cursor-pointer hover:border-[var(--accent)]/60 transition-colors"
        >
          <div className="text-[11px] text-[var(--text-muted)]">
            {lang === 'ro' ? 'Presiune Sol' : 'Surface Pressure'}
          </div>
          <div className="text-lg font-mono-num font-semibold text-amber-200 mt-0.5">
            {fmt1(pressureHpa)} hPa
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {lang === 'ro' ? 'Barometru local' : 'Station barograph'}
          </div>
        </button>
      </div>
    </div>
  );
}

interface EdgeCasePanelProps {
  poeticSummary: string;
  narrative: string;
  alerts: EdgeCaseAlert[];
  simpleMode: boolean;
  t: Translations;
}

export function EdgeCaseReportPanel({
  poeticSummary,
  narrative,
  alerts,
  simpleMode,
  t,
}: EdgeCasePanelProps) {
  const badgeColor = (lvl: EdgeCaseAlert['level']) => {
    if (lvl === 'danger') return 'bg-rose-500/20 text-rose-200 border-rose-400/35';
    if (lvl === 'warn') return 'bg-amber-500/20 text-amber-200 border-amber-400/35';
    if (lvl === 'ok') return 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35';
    return 'bg-sky-500/20 text-sky-200 border-sky-400/35';
  };

  return (
    <div className="snow-card rounded-2xl p-4 space-y-3">
      <div>
        <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
          {simpleMode ? t.reports.kickerSimple : t.reports.kicker}
        </div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {simpleMode ? t.reports.titleSimple : t.reports.title}
        </h3>
      </div>

      <div className="snow-card-elevated rounded-xl p-3.5 space-y-1.5">
        <p className="font-editorial text-lg italic text-amber-100 leading-snug">{poeticSummary}</p>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{narrative}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {alerts.map((al, i) => (
          <div key={`${al.title}-${i}`} className="snow-card-elevated rounded-xl p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">{al.title}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono-num border shrink-0 ${badgeColor(al.level)}`}>
                {al.tag}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{al.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

interface MultiFeedTableProps {
  selectedTown: string;
  feedTown?: TownFeedComparison;
  mode: ForecastMode;
  simpleMode: boolean;
  lang: Language;
  t: Translations;
}

export function MultiFeedConsensusPanel({
  selectedTown,
  feedTown,
  simpleMode,
  lang,
  t,
}: MultiFeedTableProps) {
  const nwp = feedTown?.nwp || {};
  const modelKeys = [
    { key: 'ecmwf_ifs', label: 'ECMWF IFS 0.25°' },
    { key: 'icon_eu', label: 'DWD ICON-EU 7km' },
    { key: 'icon_seamless', label: 'DWD ICON Seamless' },
    { key: 'gfs_seamless', label: 'NOAA GFS Seamless' },
  ];

  return (
    <div className="snow-card rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            {simpleMode ? t.feeds.kickerSimple : t.feeds.kicker}
          </div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {getTownDisplayName(selectedTown)} · {simpleMode ? t.feeds.titleSimple : t.feeds.title}
          </h3>
        </div>
        {feedTown?.divergence && (
          <span className="text-xs font-mono-num px-2.5 py-1 rounded-full bg-slate-800/80 border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            ΔT {fmt1(feedTown.divergence.t_spread_c)}°C · ΔP {fmt1(feedTown.divergence.prcp_spread_mm)} mm
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
              <th className="py-2 pr-3 font-medium">{simpleMode ? t.feeds.colModelSimple : t.feeds.colModel}</th>
              <th className="py-2 px-2 font-medium">{simpleMode ? t.feeds.colTempSimple : t.feeds.colTemp}</th>
              <th className="py-2 px-2 font-medium">{simpleMode ? t.feeds.colTwSimple : t.feeds.colTw}</th>
              <th className="py-2 px-2 font-medium">{simpleMode ? t.feeds.colPrcpSimple : t.feeds.colPrcp}</th>
              <th className="py-2 px-2 font-medium">{t.feeds.colSnow}</th>
              <th className="py-2 pl-2 font-medium">{simpleMode ? t.feeds.colPhaseSimple : t.feeds.colPhase}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {feedTown?.anm_live && (
              <tr className="text-[var(--text-primary)]">
                <td className="py-2 pr-3 font-medium">
                  {t.feeds.anmStation}{' '}
                  <span className="text-[11px] text-[var(--text-muted)]">
                    ({feedTown.anm_live.station_name})
                  </span>
                </td>
                <td className="py-2 px-2 font-mono-num">{fmt1(feedTown.anm_live.elev_adj_temp_c)}°C</td>
                <td className="py-2 px-2 font-mono-num">{fmt1(feedTown.anm_live.obs_tw_c)}°C</td>
                <td className="py-2 px-2 font-mono-num">—</td>
                <td className="py-2 px-2 font-mono-num">
                  Nudge {fmt1(feedTown.anm_live.cold_pool_nudge_c)}°C
                </td>
                <td className="py-2 pl-2 text-amber-300">{t.feeds.nearestStation}</td>
              </tr>
            )}

            {modelKeys.map(({ key, label }) => {
              const e = nwp[key];
              if (!e || !e.available) return null;
              return (
                <tr key={key} className="text-[var(--text-secondary)]">
                  <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{label}</td>
                  <td className="py-2 px-2 font-mono-num">
                    {fmt1(e.t_min_c)}° / {fmt1(e.t_max_c)}°
                  </td>
                  <td className="py-2 px-2 font-mono-num">{fmt1(e.tw_mean_c)}°C</td>
                  <td className="py-2 px-2 font-mono-num">{fmt1(e.prcp_24h_mm)} mm</td>
                  <td className="py-2 px-2 font-mono-num text-sky-300">{fmt1(e.implied_snow_cm)} cm</td>
                  <td className="py-2 pl-2">{translatePhaseVerdict(e.phase_verdict, lang)}</td>
                </tr>
              );
            })}

            {feedTown?.era5_baseline && (
              <tr className="text-[var(--text-muted)]">
                <td className="py-2 pr-3 font-medium">{simpleMode ? t.feeds.historicalAvg : t.feeds.era5Baseline}</td>
                <td className="py-2 px-2 font-mono-num">{fmt1(feedTown.era5_baseline.t_mean_c)}°C</td>
                <td className="py-2 px-2 font-mono-num">{fmt1(feedTown.era5_baseline.tw_mean_c)}°C</td>
                <td className="py-2 px-2 font-mono-num">{fmt1(feedTown.era5_baseline.prcp_24h_mm)} mm</td>
                <td className="py-2 px-2 font-mono-num">{fmt1(feedTown.era5_baseline.snow_24h_cm)} cm</td>
                <td className="py-2 pl-2">{t.feeds.historicalTag}</td>
              </tr>
            )}

            {feedTown?.v5_moe && (
              <tr className="bg-[var(--accent)]/10 text-[var(--text-primary)] font-medium">
                <td className="py-2 pr-3">{simpleMode ? t.feeds.carpathianAi : t.feeds.snow5Moe}</td>
                <td className="py-2 px-2 font-mono-num">{fmt1(feedTown.v5_moe.t_mean_c)}°C</td>
                <td className="py-2 px-2 font-mono-num">{fmt1(feedTown.v5_moe.tw_mean_c)}°C</td>
                <td className="py-2 px-2 font-mono-num">
                  {Math.round(feedTown.v5_moe.snow_prob * 100)}% {lang === 'ro' ? 'șansă' : 'prob'}
                </td>
                <td className="py-2 px-2 font-mono-num text-sky-300">
                  {fmt1(feedTown.v5_moe.pred_snow_24h_cm)} cm (Q85 {fmt1(feedTown.v5_moe.q85_upper_cm)})
                </td>
                <td className="py-2 pl-2 text-amber-300">
                  {feedTown.v5_moe.alert
                    ? t.feeds.snowPhase
                    : feedTown.v5_moe.tw_mean_c <= 1.1
                      ? t.feeds.mixedPhase
                      : t.feeds.rainPhase}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
