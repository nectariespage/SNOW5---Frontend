import { DEFAULT_TOWN_META, getTownDisplayName } from '../data/towns';
import type {
  EdgeCaseAlert,
  FeedStatus,
  ForecastMode,
  ForecastPayload,
  HourlyPoint,
  Language,
  MeteorologySnapshot,
  MinuteCastStep,
  TownFeedComparison,
  WeatherTheme,
} from '../types/weather';
import { fmt0, fmt1, fmt2, formatBucharestParts, getLiquidRainMm } from './formatting';

export interface MinuteCastStats {
  hrs: HourlyPoint[];
  snow24: number;
  snowTotal: number;
  q85_24: number;
  q85Total: number;
  prob: number;
  prob24: number;
  alert: boolean;
  packEod: number;
  tMean24: number;
  twMean24: number;
}

export function getMinuteCastStatsForTown(
  mcData: ForecastPayload | null,
  townKey: string,
  stepHours: MinuteCastStep
): MinuteCastStats | null {
  const tv = mcData?.towns?.[townKey];
  if (!tv) return null;
  const allAvailableHrs = tv.hourly || [];
  const hrs = allAvailableHrs.slice(0, stepHours);
  const dataStep =
    Number(mcData?.step_hours) || (allAvailableHrs.length >= 120 ? 336 : allAvailableHrs.length >= 48 ? 72 : 24);
  const exactMatch =
    dataStep === stepHours && (allAvailableHrs.length === 0 || allAvailableHrs.length >= Math.min(24, stepHours));

  if (exactMatch || !hrs.length) {
    const snow24 = Number(tv.pred_snow_24h_cm ?? 0);
    const snowTotal = stepHours <= 24 ? snow24 : Number(tv.pred_snow_total_cm ?? snow24);
    const q85_24 = Number(tv.q85_24h_cm ?? tv.q85_upper_cm ?? 0);
    const q85Total = stepHours <= 24 ? q85_24 : Number(tv.q85_upper_cm ?? q85_24);
    const prob24 = Number(tv.snow_prob_24h ?? tv.snow_prob ?? 0);
    const prob = stepHours <= 24 ? prob24 : Number(tv.snow_prob ?? prob24);
    const alert =
      stepHours <= 24
        ? Boolean(tv.snow_prob_24h != null ? snow24 >= 0.3 && prob24 >= 0.34 : tv.alert)
        : Boolean(tv.alert);
    return {
      hrs,
      snow24,
      snowTotal,
      q85_24,
      q85Total,
      prob,
      prob24,
      alert,
      packEod: Number(hrs.length ? hrs[hrs.length - 1].snowpack_depth_cm : tv.eod_snowpack_depth_cm ?? 0),
      tMean24: Number(tv.t_mean_24h_c ?? hrs[0]?.T ?? 0),
      twMean24: Number(tv.tw_mean_24h_c ?? hrs[0]?.Tw ?? -0.5),
    };
  }

  const slice24 = hrs.slice(0, Math.min(24, hrs.length));
  const snow24 = slice24.reduce((a, h) => a + Number(h.snow_cm || 0), 0);
  const snowTotal = hrs.reduce((a, h) => a + Number(h.snow_cm || 0), 0);
  const ratio = Number(tv.pred_snow_total_cm || 0) > 0 ? snowTotal / Number(tv.pred_snow_total_cm) : 1;
  const q85_24 = Number(tv.q85_24h_cm ?? tv.q85_upper_cm ?? 0);
  const q85Total =
    stepHours <= 24 ? q85_24 : Math.max(snowTotal, Number(tv.q85_upper_cm ?? 0) * Math.min(1, ratio + 0.12));
  const prob24 = Number(tv.snow_prob_24h ?? slice24[0]?.snow_prob_day ?? tv.snow_prob ?? 0);
  const hasPerHourProb = hrs.some((h) => h.snow_prob_day != null);
  const prob =
    stepHours <= 24
      ? prob24
      : hasPerHourProb
        ? Math.max(...hrs.map((h) => Number(h.snow_prob_day ?? 0)))
        : Number(tv.snow_prob ?? prob24);
  const alert = stepHours <= 24 ? snow24 >= 0.3 && prob24 >= 0.34 : snowTotal >= 0.3 && prob >= 0.34;

  return {
    hrs,
    snow24: +snow24.toFixed(1),
    snowTotal: stepHours <= 24 ? +snow24.toFixed(1) : +snowTotal.toFixed(1),
    q85_24: +q85_24.toFixed(1),
    q85Total: +q85Total.toFixed(1),
    prob: +prob.toFixed(3),
    prob24: +prob24.toFixed(3),
    alert,
    packEod: Number(hrs.length ? hrs[hrs.length - 1].snowpack_depth_cm : tv.eod_snowpack_depth_cm ?? 0),
    tMean24: Number(tv.t_mean_24h_c ?? hrs[0]?.T ?? 0),
    twMean24: Number(tv.tw_mean_24h_c ?? hrs[0]?.Tw ?? -0.5),
  };
}

