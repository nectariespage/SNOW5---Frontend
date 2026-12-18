import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BookOpen,
  Compass,
  Database,
  Eye,
  Flame,
  Maximize2,
  Minimize2,
  Mountain,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BakedLandmark } from './data/generatedMapData';
import { DEFAULT_TOWN_META, TOWN_ORDER, getTownDisplayName, getTownTerrainLabel } from './data/towns';
import { I18N, detectInitialLanguage } from './i18n/translations';
import { usePWAInstall } from './hooks/usePWAInstall';
import type {
  CacheEntryMeta,
  FeedStatus,
  ForecastMode,
  ForecastPayload,
  Language,
  MinuteCastStep,
  PushPreferences,
  SpatialGridData,
  TerrainLayerMode,
  TimelineFrame,
  TownFeedComparison,
} from './types/weather';
import { apiFetchJson, fetchKvCacheStatus } from './utils/apiClient';
import { fmt0, fmt1, fmt2, formatBucharestParts, getDefaultNowHourIdx } from './utils/formatting';
import {
  DEFAULT_PUSH_PREFS,
  idbClearArchive,
  idbDeleteArchiveEntry,
  idbGetArchive,
  idbLoadForecastBundle,
  idbLoadGrid,
  idbLoadPushPrefs,
  idbPutArchiveEntry,
  idbSaveForecastBundle,
  idbSaveGrid,
  idbSavePushPrefs,
} from './utils/indexedDbCache';
import { buildDerivedTimelineFrame, buildOfflinePreviewBundle } from './utils/previewGenerator';
import {
  buildEdgeCaseAlertsAndReport,
  getCurrentMeteorologySnapshot,
  getMinuteCastStatsForTown,
  getPoeticSummary,
  resolveWeatherTheme,
} from './utils/weatherLogic';
import { CarpathianScene, type CameraActionRequest } from './scene/CarpathianScene';
import { clearWorldDetailCache, getActiveDetailGen, saveActiveDetailGen } from './db/worldDetailCache';
import { DayWeekCastPanel, MinuteCastPanel, MonthCastPanel } from './components/ForecastCharts';
import { EdgeCaseReportPanel, MultiFeedConsensusPanel, TelemetryBento } from './components/TelemetryAndFeeds';
import {
  BarographeModal,
  CacheArchiveDrawer,
  DiagnosticsLogsDrawer,
  FieldGuideModal,
  PushAndPwaModal,
} from './components/DrawersAndModals';

interface ToastState {
  title: string;
  body: string;
}

function playAlpineChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t0 = ctx.currentTime + i * 0.11;
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.exponentialRampToValueAtTime(0.08, t0 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.6);
    });
  } catch {}
}