export function getCurrentMeteorologySnapshot(params: {
  mode: ForecastMode;
  stepHours: MinuteCastStep;
  selectedTown: string;
  hoveredHourIdx: number;
  selectedDayIdx: number;
  dataByMode: Record<ForecastMode, ForecastPayload | null>;
}): MeteorologySnapshot {
  const { mode, stepHours, selectedTown, hoveredHourIdx, selectedDayIdx, dataByMode } = params;
  const mc = dataByMode.minutecast?.towns?.[selectedTown];
  const mcStats = mode === 'minutecast' ? getMinuteCastStatsForTown(dataByMode.minutecast, selectedTown, stepHours) : null;
  const dc = dataByMode.daycast?.towns_daily?.[selectedTown];
  const wc = dataByMode.weekcast?.towns_daily?.[selectedTown];
  const mo = dataByMode.monthcast?.towns_month?.[selectedTown];

  const mcLen = mcStats?.hrs?.length || mc?.hourly?.length || 1;
  const safeHr = Math.min(hoveredHourIdx, Math.max(0, mcLen - 1));
  const h0 = mc?.hourly?.[safeHr] || mc?.hourly?.[0];
  const dList = (mode === 'weekcast' ? wc : dc) || [];
  const safeDay = Math.min(selectedDayIdx, Math.max(0, dList.length - 1));
  const d0 = dList[safeDay] || dc?.[0];

  return {
    T:
      mode === 'minutecast'
        ? Number(h0?.T ?? mc?.t_mean_24h_c ?? 0)
        : mode === 'monthcast'
          ? Number(mo?.thermal_regime?.blended_mean_t_c ?? 0)
          : Number(d0?.t_mean_c ?? 0),
    Tw:
      mode === 'minutecast'
        ? Number(h0?.Tw ?? mc?.tw_mean_24h_c ?? -0.5)
        : mode === 'monthcast'
          ? Number(mo?.thermal_regime?.blended_tw_mean_c ?? -0.8)
          : Number(d0?.tw_mean_c ?? -0.5),
    snowProb: mode === 'minutecast' ? Number(mcStats?.prob ?? mc?.snow_prob ?? 0) : Number(d0?.snow_prob ?? 0),
    snowRate: mode === 'minutecast' ? Number(h0?.snow_cm ?? 0) : Number(d0?.fresh_snow_cm ?? 0) / 12,
    rainRate: mode === 'minutecast' ? getLiquidRainMm(h0) : 0,
    windMs:
      mode === 'minutecast'
        ? Number(h0?.wind_speed ?? 3)
        : mode === 'monthcast'
          ? Number(mo?.wind_orographic_contrast?.mean_wind_ms ?? 3.5)
          : Number(d0?.wind_max_ms ?? 4),
    windDir: Number(h0?.wind_direction ?? d0?.wind_dir_dom_deg ?? 315),
    cloudLow: mode === 'minutecast' ? Number(h0?.cloud_cover_low ?? 40) : Number(d0?.cloud_cover_low_mean ?? 50),
    rh: Number(h0?.RH ?? 82),
    solar: Number(h0?.shortwave_radiation ?? d0?.shortwave_max_wm2 ?? 120),
    nudge: Number(mc?.cold_pool_nudge_c ?? 0),
    packDepth:
      mode === 'minutecast'
        ? Number(h0?.snowpack_depth_cm ?? mc?.eod_snowpack_depth_cm ?? 0)
        : mode === 'monthcast'
          ? Number(mo?.snowpack_melt?.week1_eod_depth_cm ?? 0)
          : Number(d0?.eod_snowpack_depth_cm ?? 0),
  };
}

export function resolveWeatherTheme(snap: MeteorologySnapshot, inversions?: ForecastPayload['inversions']): WeatherTheme {
  const strongInv = (inversions?.sinaia_campina_dt_c ?? -5) > -1.0 || snap.nudge <= -1.2;
  if (snap.snowProb >= 0.4 || snap.snowRate >= 0.15) return 'snow';
  if (snap.rainRate >= 0.25) return 'rain';
  if ((snap.cloudLow >= 75 && snap.windMs < 5.5) || (strongInv && snap.rh >= 88)) return 'mist';
  if (snap.windMs >= 10.5) return 'wind';
  if (snap.T <= 0.5 || snap.packDepth >= 5) return 'frost';
  return 'calm';
}

export function getPoeticSummary(snap: MeteorologySnapshot, lang: Language, simpleMode: boolean): string {
  if (lang === 'ro') {
    if (snap.snowProb >= 0.55 && snap.Tw <= -2.0) {
      return simpleMode
        ? 'Ninsoare uscată, pufoasă și ger stabil pe crestele înalte.'
        : 'Zăpadă pulbere și ger uscat pe crestele Carpaților.';
    }
    if (snap.snowProb >= 0.35) {
      return simpleMode
        ? 'Averse de ninsoare posibile — urmăriți altitudinea la care ploaia trece în ninsoare.'
        : 'Ninsori probabile — urmăriți limita ploaie-ninsoare.';
    }
    if (snap.rainRate >= 0.25) {
      return simpleMode
        ? 'Ploi trecătoare prin văile joase sub un flux de aer mai blând.'
        : 'Averse umede pe vale sub un curent blând.';
    }
    if (snap.cloudLow >= 75 && snap.windMs < 5.5) {
      return simpleMode
        ? 'Ceață persistentă în depresiuni, cu aer rece blocat la nivelul văii.'
        : 'Ceață de depresiune și aer rece blocat pe fundul văii.';
    }
    if (snap.T <= 0.0) {
      return simpleMode
        ? 'Aer rece de iarnă și brumă cristalină la altitudine.'
        : 'Chiciură cristalină și lumină pură de altitudine.';
    }
    return simpleMode ? 'Vreme liniștită, cu aer curat și cer senin peste văi.' : 'Aer calm și cer senin deasupra văilor.';
  }

  if (snap.snowProb >= 0.55 && snap.Tw <= -2.0) {
    return simpleMode ? 'Cold, crisp powder snow on the high peaks.' : 'Zăpadă pulbere & crisp sub-zero ridges across the Carpathians.';
  }
  if (snap.snowProb >= 0.35) {
    return simpleMode
      ? 'Snow showers likely — watch the valley rain-to-snow elevation.'
      : 'Snowfall likely — monitor the 0.35°C wet-bulb rain-snow boundary.';
  }
  if (snap.rainRate >= 0.25) {
    return simpleMode ? 'Rain showers moving through the lower valleys.' : 'Liquid showers in the foothills beneath milder valley flow.';
  }
  if (snap.cloudLow >= 75 && snap.windMs < 5.5) {
    return simpleMode ? 'Cloudy valley mist with cold air trapped low.' : 'Basin stratus and trapped cold-pool air resting on the valley floor.';
  }
  if (snap.T <= 0.0) {
    return simpleMode ? 'Crisp freezing mountain air and frost.' : 'Crystalline rime frost and sharp alpine clarity.';
  }
  return simpleMode ? 'Calm mountain air and quiet skies over the valleys.' : 'Calm Carpathian airflow and clear ridge visibility.';
}