export default function App() {
  const initialPreview = useMemo(() => buildOfflinePreviewBundle(), []);

  const [lang, setLang] = useState<Language>(() => detectInitialLanguage());
  const t = I18N[lang];
  const pwaState = usePWAInstall();

  const [mode, setMode] = useState<ForecastMode>('minutecast');
  const [stepHours, setStepHours] = useState<MinuteCastStep>(72);
  const [simpleMode, setSimpleMode] = useState(false);

  const [selectedTown, setSelectedTown] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qTown = params.get('town');
      if (qTown && DEFAULT_TOWN_META[qTown]) return qTown;
    } catch {}
    return TOWN_ORDER[Math.floor(Math.random() * TOWN_ORDER.length)] || 'Sinaia Oras';
  });
  const [townQuery, setTownQuery] = useState('');

  const [dataByMode, setDataByMode] = useState<Record<ForecastMode, ForecastPayload | null>>({
    minutecast: initialPreview.minutecast,
    daycast: initialPreview.daycast,
    weekcast: initialPreview.weekcast,
    monthcast: initialPreview.monthcast,
  });
  const [feedsData, setFeedsData] = useState<{
    generated_utc?: string;
    feed_status?: FeedStatus;
    towns?: Record<string, TownFeedComparison>;
  } | null>(initialPreview.feeds);
  const [gridData, setGridData] = useState<SpatialGridData | null>(initialPreview.grid);

  const [connected, setConnected] = useState(false);
  const [kvOrigin, setKvOrigin] = useState<'live' | 'cache' | 'offline'>('offline');
  const [archiveEntries, setArchiveEntries] = useState<CacheEntryMeta[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [runningEngine, setRunningEngine] = useState(false);
  const [refreshingFeeds, setRefreshingFeeds] = useState(false);

  // Scrubber & Interactive Chart Sync
  const [selectedDateKey, setSelectedDateKey] = useState<string>('all');
  const [hoveredHourIdx, setHoveredHourIdx] = useState<number>(() =>
    getDefaultNowHourIdx(initialPreview.minutecast.towns?.[selectedTown]?.hourly || initialPreview.minutecast.towns?.['Sinaia Oras']?.hourly || [])
  );
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(0);
  const [playing, setPlaying] = useState(false);

  // 3D Map State
  const [terrainLayer, setTerrainLayer] = useState<TerrainLayerMode>('precip');
  const [showContours, setShowContours] = useState(true);
  const [fullscreen3D, setFullscreen3D] = useState(false);
  const [cameraAction, setCameraAction] = useState<CameraActionRequest | null>(null);
  const [lodLabel, setLodLabel] = useState<'macro' | 'mid' | 'close'>('macro');
  const [catSpotted, setCatSpotted] = useState(false);
  const [detailGen, setDetailGen] = useState<number>(1);
  const [activeLandmark, setActiveLandmark] = useState<BakedLandmark | null>(null);

  // Drawers & Modals
  const [cacheOpen, setCacheOpen] = useState(false);
  const [diagOpen, setDiagOpen] = useState(false);
  const [pushOpen, setPushOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [baroOpen, setBaroOpen] = useState(false);
  const [pushPrefs, setPushPrefs] = useState<PushPreferences>(DEFAULT_PUSH_PREFS);

  // Easter Eggs & Toasts
  const [chaletMode, setChaletMode] = useState(false);
  const [carnetMode, setCarnetMode] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const elevClickRef = useRef({ count: 0, lastAt: 0 });
  const pressClickRef = useRef({ count: 0, lastAt: 0 });

  // Mobile sheet filter
  const [mobileSection, setMobileSection] = useState<'all' | 'charts' | 'telemetry' | 'feeds'>('all');

  const showToast = useCallback((title: string, body: string) => {
    setToast({ title, body });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5500);
  }, []);

  const switchLang = (next: Language) => {
    setLang(next);
    try {
      localStorage.setItem('snow5_lang_v1', next);
    } catch {}
  };

  // Boot Hydrate: IndexedDB -> KV / Live API
  useEffect(() => {
    let active = true;
    (async () => {
      const [savedPrefs, savedBundle, savedGrid, savedArch, savedGen] = await Promise.all([
        idbLoadPushPrefs(),
        idbLoadForecastBundle(),
        idbLoadGrid(),
        idbGetArchive(),
        getActiveDetailGen(),
      ]);
      if (!active) return;
      setDetailGen(savedGen);
      setPushPrefs(savedPrefs);
      if (savedArch.length) setArchiveEntries(savedArch);
      if (savedBundle && (savedBundle.minutecast || savedBundle.daycast)) {
        setDataByMode((prev) => ({
          minutecast: savedBundle.minutecast || prev.minutecast,
          daycast: savedBundle.daycast || prev.daycast,
          weekcast: savedBundle.weekcast || prev.weekcast,
          monthcast: savedBundle.monthcast || prev.monthcast,
        }));
      }
      if (savedGrid) setGridData(savedGrid);

      // Probe backend / Cloudflare KV
      const kv = await fetchKvCacheStatus();
      if (!active) return;
      setKvOrigin(kv.origin);
      setConnected(kv.origin === 'live');
      if (kv.entries && kv.entries.length > 0) {
        setArchiveEntries((prev) => {
          const byId = new Map(prev.map((p) => [p.id, p]));
          kv.entries!.forEach((e) => byId.set(e.id, e));
          return Array.from(byId.values());
        });
      }

      if (kv.origin !== 'offline') {
        try {
          const [mc, dc, wc, mo, feeds, grid] = await Promise.all([
            apiFetchJson<ForecastPayload>(`/api/forecast?mode=minutecast&step_hours=${stepHours}`, { timeoutMs: 4500 }).catch(() => null),
            apiFetchJson<ForecastPayload>('/api/forecast?mode=daycast', { timeoutMs: 4500 }).catch(() => null),
            apiFetchJson<ForecastPayload>('/api/forecast?mode=weekcast', { timeoutMs: 4500 }).catch(() => null),
            apiFetchJson<ForecastPayload>('/api/forecast?mode=monthcast', { timeoutMs: 4500 }).catch(() => null),
            apiFetchJson<{ feed_status?: FeedStatus; towns?: Record<string, TownFeedComparison> }>('/api/feeds', { timeoutMs: 4500 }).catch(() => null),
            apiFetchJson<SpatialGridData>('/api/grid?day=0', { timeoutMs: 4500 }).catch(() => null),
          ]);
          if (!active) return;
          const nextBundle = {
            minutecast: mc || savedBundle?.minutecast || initialPreview.minutecast,
            daycast: dc || savedBundle?.daycast || initialPreview.daycast,
            weekcast: wc || savedBundle?.weekcast || initialPreview.weekcast,
            monthcast: mo || savedBundle?.monthcast || initialPreview.monthcast,
          };
          setDataByMode(nextBundle);
          if (feeds?.towns) setFeedsData(feeds);
          if (grid?.elev_m) {
            setGridData(grid);
            await idbSaveGrid(grid);
          }
          await idbSaveForecastBundle(nextBundle);

          if (mc) {
            const meta: CacheEntryMeta = {
              id: `kv-mc-${mc.generated_utc || Date.now()}`,
              origin: kv.origin === 'live' ? 'disk' : 'kv',
              generated_utc: mc.generated_utc || new Date().toISOString(),
              mode: 'minutecast',
              step_hours: mc.step_hours || stepHours,
              source: mc.source,
              anm_stations_assimilated: mc.anm_stations_assimilated,
              payload: mc,
            };
            await idbPutArchiveEntry(meta);
            setArchiveEntries((prev) => [meta, ...prev.filter((p) => p.id !== meta.id)].slice(0, 32));
          }
        } catch {}
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Re-fetch MinuteCast when stepHours changes while online/KV
  useEffect(() => {
    if (kvOrigin === 'offline') return;
    apiFetchJson<ForecastPayload>(`/api/forecast?mode=minutecast&step_hours=${stepHours}`, { timeoutMs: 4000 })
      .then((mc) => {
        if (mc?.towns) {
          setDataByMode((prev) => ({ ...prev, minutecast: mc }));
        }
      })
      .catch(() => {});
  }, [stepHours, kvOrigin]);

  // Playback Scrubber Loop
  useEffect(() => {
    if (!playing) return;
    const interval = window.setInterval(() => {
      if (mode === 'minutecast') {
        const len = Math.min(stepHours, dataByMode.minutecast?.towns?.[selectedTown]?.hourly?.length || 24);
        setHoveredHourIdx((prev) => (prev + 1) % Math.max(1, len));
      } else if (mode === 'daycast' || mode === 'weekcast') {
        const len = dataByMode[mode]?.towns_daily?.[selectedTown]?.length || 7;
        setSelectedDayIdx((prev) => (prev + 1) % Math.max(1, len));
      }
    }, 850);
    return () => window.clearInterval(interval);
  }, [playing, mode, stepHours, selectedTown, dataByMode]);

  // Keyboard Easter Eggs: "chalet" and Konami Code
  useEffect(() => {
    let typedBuffer = '';
    const konamiSeq = [
      'ArrowUp',
      'ArrowUp',
      'ArrowDown',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'ArrowLeft',
      'ArrowRight',
      'b',
      'a',
    ];
    let konamiIdx = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const keyLower = e.key.toLowerCase();
      typedBuffer = (typedBuffer + keyLower).slice(-12);
      if (typedBuffer.endsWith('chalet')) {
        typedBuffer = '';
        setChaletMode((prev) => {
          const next = !prev;
          showToast(
            next ? t.easterEggs.chaletOnTitle : t.easterEggs.chaletOffTitle,
            next ? t.easterEggs.chaletOnBody : t.easterEggs.chaletOffBody
          );
          return next;
        });
      }

      if (e.key === konamiSeq[konamiIdx] || keyLower === konamiSeq[konamiIdx]) {
        konamiIdx++;
        if (konamiIdx === konamiSeq.length) {
          konamiIdx = 0;
          setChaletMode((prev) => {
            const next = !prev;
            showToast(
              next ? t.easterEggs.chaletOnTitle : t.easterEggs.chaletOffTitle,
              next ? t.easterEggs.chaletOnBody : t.easterEggs.chaletOffBody
            );
            return next;
          });
        }
      } else {
        konamiIdx = 0;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showToast, t]);

  // Computed Meteorological Telemetry & Derived 3D Spatial Grid Frame
  const snapshot = useMemo(
    () =>
      getCurrentMeteorologySnapshot({
        mode,
        stepHours,
        selectedTown,
        hoveredHourIdx,
        selectedDayIdx,
        dataByMode,
      }),
    [mode, stepHours, selectedTown, hoveredHourIdx, selectedDayIdx, dataByMode]
  );

  const weatherTheme = useMemo(
    () => resolveWeatherTheme(snapshot, dataByMode.minutecast?.inversions),
    [snapshot, dataByMode.minutecast?.inversions]
  );

  const poeticSummary = useMemo(
    () => getPoeticSummary(snapshot, lang, simpleMode),
    [snapshot, lang, simpleMode]
  );

  const { alerts, narrative } = useMemo(
    () =>
      buildEdgeCaseAlertsAndReport({
        lang,
        simpleMode,
        mode,
        stepHours,
        selectedTown,
        connected,
        dataByMode,
        feeds: feedsData,
        gridIsStale: gridData?.is_stale,
        gridAgeHours: gridData?.grid_age_hours,
        gridMode: gridData?.grid_mode,
      }),
    [lang, simpleMode, mode, stepHours, selectedTown, connected, dataByMode, feedsData, gridData]
  );

  const derivedTimelineFrame = useMemo<TimelineFrame | null>(() => {
    const horizon = mode === 'minutecast' ? 'hourly' : 'daily';
    const idx = horizon === 'hourly' ? hoveredHourIdx : selectedDayIdx;
    return buildDerivedTimelineFrame(horizon, idx, gridData, dataByMode.minutecast, dataByMode.daycast);
  }, [mode, hoveredHourIdx, selectedDayIdx, gridData, dataByMode]);

  const townSnowByKey = useMemo(() => {
    const map: Record<string, number> = {};
    for (const tk of TOWN_ORDER) {
      if (mode === 'minutecast') {
        const st = getMinuteCastStatsForTown(dataByMode.minutecast, tk, stepHours);
        map[tk] = stepHours <= 24 ? st?.snow24 ?? 0 : st?.snowTotal ?? 0;
      } else if (mode === 'monthcast') {
        map[tk] = dataByMode.monthcast?.towns_month?.[tk]?.precip_snowfall?.projected_snow_cm ?? 0;
      } else {
        const dList = dataByMode[mode]?.towns_daily?.[tk] || [];
        map[tk] = dList[selectedDayIdx]?.fresh_snow_cm ?? dList[0]?.fresh_snow_cm ?? 0;
      }
    }
    return map;
  }, [mode, stepHours, selectedDayIdx, dataByMode]);

  const filteredTownKeys = useMemo(() => {
    const q = townQuery.trim().toLowerCase();
    if (!q) return TOWN_ORDER;
    return TOWN_ORDER.filter((tk) => {
      const disp = getTownDisplayName(tk).toLowerCase();
      return tk.toLowerCase().includes(q) || disp.includes(q);
    });
  }, [townQuery]);

  const activeTownMeta = DEFAULT_TOWN_META[selectedTown];
  const mcStats = getMinuteCastStatsForTown(dataByMode.minutecast, selectedTown, stepHours);
  const activeMcHourly = dataByMode.minutecast?.towns?.[selectedTown]?.hourly || [];
  const activeHourPoint = activeMcHourly.find((h) => h.hour_index === hoveredHourIdx) || activeMcHourly[0];
  const activeDailyList = (mode === 'weekcast' ? dataByMode.weekcast : dataByMode.daycast)?.towns_daily?.[selectedTown] || [];
  const activeDayPoint = activeDailyList[selectedDayIdx] || activeDailyList[0];

  const activeTimeUtc =
    mode === 'minutecast' ? activeHourPoint?.time_utc : activeDayPoint?.date ? `${activeDayPoint.date}T12:00:00Z` : undefined;
  const activeTimeParts = activeHourPoint?.time_utc ? formatBucharestParts(activeHourPoint.time_utc) : null;

  const focusTownOnMap = (tk: string) => {
    setSelectedTown(tk);
    setCameraAction({
      type: tk === 'Starchiojd' ? 'starchiojd' : 'town',
      townKey: tk,
      nonce: Date.now(),
    });
  };

  const handleRefreshFeeds = async () => {
    setRefreshingFeeds(true);
    try {
      const res = await apiFetchJson<{ feed_status?: FeedStatus; towns?: Record<string, TownFeedComparison> }>(
        '/api/feeds?refresh=1',
        { timeoutMs: 5000 }
      );
      if (res?.towns) {
        setFeedsData(res);
        showToast(t.actions.refreshFeeds, lang === 'ro' ? 'Sursele meteo au fost actualizate.' : 'Live weather feeds refreshed.');
      }
    } catch {
      showToast(t.actions.refreshFeeds, t.status.offlinePreview);
    } finally {
      setRefreshingFeeds(false);
    }
  };

  const handleRunEngine = async () => {
    if (!connected) return;
    setRunningEngine(true);
    try {
      await apiFetchJson('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, step_hours: stepHours }),
        timeoutMs: 12000,
      });
      showToast(t.actions.runEngine, lang === 'ro' ? 'Rulare finalizată!' : 'Homelab MoE engine run completed.');
    } catch {
      showToast(t.actions.runEngine, lang === 'ro' ? 'Serverul din homelab este indisponibil.' : 'Homelab backend unreachable.');
    } finally {
      setRunningEngine(false);
    }
  };

  const handleElevationClick = () => {
    const now = Date.now();
    if (now - elevClickRef.current.lastAt < 900) {
      elevClickRef.current.count += 1;
    } else {
      elevClickRef.current.count = 1;
    }
    elevClickRef.current.lastAt = now;
    if (elevClickRef.current.count >= 3) {
      elevClickRef.current.count = 0;
      playAlpineChime();
      const omu = dataByMode.minutecast?.towns?.['Vf. Omu'];
      showToast(
        t.easterEggs.omuTitle,
        lang === 'ro'
          ? `Vf. Omu (2.504 m): T medie 24h ${fmt1(omu?.t_mean_24h_c)}°C · Strat ${fmt1(omu?.eod_snowpack_depth_cm)} cm.`
          : `Vf. Omu (2,504 m): 24h mean ${fmt1(omu?.t_mean_24h_c)}°C · Snowpack ${fmt1(omu?.eod_snowpack_depth_cm)} cm.`
      );
    }
  };

  const handlePressureClick = () => {
    const now = Date.now();
    if (now - pressClickRef.current.lastAt < 900) {
      pressClickRef.current.count += 1;
    } else {
      pressClickRef.current.count = 1;
    }
    pressClickRef.current.lastAt = now;
    if (pressClickRef.current.count >= 5) {
      pressClickRef.current.count = 0;
      setBaroOpen(true);
    }
  };

  // KPI Card Values
  const heroSnowVal =
    mode === 'minutecast'
      ? stepHours <= 24
        ? mcStats?.snow24 ?? 0
        : mcStats?.snowTotal ?? 0
      : mode === 'monthcast'
        ? dataByMode.monthcast?.towns_month?.[selectedTown]?.precip_snowfall?.projected_snow_cm ?? 0
        : activeDailyList.reduce((acc, d) => acc + d.fresh_snow_cm, 0);

  const heroQ85Val =
    mode === 'minutecast'
      ? stepHours <= 24
        ? mcStats?.q85_24 ?? 0
        : mcStats?.q85Total ?? 0
      : activeDailyList.reduce((acc, d) => acc + (d.snow_p90_cm || d.fresh_snow_cm), 0);

  const freezingLevelM =
    activeDayPoint?.freezing_level_m ??
    Math.round(Math.max(0, activeTownMeta.elev_m + Math.max(0, snapshot.Tw) / 0.0065));

  return (
    <div
      className="min-h-screen flex flex-col"
      data-weather-theme={weatherTheme}
      data-chalet={chaletMode ? 'true' : 'false'}
      data-carnet={carnetMode ? 'true' : 'false'}
    >
      {/* Top Observatory Command Dock */}
      <header className="relative z-30 snow-card border-b border-[var(--border-subtle)] px-3 sm:px-5 py-2.5">
        <div className="max-w-[1920px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          {/* Brand + Live/KV Status */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-400 to-blue-700 flex items-center justify-center shadow-sm shrink-0">
              <Mountain className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-editorial text-xl font-bold tracking-tight leading-none">
                  Snow5 Next-Gen
                </span>
                <span
                  data-testid="connection-badge"
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono-num uppercase tracking-wide whitespace-nowrap shrink-0 border ${
                    connected
                      ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/35'
                      : kvOrigin === 'cache'
                        ? 'bg-amber-500/15 text-amber-200 border-amber-400/35'
                        : 'bg-sky-500/15 text-sky-200 border-sky-400/35'
                  }`}
                >
                  {connected ? t.status.livePc : kvOrigin === 'cache' ? t.status.kvCache : t.status.offlinePreview}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] truncate">{t.brandTagline}</p>
            </div>
          </div>

          {/* Horizon Tabs & MinuteCast Window */}
          <nav className="flex flex-wrap items-center gap-1.5" aria-label="Forecast horizons">
            {(['minutecast', 'daycast', 'weekcast', 'monthcast'] as ForecastMode[]).map((mKey) => {
              const active = mode === mKey;
              return (
                <button
                  key={mKey}
                  type="button"
                  onClick={() => setMode(mKey)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent font-semibold'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5'
                  }`}
                >
                  {simpleMode ? t.modesSimple[mKey] : t.modes[mKey]}
                </button>
              );
            })}

            {mode === 'minutecast' && (
              <div className="flex items-center gap-1 ml-1 pl-2 border-l border-[var(--border-subtle)]">
                {([24, 72, 336] as MinuteCastStep[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStepHours(st)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono-num whitespace-nowrap shrink-0 cursor-pointer ${
                      stepHours === st
                        ? 'bg-amber-400/20 text-amber-200 border border-amber-400/45 font-semibold'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {st === 336 ? '14d' : `${st}h`}
                  </button>
                ))}
              </div>
            )}
          </nav>

          {/* Utility Actions: EN|RO, Simple Mode, Cache, Diagnostics, Alerts & PWA, Guide */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex rounded-lg border border-[var(--border-subtle)] overflow-hidden text-[11px] font-mono-num shrink-0">
              <button
                type="button"
                onClick={() => switchLang('en')}
                className={`px-2 py-1 cursor-pointer whitespace-nowrap ${
                  lang === 'en' ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold' : 'text-[var(--text-secondary)]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => switchLang('ro')}
                className={`px-2 py-1 cursor-pointer whitespace-nowrap ${
                  lang === 'ro' ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-bold' : 'text-[var(--text-secondary)]'
                }`}
              >
                RO
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSimpleMode((s) => !s)}
              className={`px-2.5 py-1.5 rounded-lg text-xs border whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
                simpleMode
                  ? 'bg-amber-400/20 text-amber-200 border-amber-400/45 font-semibold'
                  : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              {simpleMode ? t.actions.simpleOn : t.actions.simpleOff}
            </button>

            <button
              type="button"
              onClick={() => setCacheOpen(true)}
              className="px-2.5 py-1.5 rounded-lg text-xs border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
            >
              <Database className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.actions.jsonCache}</span>
            </button>

            <button
              type="button"
              onClick={() => setDiagOpen(true)}
              className="px-2.5 py-1.5 rounded-lg text-xs border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{t.actions.diagnostics}</span>
            </button>

            <button
              type="button"
              onClick={() => setPushOpen(true)}
              className="px-2.5 py-1.5 rounded-lg text-xs border border-amber-400/35 bg-amber-400/12 text-amber-200 hover:bg-amber-400/20 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{t.actions.alertsPwa}</span>
            </button>

            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5 shrink-0 cursor-pointer"
              aria-label={t.actions.fieldGuide}
              title={t.actions.fieldGuide}
            >
              <BookOpen className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* 37-Location Horizontal Carpathian Rail */}
        <div className="max-w-[1920px] mx-auto mt-2 flex items-center gap-2">
          <input
            type="search"
            value={townQuery}
            onChange={(e) => setTownQuery(e.target.value)}
            placeholder={lang === 'ro' ? 'Caută (37)...' : 'Filter 37 towns...'}
            aria-label="Filter 37 towns"
            className="w-28 sm:w-36 px-2.5 py-1 rounded-lg bg-slate-900/60 border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent)] shrink-0"
          />
          <div className="flex-1 flex items-center gap-1.5 overflow-x-auto pb-0.5" data-testid="town-selector-rail">
            {filteredTownKeys.map((tk) => {
              const m = DEFAULT_TOWN_META[tk];
              const isSel = tk === selectedTown;
              return (
                <button
                  key={tk}
                  type="button"
                  onClick={() => focusTownOnMap(tk)}
                  className={`px-2.5 py-1 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                    isSel
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent font-semibold'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5'
                  }`}
                >
                  <span>{m.displayName}</span>
                  <span className={`ml-1 font-mono-num text-[10px] ${isSel ? 'opacity-80' : 'text-[var(--text-muted)]'}`}>
                    {m.elev_m}m
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Responsive Observatory Workspace */}
      <main className="flex-1 max-w-[1920px] w-full mx-auto p-3 sm:p-5 space-y-4">
        {/* Selected Locality Editorial Hero Strip */}
        <section className="snow-card rounded-2xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-5 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span>{activeTownMeta.county}</span>
              <span>·</span>
              <span>{getTownTerrainLabel(selectedTown, lang, activeTownMeta.terrain_class)}</span>
              <button
                type="button"
                onClick={handleElevationClick}
                className="px-2 py-0.5 rounded-full bg-slate-800/80 border border-[var(--border-subtle)] font-mono-num text-[11px] text-sky-200 cursor-pointer"
                title={lang === 'ro' ? 'Altitudine stație' : 'Locality elevation'}
              >
                {activeTownMeta.elev_m} m
              </button>
            </div>
            <h1 className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight leading-none">
              {getTownDisplayName(selectedTown)}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] italic font-editorial">
              {poeticSummary}
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="snow-card-elevated rounded-xl p-3">
              <div className="text-[11px] text-[var(--text-muted)]">
                {simpleMode ? t.hero.expectedSnow : t.hero.projectedSnow}
              </div>
              <div className="text-xl font-mono-num font-bold text-sky-300">{fmt1(heroSnowVal)} cm</div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                {simpleMode ? t.hero.highEndMax : t.hero.q85Upside}: {fmt1(heroQ85Val)} cm
              </div>
            </div>

            <div className="snow-card-elevated rounded-xl p-3">
              <div className="text-[11px] text-[var(--text-muted)]">
                {simpleMode ? t.hero.chanceOfSnow : t.hero.probAndAlert}
              </div>
              <div className="text-xl font-mono-num font-bold">{Math.round(snapshot.snowProb * 100)}%</div>
              <div className="text-[11px] text-amber-200 truncate">
                {mcStats?.alert
                  ? simpleMode
                    ? t.hero.heavySnowWarning
                    : t.hero.winterSnowAlert
                  : snapshot.snowProb >= 0.3
                    ? simpleMode
                      ? t.hero.lightSnowExpected
                      : t.hero.snowAdvisoryLight
                    : t.hero.noSnowExpected}
              </div>
            </div>

            <div className="snow-card-elevated rounded-xl p-3">
              <div className="text-[11px] text-[var(--text-muted)]">
                {simpleMode ? t.hero.snowAbove : t.hero.freezingLevel}
              </div>
              <div className="text-xl font-mono-num font-bold">{fmt0(freezingLevelM)} m</div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                T {fmt1(snapshot.T)}°C · Tw {fmt1(snapshot.Tw)}°C
              </div>
            </div>

            <div className="snow-card-elevated rounded-xl p-3">
              <div className="text-[11px] text-[var(--text-muted)]">
                {simpleMode ? t.hero.snowLeftOnGround : t.hero.snowpackDepth}
              </div>
              <div className="text-xl font-mono-num font-bold text-slate-100">{fmt1(snapshot.packDepth)} cm</div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                {simpleMode ? t.hero.afterMelting : t.hero.demRollout}
              </div>
            </div>
          </div>
        </section>

        {/* Responsive Multi-Pane Workspace: 3D Terrain Viewport + Forecast Analytics */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* 3D Terrain Command Column */}
          <section
            className={`${
              fullscreen3D
                ? 'fixed inset-0 z-40 snow-card flex flex-col p-3'
                : 'lg:col-span-6 xl:col-span-6 2xl:col-span-5 snow-card rounded-2xl p-3 space-y-2.5 lg:sticky lg:top-4'
            }`}
          >
            {/* 3D Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(['precip', 'snow', 'elev'] as TerrainLayerMode[]).map((lyr) => (
                  <button
                    key={lyr}
                    type="button"
                    onClick={() => setTerrainLayer(lyr)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer border whitespace-nowrap ${
                      terrainLayer === lyr
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent font-semibold'
                        : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5'
                    }`}
                  >
                    {lyr === 'precip' ? t.scene3d.layerPrecip : lyr === 'snow' ? t.scene3d.layerSnow : t.scene3d.layerElev}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowContours((c) => !c)}
                  className={`px-2 py-1 rounded-lg text-[11px] border cursor-pointer whitespace-nowrap ${
                    showContours
                      ? 'border-sky-400/40 bg-sky-400/15 text-sky-200'
                      : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  250m
                </button>
              </div>

              {/* Camera Presets + Zoom */}
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => setCameraAction({ type: 'reset', nonce: Date.now() })}
                  className="px-2 py-1 rounded-lg text-[11px] border border-[var(--border-subtle)] hover:bg-white/5 cursor-pointer flex items-center gap-1 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span className="hidden sm:inline">{t.scene3d.zoomOverview}</span>
                </button>
                <button
                  type="button"
                  data-testid="zoom-starchiojd-btn"
                  onClick={() => {
                    setSelectedTown('Starchiojd');
                    setCameraAction({ type: 'starchiojd', nonce: Date.now() });
                  }}
                  className="px-2 py-1 rounded-lg text-[11px] border border-amber-400/40 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20 cursor-pointer flex items-center gap-1 whitespace-nowrap"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{t.scene3d.zoomStarchiojd}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCameraAction({ type: 'zoomIn', nonce: Date.now() })}
                  className="p-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-white/5 cursor-pointer"
                  aria-label="Zoom in 3D terrain"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCameraAction({ type: 'zoomOut', nonce: Date.now() })}
                  className="p-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-white/5 cursor-pointer"
                  aria-label="Zoom out 3D terrain"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen3D((f) => !f)}
                  className="p-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-white/5 cursor-pointer"
                  aria-label={t.actions.fullscreen}
                >
                  {fullscreen3D ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* 3D Terrain Viewport */}
            <div className={`${fullscreen3D ? 'flex-1' : 'h-[340px] sm:h-[420px] lg:h-[480px]'} rounded-xl overflow-hidden border border-[var(--border-subtle)] relative bg-slate-950`}>
              <CarpathianScene
                grid={gridData}
                timelineFrame={derivedTimelineFrame}
                terrainLayer={terrainLayer}
                selectedTown={selectedTown}
                lang={lang}
                snapshot={snapshot}
                activeTimeUtc={activeTimeUtc}
                chaletMode={chaletMode}
                showContours={showContours}
                townSnowByKey={townSnowByKey}
                detailGen={detailGen}
                cameraAction={cameraAction}
                onSelectTown={(tk) => focusTownOnMap(tk)}
                onSelectLandmark={(lm) => setActiveLandmark(lm)}
                onCatClick={() => showToast(t.easterEggs.catTitle, t.easterEggs.catBody)}
                onLodChange={(lod, catVis) => {
                  setLodLabel(lod);
                  setCatSpotted(catVis);
                }}
              />

              {/* Landmark Detail Floating Card */}
              {activeLandmark && (
                <div className="absolute top-3 left-3 right-3 sm:right-auto sm:max-w-xs snow-card rounded-xl p-3 text-xs space-y-1 shadow-xl z-20">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-amber-200">
                      {lang === 'ro' ? activeLandmark.nameRo : activeLandmark.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveLandmark(null)}
                      className="text-[11px] text-[var(--text-muted)] hover:text-white cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="font-mono-num text-[11px] text-sky-300">
                    {activeLandmark.elev_m} m · {getTownDisplayName(activeLandmark.town)}
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                    {lang === 'ro' ? activeLandmark.noteRo : activeLandmark.noteEn}
                  </p>
                </div>
              )}
            </div>

            {/* Synchronized Time Scrubber & LOD Telemetry Footer */}
            <div className="snow-card-elevated rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="p-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] cursor-pointer shrink-0"
                  aria-label={playing ? t.actions.pause : t.actions.play}
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
                <input
                  type="range"
                  aria-label="Timeline scrubber"
                  min={0}
                  max={
                    mode === 'minutecast'
                      ? Math.max(0, Math.min(stepHours, activeMcHourly.length || 24) - 1)
                      : Math.max(0, (activeDailyList.length || 7) - 1)
                  }
                  value={mode === 'minutecast' ? hoveredHourIdx : selectedDayIdx}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (mode === 'minutecast') setHoveredHourIdx(v);
                    else setSelectedDayIdx(v);
                  }}
                  className="flex-1 accent-sky-400"
                />
                <span className="font-mono-num text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                  {mode === 'minutecast'
                    ? activeTimeParts
                      ? `${activeTimeParts.dateTimeMd} ${activeTimeParts.tz}`
                      : `H+${hoveredHourIdx}`
                    : activeDayPoint?.date || `Day ${selectedDayIdx + 1}`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <div className="flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-sky-300" />
                  <span>
                    {lodLabel === 'close' ? t.scene3d.lodClose : lodLabel === 'mid' ? t.scene3d.lodMid : t.scene3d.lodMacro}
                  </span>
                </div>

                {/* IndexedDB Detail Gen Iterator */}
                <div className="flex items-center gap-1 pl-2 border-l border-[var(--border-subtle)]">
                  <span className="font-mono-num text-[11px] text-sky-200" data-testid="detail-gen-label">
                    {t.scene3d.detailGen} #{detailGen}
                  </span>
                  <button
                    type="button"
                    data-testid="detail-gen-prev"
                    disabled={detailGen <= 1}
                    onClick={() => {
                      const next = Math.max(1, detailGen - 1);
                      setDetailGen(next);
                      void saveActiveDetailGen(next);
                    }}
                    className="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] text-[10px] hover:bg-white/5 disabled:opacity-40 cursor-pointer"
                    aria-label={t.scene3d.detailPrev}
                  >
                    ◀ {t.scene3d.detailPrev}
                  </button>
                  <button
                    type="button"
                    data-testid="detail-gen-next"
                    onClick={() => {
                      const next = detailGen + 1;
                      setDetailGen(next);
                      void saveActiveDetailGen(next);
                    }}
                    className="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] text-[10px] hover:bg-white/5 cursor-pointer"
                    aria-label={t.scene3d.detailNext}
                  >
                    {t.scene3d.detailNext} 🎲
                  </button>
                  <button
                    type="button"
                    data-testid="detail-gen-clear"
                    onClick={async () => {
                      await clearWorldDetailCache();
                      setDetailGen(1);
                      showToast(
                        t.scene3d.detailGen,
                        lang === 'ro' ? 'Cache-ul de detalii 3D a fost resetat la #1.' : '3D world detail cache cleared and reset to #1.'
                      );
                    }}
                    className="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] hover:text-amber-200 cursor-pointer"
                    aria-label={t.scene3d.detailClear}
                  >
                    {t.scene3d.detailClear}
                  </button>
                </div>

                {catSpotted && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 font-semibold">
                    catloverfroggie
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* Forecast Charts, Narrative Diagnostics & Multi-Feed Column */}
          <section className="lg:col-span-6 xl:col-span-6 2xl:col-span-7 space-y-4">
            {/* Mobile Sheet Filter Bar */}
            <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1">
              {(['all', 'charts', 'telemetry', 'feeds'] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setMobileSection(sec)}
                  className={`px-3 py-1 rounded-full text-xs border whitespace-nowrap cursor-pointer ${
                    mobileSection === sec
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)] border-transparent font-semibold'
                      : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {sec === 'all'
                    ? lang === 'ro'
                      ? 'Tot'
                      : 'All Panels'
                    : sec === 'charts'
                      ? lang === 'ro'
                        ? 'Grafice'
                        : 'Charts'
                      : sec === 'telemetry'
                        ? lang === 'ro'
                          ? 'Telemetrie & Alerte'
                          : 'Telemetry'
                        : lang === 'ro'
                          ? 'Modele NWP'
                          : 'Feeds'}
                </button>
              ))}
            </div>

            {(mobileSection === 'all' || mobileSection === 'charts') && (
              <>
                {mode === 'minutecast' && (
                  <MinuteCastPanel
                    mcData={dataByMode.minutecast}
                    selectedTown={selectedTown}
                    stepHours={stepHours}
                    selectedDateKey={selectedDateKey}
                    onSelectDateKey={setSelectedDateKey}
                    hoveredHourIdx={hoveredHourIdx}
                    onHoverHourIdx={setHoveredHourIdx}
                    simpleMode={simpleMode}
                    lang={lang}
                    t={t}
                  />
                )}
                {(mode === 'daycast' || mode === 'weekcast') && (
                  <DayWeekCastPanel
                    mode={mode}
                    dailyData={dataByMode[mode]}
                    selectedTown={selectedTown}
                    selectedDayIdx={selectedDayIdx}
                    onSelectDayIdx={setSelectedDayIdx}
                    simpleMode={simpleMode}
                    lang={lang}
                    t={t}
                  />
                )}
                {mode === 'monthcast' && (
                  <MonthCastPanel
                    monthData={dataByMode.monthcast}
                    selectedTown={selectedTown}
                    onSelectTown={focusTownOnMap}
                    lang={lang}
                    t={t}
                  />
                )}
              </>
            )}

            {(mobileSection === 'all' || mobileSection === 'telemetry') && (
              <>
                <EdgeCaseReportPanel
                  poeticSummary={poeticSummary}
                  narrative={narrative}
                  alerts={alerts}
                  simpleMode={simpleMode}
                  t={t}
                />

                <TelemetryBento
                  snapshot={snapshot}
                  pressureHpa={activeHourPoint?.surface_pressure ?? activeDayPoint?.pressure_mean_hpa ?? 1014}
                  windDirLabel=""
                  simpleMode={simpleMode}
                  lang={lang}
                  t={t}
                  onPressureClick={handlePressureClick}
                />
              </>
            )}

            {(mobileSection === 'all' || mobileSection === 'feeds') && (
              <div className="space-y-2">
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={refreshingFeeds}
                    onClick={handleRefreshFeeds}
                    className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:bg-white/5 cursor-pointer flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshingFeeds ? 'animate-spin' : ''}`} />
                    {refreshingFeeds ? t.actions.refreshing : t.actions.refreshFeeds}
                  </button>
                </div>
                <MultiFeedConsensusPanel
                  selectedTown={selectedTown}
                  feedTown={feedsData?.towns?.[selectedTown]}
                  mode={mode}
                  simpleMode={simpleMode}
                  lang={lang}
                  t={t}
                />
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Editorial Footer with Carnet Alpin & Hearth Toggle */}
      <footer className="mt-6 border-t border-[var(--border-subtle)] px-4 py-4 text-xs text-[var(--text-muted)]">
        <div className="max-w-[1920px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCarnetMode((prev) => {
                  const next = !prev;
                  showToast(
                    next ? t.easterEggs.journalOnTitle : t.easterEggs.journalOffTitle,
                    next ? t.easterEggs.journalOnBody : t.easterEggs.journalOffBody
                  );
                  return next;
                });
              }}
              className="font-editorial text-sm italic text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
            >
              Jurnal de Iarnă · Prahova & Brașov
            </button>
            {chaletMode && (
              <span className="inline-flex items-center gap-1 text-amber-300">
                <Flame className="w-3.5 h-3.5" />
                Nuit au Chalet
              </span>
            )}
          </div>
          <div className="font-mono-num text-[11px]">
            DEM 1 km (100×120) · ERA5 1995–2022 · Tw 0.35°C · Europe/Bucharest
          </div>
        </div>
      </footer>

      {/* Drawers & Modals */}
      <CacheArchiveDrawer
        open={cacheOpen}
        onClose={() => setCacheOpen(false)}
        entries={archiveEntries}
        onLoadEntry={(entry) => {
          if (entry.payload) {
            const m = (entry.mode as ForecastMode) || 'minutecast';
            setDataByMode((prev) => ({ ...prev, [m]: entry.payload! }));
            setMode(m);
            setCacheOpen(false);
            showToast(t.actions.jsonCache, `${entry.mode} (${entry.generated_utc})`);
          }
        }}
        onDeleteEntry={async (id) => {
          await idbDeleteArchiveEntry(id);
          setArchiveEntries((prev) => prev.filter((e) => e.id !== id));
        }}
        onClearBrowser={async () => {
          await idbClearArchive();
          setArchiveEntries([]);
        }}
        lang={lang}
        t={t}
      />

      <DiagnosticsLogsDrawer
        open={diagOpen}
        onClose={() => setDiagOpen(false)}
        connected={connected}
        kvOrigin={kvOrigin}
        feedStatus={feedsData?.feed_status || dataByMode.minutecast?.feed_status}
        logs={logs}
        runningEngine={runningEngine}
        onRunEngine={handleRunEngine}
        onRefreshLogs={async () => {
          try {
            const res = await apiFetchJson<{ lines?: string[] }>('/api/logs', { timeoutMs: 3500 });
            if (Array.isArray(res.lines)) setLogs(res.lines);
          } catch {}
        }}
        lang={lang}
        t={t}
      />

      <PushAndPwaModal
        open={pushOpen}
        onClose={() => setPushOpen(false)}
        prefs={pushPrefs}
        onUpdatePrefs={async (next) => {
          setPushPrefs(next);
          await idbSavePushPrefs(next);
        }}
        pwaState={pwaState}
        selectedTown={selectedTown}
        selectedTownSnowCm={heroSnowVal}
        lang={lang}
        t={t}
        onToast={showToast}
      />

      <BarographeModal
        open={baroOpen}
        onClose={() => setBaroOpen(false)}
        hourly={activeMcHourly}
        selectedTown={selectedTown}
        t={t}
      />

      <FieldGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} lang={lang} t={t} />

      {/* Non-blocking Floating Toast */}
      {toast && (
        <div
          role="status"
          data-testid="observatory-toast"
          className="fixed bottom-4 right-4 z-50 max-w-sm snow-card-elevated rounded-xl p-3.5 border border-amber-400/50 shadow-2xl space-y-1"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-200">{toast.title}</span>
            <button type="button" onClick={() => setToast(null)} className="text-xs text-[var(--text-muted)] cursor-pointer">
              ✕
            </button>
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{toast.body}</p>
        </div>
      )}
    </div>
  );
}