export function buildEdgeCaseAlertsAndReport(params: {
  lang: Language;
  simpleMode: boolean;
  mode: ForecastMode;
  stepHours: MinuteCastStep;
  selectedTown: string;
  connected: boolean;
  dataByMode: Record<ForecastMode, ForecastPayload | null>;
  feeds?: { feed_status?: FeedStatus; towns?: Record<string, TownFeedComparison> } | null;
  gridIsStale?: boolean;
  gridAgeHours?: number;
  gridMode?: string;
}): { alerts: EdgeCaseAlert[]; narrative: string } {
  const { lang, simpleMode: S, mode, stepHours, selectedTown, connected, dataByMode, feeds, gridIsStale, gridAgeHours, gridMode } = params;
  const ro = lang === 'ro';
  const displayTown = getTownDisplayName(selectedTown);
  const meta = DEFAULT_TOWN_META[selectedTown];
  const activeData = dataByMode[mode];
  const mc = dataByMode.minutecast?.towns?.[selectedTown];
  const mcStats = getMinuteCastStatsForTown(dataByMode.minutecast, selectedTown, stepHours);
  const dc = dataByMode.daycast?.towns_daily?.[selectedTown] || [];
  const wc = dataByMode.weekcast?.towns_daily?.[selectedTown] || [];
  const feedT = feeds?.towns?.[selectedTown];
  const feedStatus = feeds?.feed_status || activeData?.feed_status || {};
  const inv = activeData?.inversions || dataByMode.minutecast?.inversions || {};
  const snap = getCurrentMeteorologySnapshot({
    mode,
    stepHours,
    selectedTown,
    hoveredHourIdx: 0,
    selectedDayIdx: 0,
    dataByMode,
  });

  const alerts: EdgeCaseAlert[] = [];
  const scDt = inv.sinaia_campina_dt_c ?? -4;
  const pbDt = inv.predeal_brasov_dt_c ?? -4;
  const nudgeVal = Number(mc?.cold_pool_nudge_c ?? 0);

  if (scDt > -1.2 || pbDt > -1.0 || Math.abs(nudgeVal) >= 1.2) {
    const isWarm = nudgeVal >= 1.2;
    alerts.push({
      level: isWarm ? 'info' : 'warn',
      title: isWarm
        ? ro
          ? S ? 'Local Mai Cald Decât Modelele Globale' : 'Corecție Pozitivă Cressman 3D Activă'
          : S ? 'Warmer Locally Than Global Models' : '3D Cressman Warm-Bias Correction Active'
        : ro
          ? S ? 'Aer Rece Blocat pe Fundul Văii' : 'Inversiune Termică / Bazin cu Aer Rece Activ'
          : S ? 'Cold Air Trapped in the Valley' : 'Valley Cold-Pool / Inversion Active',
      tag: isWarm
        ? `+${fmt1(nudgeVal)}°C`
        : ro
          ? S ? `${fmt1(nudgeVal)}°C mai rece` : `ΔT ${Math.max(scDt, pbDt).toFixed(1)}°C`
          : S ? `${fmt1(nudgeVal)}°C colder` : `ΔT ${Math.max(scDt, pbDt).toFixed(1)}°C`,
      body: isWarm
        ? ro
          ? `Termometrele reale ANM de lângă ${displayTown} indică temperaturi cu ${fmt1(nudgeVal)}°C mai ridicate decât grilele globale; Snow5 a calibrat prognoza în sus.`
          : `Live ANM stations near ${displayTown} are reading ${fmt1(nudgeVal)}°C warmer than raw global models predicted, so Snow5 adjusted temperatures upward.`
        : ro
          ? S
            ? `Aerul rece stagnează în depresiunile adăpostite precum ${displayTown}, menținând temperatura cu aproximativ ${fmt1(Math.abs(nudgeVal))}°C sub aplicațiile meteo obișnuite.`
            : `Aerul rece se acumulează în văile adăpostite (corecție Cressman ${fmt2(nudgeVal)}°C la ${displayTown}). Modelele globale supraestimează frecvent încălzirea în Starchiojd, Bușteni și Brașov în timpul inversiunilor.`
          : S
            ? `Cold air is sitting low in sheltered valleys like ${displayTown}, making it roughly ${fmt1(Math.abs(nudgeVal))}°C colder than standard weather apps predict.`
            : `Cold air is pooling in sheltered valleys (Cressman nudge ${fmt2(nudgeVal)}°C at ${displayTown}). Coarse NWP grids often over-warm Starchiojd, Bușteni, and Brașov basins during inversions.`,
    });
  }

  const hrs = mcStats?.hrs || mc?.hourly || [];
  const rosHour = hrs.find((h) => h.T > 0.8 && getLiquidRainMm(h) >= 0.4 && h.snowpack_depth_cm >= 3.0);
  if (rosHour) {
    const rosLoc = formatBucharestParts(rosHour.time_utc);
    alerts.push({
      level: 'danger',
      title: ro
        ? S ? 'Ploaia Topește Stratul de Zăpadă' : 'Topire Accentuată (Ploaie peste Zăpadă)'
        : S ? 'Rain Melting Existing Snow' : 'Warm Rain-on-Snow Melt Spike',
      tag: rosLoc ? rosLoc.timeHm : rosHour.time_utc.slice(11, 16) || 'Melt',
      body: ro
        ? `Ploaia lichidă (${fmt1(rosHour.prcp_mm)} mm/h la ${fmt1(rosHour.T)}°C) peste un strat de ${fmt1(rosHour.snowpack_depth_cm)} cm accelerează tasarea, lapovița și scurgerea pe versanți.`
        : `Liquid rain (${fmt2(rosHour.prcp_mm)} mm/hr at ${fmt1(rosHour.T)}°C) falling onto ${fmt1(rosHour.snowpack_depth_cm)} cm snowpack accelerates wet-slab settling and valley runoff.`,
    });
  }

  const totSn = stepHours <= 24 ? mcStats?.snow24 ?? 0 : mcStats?.snowTotal ?? mc?.pred_snow_total_cm ?? mc?.pred_snow_24h_cm ?? 0;
  if (totSn >= 12.0 && snap.Tw <= -2.0) {
    alerts.push({
      level: 'info',
      title: ro
        ? S ? 'Zăpadă Uscată și Pufoasă (Pulbere)' : 'Episod cu Raport SLR Ridicat (Pulbere)'
        : S ? 'Cold Fluffy Powder Snow Expected' : 'High-SLR Powder Storm Profile',
      tag: `${fmt1(totSn)} cm`,
      body: ro
        ? `Temperatura termometrului umed sub zero (${fmt1(snap.Tw)}°C) favorizează zăpada afânată, ușoară, cu amortizare fizică la vânt pe creste.`
        : `Sub-zero wet-bulb (${fmt1(snap.Tw)}°C) supports cold powder accumulation with wind-compaction & heavy-precip damping active.`,
    });
  }

  if (meta.elev_m >= 1000 && snap.windMs >= 9.5) {
    alerts.push({
      level: 'warn',
      title: ro
        ? S ? 'Vânt Puternic și Viscol pe Creste' : 'Viscol pe Creste & Depuneri de Chiciură'
        : S ? 'Strong Mountain Wind & Blowing Snow' : 'Ridge Wind Drift & Rime Exposure',
      tag: `${Math.round(snap.windMs * 3.6)} km/h`,
      body: ro
        ? `Rafalele intense (${Math.round(snap.windMs * 3.6)} km/h) la ${meta.elev_m} m viscolesc zăpada proaspătă și reduc vizibilitatea pe traseele și pârtiile alpine.`
        : `Strong mountain flow across ${displayTown} (${Math.round(snap.windMs * 3.6)} km/h) lowers snow-to-liquid fluffiness via wind compaction and reduces visibility.`,
    });
  }

  const spreadDays = dc.length ? dc : wc;
  const maxSpread = spreadDays.reduce((m, d) => Math.max(m, (d.snow_p90_cm ?? 0) - (d.snow_p10_cm ?? 0)), 0);
  if (feedT?.divergence?.phase_disagreement || (feedT?.divergence?.t_spread_c ?? 0) >= 2.2 || maxSpread >= 8.0) {
    alerts.push({
      level: 'warn',
      title: ro
        ? S ? 'Modelele Meteo Oscilează între Ploaie și Ninsoare' : 'Divergență Multi-Model la Limita Ploaie–Ninsoare'
        : S ? 'Weather Models Disagree on Rain vs. Snow' : 'Multi-Model Spread / Phase Knife-Edge',
      tag: ro
        ? S ? `Ecart ~${fmt0(maxSpread)} cm` : `Ecart ${fmt1(maxSpread)} cm · ΔT ${fmt1(feedT?.divergence?.t_spread_c ?? 0)}°C`
        : S ? `Range ~${fmt0(maxSpread)} cm` : `Spread ${fmt1(maxSpread)} cm · ΔT ${fmt1(feedT?.divergence?.t_spread_c ?? 0)}°C`,
      body: ro
        ? `ECMWF IFS, ICON și GFS diferă în apropierea pragului Tw de 0,35°C. Urmăriți scenariul Q85 / P90 înaintea deplasărilor montane.`
        : `ECMWF IFS, ICON, and GFS diverge near the 0.35°C wet-bulb freezing threshold. Track the Q85 / P90 envelope before committing mountain travel.`,
    });
  }

  const hasRealData = activeData && activeData.source && activeData.source !== 'preview';
  if (!hasRealData) {
    alerts.push({
      level: 'info',
      title: ro
        ? S ? 'Mod Previzualizare Offline (Cache Local)' : 'Previzualizare Interactivă Offline Activă'
        : S ? 'Offline Preview Mode Active' : 'Interactive Offline Preview Active',
      tag: ro ? 'Local / Demo' : 'Standalone',
      body: ro
        ? 'Se afișează setul de date offline pentru Carpații Prahovei și Brașovului. Conectați worker-ul KV sau serverul local pentru rulări ANM + NWP în timp real.'
        : 'Displaying built-in Carpathian preview telemetry. Connect Cloudflare KV or launch snow5_backend.py --mode serve for live ANM + NWP inference.',
    });
  } else if (!connected) {
    alerts.push({
      level: 'info',
      title: ro ? 'Prognoză Din Cache KV (PC Homelab Offline)' : 'Serving Cached Snapshot (Edge KV)',
      tag: 'KV Cache',
      body: ro
        ? `Se afișează ultimul calcul salvat în KV (${activeData.generated_utc || 'snapshot'}) fără a depinde de PC-ul de acasă.`
        : `Displaying cached ${activeData.source} forecast (${activeData.generated_utc || 'saved snapshot'}) while homelab PC is offline.`,
    });
  } else if (feedStatus.anm?.is_fallback) {
    alerts.push({
      level: 'warn',
      title: ro ? 'Sursă Secundară Stații Meteo Activă' : 'ANM Feed Fallback Active',
      tag: 'Fallback',
      body: feedStatus.anm.warning || (ro ? 'Se utilizează rețeaua secundară de observații.' : 'Fallback surface observations assimilated.'),
    });
  }

  if (gridIsStale) {
    alerts.push({
      level: 'info',
      title: ro ? 'Harta 1 km Necesită Reîmprospătare' : 'Spatial 1 km Grid Snapshot Stale',
      tag: `${fmt1(gridAgeHours)}h`,
      body: ro
        ? `Grila 1 km reflectă un calcul anterior (${gridMode || 'cache'}).`
        : `1 km map reflects a ${gridMode || 'prior'} snapshot older than 6 hours.`,
    });
  }

  if (alerts.length === 0) {
    alerts.push({
      level: 'ok',
      title: ro
        ? S ? 'Vreme Stabilă & Date Meteo Coerente' : 'Regim Sinoptic Coerent & Surse Sănătoase'
        : S ? 'Steady Weather & Healthy Data Feeds' : 'Coherent Synoptic & Feed Regime',
      tag: ro ? 'Optim' : 'Healthy',
      body: ro
        ? `Asimilarea ANM, modelele NWP și fizica DEM 1 km concordă curat pentru ${displayTown} (${meta.elev_m} m).`
        : `Live ANM assimilation, NWP feeds, and 1 km DEM physics agree cleanly across ${displayTown} (${meta.elev_m} m).`,
    });
  }

  const fzM = dc[0]?.freezing_level_m ?? Math.round(Math.max(0, meta.elev_m + Math.max(0, snap.Tw) / 0.0065));
  let narrative = '';

  if (mode === 'daycast' || mode === 'weekcast') {
    const dList = mode === 'weekcast' ? wc : dc;
    const totSnow = dList.reduce((a, d) => a + Number(d.fresh_snow_cm ?? 0), 0);
    const peakProb = dList.length ? Math.round(Math.max(...dList.map((d) => Number(d.snow_prob ?? 0))) * 100) : 0;
    const endPack = dList.length ? Number(dList[dList.length - 1].eod_snowpack_depth_cm ?? 0) : snap.packDepth;
    const snowDays = dList.filter((d) => Number(d.fresh_snow_cm ?? 0) >= 0.4);
    if (ro) {
      const dayTiming = snowDays.length
        ? `Zile cu ninsoare activă: ${snowDays.map((d) => d.date.slice(5)).join(', ')}.`
        : 'Nu sunt estimate ninsori semnificative în acest interval.';
      narrative = S
        ? `În următoarele ${dList.length} zile la ${displayTown} (${meta.elev_m} m), Snow5 estimează ${fmt1(totSnow)} cm de zăpadă nouă (șansă maximă ${peakProb}%), rezultând aproximativ ${fmt1(endPack)} cm pe sol în ziua ${dList.length}. ${dayTiming}`
        : `Pe orizontul ${mode === 'weekcast' ? 'WeekCast' : 'DayCast'} de ${dList.length} zile, ${displayTown} (${meta.elev_m} m) cumulează ${fmt1(totSnow)} cm ninsoare (probabilitate maximă ${peakProb}%), cu strat final estimat de ${fmt1(endPack)} cm pe modelul DEM 1 km. ${dayTiming}`;
    } else {
      const dayTiming = snowDays.length
        ? `${S ? 'Main snow days:' : 'Active snowfall days:'} ${snowDays.map((d) => d.date.slice(5)).join(', ')}.`
        : 'No significant snowfall is projected across this multi-day window.';
      narrative = S
        ? `Over the next ${dList.length} days in ${displayTown} (${meta.elev_m} m), Snow5 expects ${fmt1(totSnow)} cm of total fresh snow (up to ${peakProb}% daily chance), leaving about ${fmt1(endPack)} cm on the ground by Day ${dList.length}. ${dayTiming}`
        : `Across the ${dList.length}-day ${mode === 'weekcast' ? 'WeekCast' : 'DayCast'} horizon, ${displayTown} (${meta.elev_m} m) projects ${fmt1(totSnow)} cm cumulative snowfall (peak daily probability ${peakProb}%), ending Day ${dList.length} with ${fmt1(endPack)} cm simulated snowpack on the 1 km DEM. ${dayTiming}`;
    }
  } else if (mode === 'monthcast' && activeData?.towns_month?.[selectedTown]) {
    const mo = activeData.towns_month[selectedTown];
    narrative = ro
      ? `Pentru luna ${mo.month_name} ${mo.year} la ${displayTown} (${meta.elev_m} m), temperatura medie estimată este ${fmt1(mo.thermal_regime.blended_mean_t_c)}°C (${mo.thermal_regime.anomaly_c >= 0 ? '+' : ''}${fmt2(mo.thermal_regime.anomaly_c)}°C față de normala ERA5), cu ${fmt1(mo.precip_snowfall.projected_snow_cm)} cm ninsoare (${fmt0(mo.precip_snowfall.snow_pct_of_normal)}% din media 1995–2022).`
      : `${mo.month_name} ${mo.year} MonthCast for ${displayTown} (${meta.elev_m} m) projects a blended mean temperature of ${fmt1(mo.thermal_regime.blended_mean_t_c)}°C (${mo.thermal_regime.anomaly_c >= 0 ? '+' : ''}${fmt2(mo.thermal_regime.anomaly_c)}°C vs. ERA5 normal) and ${fmt1(mo.precip_snowfall.projected_snow_cm)} cm cumulative snow (${fmt0(mo.precip_snowfall.snow_pct_of_normal)}% of normal).`;
  } else {
    const hSpan = Math.min(stepHours, hrs.length || 24);
    const snSpan = hSpan > 24 ? mcStats?.snowTotal ?? 0 : mcStats?.snow24 ?? mc?.pred_snow_24h_cm ?? 0;
    const q85Span = hSpan > 24 ? mcStats?.q85Total ?? 0 : mcStats?.q85_24 ?? mc?.q85_24h_cm ?? mc?.q85_upper_cm ?? 0;
    const probPct = Math.round((mcStats?.prob ?? mc?.snow_prob ?? 0) * 100);
    const eodPack = mcStats?.packEod ?? mc?.eod_snowpack_depth_cm ?? snap.packDepth;
    const snowHrs = hrs.slice(0, hSpan).filter((h) => h.snow_cm >= 0.08);
    const s0Loc = snowHrs.length ? formatBucharestParts(snowHrs[0].time_utc) : null;
    const s1Loc = snowHrs.length ? formatBucharestParts(snowHrs[snowHrs.length - 1].time_utc) : null;
    const s0Txt = s0Loc ? `${s0Loc.dateTimeMd} ${s0Loc.tz}` : snowHrs[0]?.time_utc.slice(11, 16) || '';
    const s1Txt = s1Loc ? `${s1Loc.dateTimeMd} ${s1Loc.tz}` : snowHrs[snowHrs.length - 1]?.time_utc.slice(11, 16) || '';

    if (ro) {
      const timingStr = snowHrs.length
        ? `${S ? 'Fereastra de ninsoare este între' : 'Intervalul de ninsoare se întinde între'} ${s0Txt} și ${s1Txt}.`
        : `${S ? 'Nu sunt așteptate ninsori notabile în următoarele' : 'Precipitațiile solide rămân neglijabile în următoarele'} ${hSpan} ore.`;
      narrative = S
        ? `La ${displayTown} (${meta.elev_m} m), aerul este ${snap.Tw <= -2 ? 'rece și de iarnă' : snap.Tw <= 0.8 ? 'exact la limita ploaie-ninsoare' : 'blând, peste pragul de îngheț'} (${fmt1(snap.T)}°C; ninge deasupra altitudinii de ~${fzM} m). În următoarele ${hSpan} ore se estimează ${fmt1(snSpan)} cm de zăpadă nouă (șansă ${probPct}%, maxim ${fmt1(q85Span)} cm), cu strat final pe sol de ~${fmt1(eodPack)} cm. ${timingStr}`
        : `${displayTown} (${meta.elev_m} m) se află într-o masă de aer ${snap.Tw <= -2 ? 'rece sub zero' : snap.Tw <= 0.8 ? 'marginală la termometrul umed' : 'caldă'} (T ${fmt1(snap.T)}°C, Tw ${fmt1(snap.Tw)}°C, izoterma 0°C ~${fzM} m). Snow5 estimează ${fmt1(snSpan)} cm în ${hSpan}h (probabilitate ${probPct}%, plafon Q85 ${fmt1(q85Span)} cm), cu strat final ${fmt1(eodPack)} cm pe grila 1 km DEM. ${timingStr}`;
    } else {
      const timingStr = snowHrs.length
        ? `${S ? 'Snow is expected between' : 'Snowfall window spans'} ${s0Txt} ${S ? 'and' : 'to'} ${s1Txt}.`
        : `${S ? 'Little to no snow is expected over the next' : 'Precipitation remains negligible or liquid across the'} ${hSpan} hours.`;
      narrative = S
        ? `In ${displayTown} (${meta.elev_m} m), air is ${snap.Tw <= -2 ? 'cold and wintry' : snap.Tw <= 0.8 ? 'right near the snow-rain line' : 'mild and above freezing'} (${fmt1(snap.T)}°C outside; snow turns to rain below roughly ${fzM} m). Over the next ${hSpan} hours, expect around ${fmt1(snSpan)} cm of fresh snow (${probPct}% chance, up to ${fmt1(q85Span)} cm max), leaving about ${fmt1(eodPack)} cm of snow on the ground. ${timingStr}`
        : `${displayTown} (${meta.elev_m} m) sits under a ${snap.Tw <= -2 ? 'crisp sub-zero' : snap.Tw <= 0.8 ? 'marginal wet-bulb' : 'mild above-freezing'} airmass (T ${fmt1(snap.T)}°C, Tw ${fmt1(snap.Tw)}°C, freezing level near ${fzM} m). Snow5 projects ${fmt1(snSpan)} cm over ${hSpan} hours (${probPct}% snow probability, Q85 upside ${fmt1(q85Span)} cm), ending with ${fmt1(eodPack)} cm simulated physical snowpack on the 1 km DEM. ${timingStr}`;
    }
  }

  return { alerts, narrative };
}
