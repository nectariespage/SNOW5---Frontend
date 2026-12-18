import { DEFAULT_TOWN_META, DEM_BBOX, TOWN_ORDER } from '../data/towns';
import type {
  DailyPoint,
  ForecastPayload,
  HourlyPoint,
  MinuteCastTown,
  MonthCastTown,
  SpatialGridData,
  TimelineFrame,
  TownFeedComparison,
} from '../types/weather';

export function buildOfflinePreviewGrid(isoNow: string): SpatialGridData {
  const { H, W, latMin, latMax, lonMin, lonMax } = DEM_BBOX;
  const elev_m: number[][] = [];
  const snowpack_cm: number[][] = [];
  const snow_p50_cm: number[][] = [];
  const rain_mm: number[][] = [];

  for (let r = 0; r < H; r++) {
    const rowE: number[] = [];
    const rowS: number[] = [];
    const rowP: number[] = [];
    const rowR: number[] = [];
    const lat = latMax - (r / (H - 1)) * (latMax - latMin);
    for (let c = 0; c < W; c++) {
      const lon = lonMin + (c / (W - 1)) * (lonMax - lonMin);
      const ridgeBucegi = 2150 * Math.exp(-((lat - 45.43) ** 2 / 0.015 + (lon - 25.47) ** 2 / 0.018));
      const ridgeBaiu = 1480 * Math.exp(-((lat - 45.42) ** 2 / 0.022 + (lon - 25.63) ** 2 / 0.022));
      const ridgeCiucas = 1540 * Math.exp(-((lat - 45.52) ** 2 / 0.018 + (lon - 25.92) ** 2 / 0.020));
      const ridgePostavaru = 1350 * Math.exp(-((lat - 45.56) ** 2 / 0.014 + (lon - 25.56) ** 2 / 0.016));
      const ridgePiatra = 1420 * Math.exp(-((lat - 45.53) ** 2 / 0.012 + (lon - 25.24) ** 2 / 0.014));
      const valleyCut =
        -380 *
        Math.exp(-((lon - 25.55 - (45.45 - lat) * 0.35) ** 2) / 0.0016) *
        (lat > 45.15 && lat < 45.55 ? 1 : 0);
      const brasovBasin = -160 * Math.exp(-((lat - 45.65) ** 2 / 0.014 + (lon - 25.58) ** 2 / 0.024));
      const el = Math.round(
        Math.max(135, 210 + ridgeBucegi + ridgeBaiu + ridgeCiucas + ridgePostavaru + ridgePiatra + valleyCut + brasovBasin)
      );
      const sn = el > 1500 ? +((el - 1100) * 0.028).toFixed(1) : el > 800 ? +((el - 650) * 0.016).toFixed(1) : 0.0;
      const p50 = el > 750 ? +((el - 650) * 0.009).toFixed(1) : 0.0;
      const rn = el <= 680 ? +(0.8 + (680 - el) * 0.004).toFixed(1) : 0.0;
      rowE.push(el);
      rowS.push(sn);
      rowP.push(p50);
      rowR.push(rn);
    }
    elev_m.push(rowE);
    snowpack_cm.push(rowS);
    snow_p50_cm.push(rowP);
    rain_mm.push(rowR);
  }

  const town_pins = TOWN_ORDER.map((n) => {
    const m = DEFAULT_TOWN_META[n];
    const ri = Math.round(((latMax - m.lat) / (latMax - latMin)) * (H - 1));
    const ci = Math.round(((m.lon - lonMin) / (lonMax - lonMin)) * (W - 1));
    return { name: n, row: ri, col: ci, elev_m: m.elev_m };
  });

  return {
    H,
    W,
    lat_min: latMin,
    lat_max: latMax,
    lon_min: lonMin,
    lon_max: lonMax,
    elev_m,
    snowpack_cm,
    snow_p50_cm,
    rain_mm,
    snowpack_available: true,
    grid_source: 'preview',
    grid_mode: 'preview',
    grid_generated_utc: isoNow,
    grid_age_hours: 0,
    is_stale: false,
    town_pins,
  };
}

export function buildOfflinePreviewBundle(): {
  minutecast: ForecastPayload;
  daycast: ForecastPayload;
  weekcast: ForecastPayload;
  monthcast: ForecastPayload;
  feeds: { generated_utc: string; feed_status: Record<string, unknown>; towns: Record<string, TownFeedComparison> };
  grid: SpatialGridData;
} {
  const now = new Date();
  now.setUTCMinutes(0, 0, 0);
  const isoNow = now.toISOString();

  const makeHourly = (elev: number, hoursCount: number, seedBias: number): HourlyPoint[] => {
    const arr: HourlyPoint[] = [];
    let cumSnow = 0;
    let depth = elev > 1400 ? 34 : elev > 900 ? 14 : elev > 600 ? 5 : 0;
    for (let h = 0; h < hoursCount; h++) {
      const dt = new Date(now.getTime() + h * 3600000);
      const hrUtc = dt.getUTCHours();
      const diurnal = -2.1 * Math.cos((2 * Math.PI * (hrUtc - 2)) / 24);
      const lapse = -(elev - 500) * 0.0061;
      const basin = elev < 600 && seedBias < -0.5 ? seedBias * Math.exp(-h / 10) : 0;
      const synWave = -1.6 * Math.sin((2 * Math.PI * h) / 144);
      const t = +(1.6 + lapse + diurnal + basin + synWave - 0.008 * h).toFixed(1);
      const rh = Math.round(78 + 16 * Math.exp(-Math.pow((h % 24) - 10, 2) / 35));
      const td = +(t - (100 - rh) / 5.2).toFixed(1);
      const tw = +(t - (100 - rh) * 0.075).toFixed(1);
      const oro = 1 + Math.max(0, (elev - 400) / 2400);
      // Simultaneous snowy peaks (Sinaia/Predeal/Omu) + rainy foothills (Ploiesti/Campina) during active fronts!
      const storm =
        (h >= 0 && h <= 14) || (h >= 40 && h <= 48) || (h >= 114 && h <= 128) || (h >= 220 && h <= 234)
          ? (h <= 14 ? 1.15 : h <= 48 ? 0.75 : h <= 128 ? 0.95 : 0.85) * oro
          : 0.0;
      const phase = +(1 / (1 + Math.exp((tw - 0.35) / 0.55))).toFixed(3);
      const slr = Math.max(0.5, Math.min(2.15, 0.92 + 0.12 * Math.max(-2, -tw)));
      const snCm = +(storm * phase * slr * (tw <= 1.6 && storm >= 0.03 ? 1 : 0)).toFixed(2);
      cumSnow = +(cumSnow + snCm).toFixed(2);
      depth = Math.max(0, +(depth + snCm - (t > 0.5 ? 0.25 * t : 0.02)).toFixed(1));
      const wspd = +(3.4 + elev / 260 + (storm > 0 ? 2.4 : 0)).toFixed(1);
      const wdir = Math.round((315 + 15 * Math.sin(h / 7)) % 360);
      const pres = +(1016 * Math.exp(-elev / 8400) - (storm > 0 ? 6.5 : 0)).toFixed(1);
      const cloudLow = Math.round(storm > 0 ? 88 : elev < 650 ? 66 : 38);
      const solar = Math.round(Math.max(0, 260 * Math.sin((Math.PI * Math.max(0, hrUtc - 6)) / 10) * (1 - cloudLow / 120)));
      arr.push({
        hour_index: h,
        time_utc: dt.toISOString().slice(0, 16),
        T: t,
        Td: td,
        RH: rh,
        Tw: tw,
        prcp_mm: +storm.toFixed(2),
        snow_phase: phase,
        snow_cm: snCm,
        cum_snow_cm: cumSnow,
        snowpack_depth_cm: depth,
        wind_speed: wspd,
        wind_direction: wdir,
        surface_pressure: pres,
        cloud_cover_low: cloudLow,
        shortwave_radiation: solar,
        bias_nudge_c: +(seedBias * Math.exp(-h / 10)).toFixed(2),
      });
    }
    return arr;
  };

  const mcTowns: Record<string, MinuteCastTown> = {};
  const dcTowns: Record<string, DailyPoint[]> = {};
  const moTowns: Record<string, MonthCastTown> = {};
  const feedsTowns: Record<string, TownFeedComparison> = {};

  for (const tn of TOWN_ORDER) {
    const m = DEFAULT_TOWN_META[tn];
    const nudge =
      tn === 'Starchiojd' || tn === 'Brasov' || tn === 'Busteni' || tn === 'Intorsura Buzaului'
        ? -1.4
        : tn === 'Vf. Omu'
          ? -0.6
          : -0.3;
    const hrs = makeHourly(m.elev_m, 336, nudge);
    const sn24 = +hrs.slice(0, 24).reduce((a, b) => a + b.snow_cm, 0).toFixed(1);
    const snTot = +hrs.reduce((a, b) => a + b.snow_cm, 0).toFixed(1);
    const prob = +Math.min(0.96, Math.max(0.06, sn24 >= 0.5 ? 0.54 + m.elev_m / 5200 : 0.08 + m.elev_m / 9000)).toFixed(3);
    const q85_24 = sn24 >= 0.4 ? +(sn24 * 1.24 + 0.3).toFixed(1) : 0.0;
    const q85_336 =
      snTot >= 0.4
        ? +Math.max(snTot * 1.18 + 0.3, snTot + Math.sqrt(14 + 9.1) * Math.max(0, q85_24 - sn24) * 0.45).toFixed(1)
        : 0.0;
    const probTot = +Math.min(0.96, Math.max(prob, snTot >= 0.5 ? 0.62 + m.elev_m / 5200 : prob)).toFixed(3);

    mcTowns[tn] = {
      snow_prob: probTot,
      snow_prob_24h: prob,
      alert: snTot >= 0.5 && probTot >= 0.38,
      pred_snow_24h_cm: sn24,
      pred_snow_total_cm: snTot,
      q85_24h_cm: q85_24,
      q85_upper_cm: q85_336,
      prcp_total_mm: +hrs.reduce((a, b) => a + b.prcp_mm, 0).toFixed(1),
      cold_pool_nudge_c: nudge,
      bias_decay_tau_h: 9.0,
      eod_snowpack_depth_cm: hrs[hrs.length - 1].snowpack_depth_cm,
      hourly_cm_24h: hrs.slice(0, 24).map((x) => x.snow_cm),
      t_mean_24h_c: +(hrs.slice(0, 24).reduce((a, b) => a + b.T, 0) / 24).toFixed(1),
      tw_mean_24h_c: +(hrs.slice(0, 24).reduce((a, b) => a + b.Tw, 0) / 24).toFixed(1),
      hourly: hrs,
    };

    const days: DailyPoint[] = [];
    let cumW = 0;
    let prevPack = m.elev_m > 1400 ? 34 : m.elev_m > 900 ? 14 : 4;
    for (let d = 0; d < 7; d++) {
      const dt = new Date(now.getTime() + d * 86400000);
      const dateStr = dt.toISOString().slice(0, 10);
      const baseT = +(1.2 - (m.elev_m - 500) * 0.0061 - 0.5 * Math.sin(d * 1.1)).toFixed(1);
      const prcp = d === 0 || d === 2 || d === 5 ? +(7.5 * (1 + m.elev_m / 2400)).toFixed(1) : 0.4;
      const phase = baseT <= 0.5 ? 0.92 : baseT <= 2.1 ? 0.45 : 0.05;
      const fresh = prcp >= 0.75 ? +(prcp * phase * (baseT < -2 ? 1.35 : 0.95)).toFixed(1) : 0.0;
      cumW = +(cumW + fresh).toFixed(1);
      const melt = +(baseT > 0.5 ? Math.min(prevPack, baseT * 0.9) : 0.2).toFixed(1);
      const eod = Math.max(0, +(prevPack + fresh - melt).toFixed(1));
      const netChg = +(eod - prevPack).toFixed(1);
      prevPack = eod;
      days.push({
        day_index: d + 1,
        date: dateStr,
        snow_prob: +Math.min(0.95, phase * (prcp >= 0.75 ? 0.88 : 0.14)).toFixed(3),
        alert: fresh >= 0.5 && phase >= 0.45,
        fresh_snow_cm: fresh,
        cum_snow_cm: cumW,
        q85_upper_cm: fresh > 0 ? +(fresh * 1.24).toFixed(1) : 0.0,
        snow_p10_cm: fresh > 0 ? +(fresh * 0.65).toFixed(1) : 0.0,
        snow_p50_cm: fresh,
        snow_p90_cm: fresh > 0 ? +(fresh * 1.38).toFixed(1) : 0.0,
        mc_spatial_p50_cm: fresh,
        mc_spatial_p90_cm: fresh > 0 ? +(fresh * 1.28).toFixed(1) : 0.0,
        t_min_c: +(baseT - 3.4).toFixed(1),
        t_max_c: +(baseT + 3.2).toFixed(1),
        t_mean_c: baseT,
        tw_min_c: +(baseT - 4.1).toFixed(1),
        tw_max_c: +(baseT + 1.7).toFixed(1),
        tw_mean_c: +(baseT - 1.1).toFixed(1),
        prcp_mm: prcp,
        wind_max_ms: +(4.5 + m.elev_m / 240 + (d === 2 ? 3.0 : 0)).toFixed(1),
        wind_mean_ms: +(2.6 + m.elev_m / 360).toFixed(1),
        wind_dir_dom_deg: 315,
        cloud_cover_low_mean: prcp > 2 ? 86 : 44,
        shortwave_max_wm2: prcp > 2 ? 120 : 280,
        pressure_mean_hpa: +(1015 * Math.exp(-m.elev_m / 8400)).toFixed(1),
        freezing_level_m: Math.round(Math.max(0, m.elev_m + Math.max(0, baseT - 1.1) / 0.0065)),
        eod_snowpack_depth_cm: eod,
        daily_melt_cm: melt,
        net_pack_change_cm: netChg,
        synoptic_confidence: +Math.max(0.38, 0.94 - d * 0.08).toFixed(2),
        dominant_phase: prcp < 0.75 ? 'Dry / Cold' : fresh >= 0.4 ? 'Snow' : 'Rain / Mix',
      });
    }
    dcTowns[tn] = days;

    const climT = +(1.6 - (m.elev_m - 300) * 0.0058).toFixed(1);
    const blendT = +(climT - 0.8).toFixed(1);
    const climSnow = +(18 + m.elev_m * 0.036).toFixed(1);
    const projSnow = +(climSnow * 1.18).toFixed(1);
    moTowns[tn] = {
      month: 12,
      month_name: 'December',
      year: 2026,
      days_in_month: 31,
      thermal_regime: {
        blended_mean_t_c: blendT,
        blended_min_t_c: +(blendT - 3.6).toFixed(1),
        blended_max_t_c: +(blendT + 3.1).toFixed(1),
        blended_tw_mean_c: +(blendT - 1.2).toFixed(1),
        clim_mean_t_c: climT,
        anomaly_c: -0.8,
        expected_frost_days: Math.min(31, Math.round(18 + m.elev_m / 180)),
        expected_ice_days: Math.min(31, Math.round(5 + m.elev_m / 110)),
        clim_frost_days: Math.round(17 + m.elev_m / 190),
        inversion_frequency_pct: 22.8,
      },
      precip_snowfall: {
        projected_prcp_mm: +(54 + m.elev_m * 0.03).toFixed(1),
        clim_prcp_mm: +(48 + m.elev_m * 0.025).toFixed(1),
        prcp_pct_of_normal: 114,
        projected_snow_cm: projSnow,
        clim_snow_cm: climSnow,
        snow_pct_of_normal: 118,
        expected_snow_days: Math.min(24, Math.round(6 + m.elev_m / 190)),
        mean_slr: +(0.92 + 0.12 * Math.max(0, -blendT)).toFixed(2),
      },
      snowpack_melt: {
        week1_eod_depth_cm: days[6].eod_snowpack_depth_cm,
        projected_month_end_depth_cm: +(days[6].eod_snowpack_depth_cm * 1.15).toFixed(1),
        estimated_melt_cm: +(m.elev_m > 1200 ? 3.2 : 9.4).toFixed(1),
        persistence_index_pct: Math.round(Math.min(100, 35 + m.elev_m / 26)),
        aspect_melt_factor: 0.94,
        balance_status: m.elev_m >= 800 ? 'Accumulating' : 'Near Equilibrium',
      },
      wind_orographic_contrast: {
        mean_wind_ms: +(2.8 + m.elev_m / 380).toFixed(1),
        p95_wind_ms: +(6.8 + m.elev_m / 170).toFixed(1),
        orographic_precip_multiplier: +Math.min(1.8, 0.95 + m.elev_m / 2800).toFixed(2),
        cold_pool_basin_bias_c: nudge,
        elevation_tier: m.elev_m > 1600 ? 'Alpine' : m.elev_m >= 800 ? 'Mid-Mountain' : 'Lowland / Valley',
      },
      operational_notes: {
        est_snow_load_kg_m2: +(days[6].eod_snowpack_depth_cm * 1.45).toFixed(1),
        mean_freezing_level_m: Math.round(Math.max(0, m.elev_m + Math.max(0, blendT - 1) / 0.0065)),
        travel_risk: m.elev_m >= 900 ? 'MODERATE' : 'LOW',
        advisories: [
          m.elev_m >= 1600
            ? 'Preview mode: Alpine rime & wind-slab drift expected on Bucegi plateau.'
            : 'Preview mode: Connect homelab or KV Worker for live ANM + NWP feeds.',
        ],
      },
    };

    const t24 = mcTowns[tn].t_mean_24h_c;
    const tw24 = mcTowns[tn].tw_mean_24h_c;
    feedsTowns[tn] = {
      anm_live: {
        station_name: m.displayName,
        distance_km: 0.5,
        station_elev_m: m.elev_m,
        obs_temp_c: +(t24 + nudge * 0.4).toFixed(1),
        elev_adj_temp_c: +(t24 + nudge * 0.4).toFixed(1),
        obs_rh: 88,
        obs_tw_c: +(tw24 + nudge * 0.4).toFixed(1),
        obs_time_utc: isoNow,
        cold_pool_nudge_c: nudge,
      },
      nwp: {
        ecmwf_ifs025: {
          available: true,
          t_mean_c: t24,
          t_min_c: +(t24 - 2.6).toFixed(1),
          t_max_c: +(t24 + 2.4).toFixed(1),
          tw_mean_c: tw24,
          prcp_24h_mm: 10.4,
          implied_snow_cm: +(sn24 * 1.05).toFixed(1),
          wind_max_ms: 6.4,
          pressure_hpa: 922,
          cloud_low_pct: 82,
          phase_verdict: tw24 <= 0.4 ? 'Snow' : 'Mixed',
        },
        icon_eu: {
          available: true,
          t_mean_c: +(t24 - 0.7).toFixed(1),
          t_min_c: +(t24 - 3.3).toFixed(1),
          t_max_c: +(t24 + 1.6).toFixed(1),
          tw_mean_c: +(tw24 - 0.5).toFixed(1),
          prcp_24h_mm: 11.6,
          implied_snow_cm: +(sn24 * 1.18).toFixed(1),
          wind_max_ms: 7.4,
          pressure_hpa: 921,
          cloud_low_pct: 88,
          phase_verdict: tw24 <= 0.8 ? 'Snow' : 'Mixed',
        },
        icon_seamless: {
          available: true,
          t_mean_c: +(t24 - 0.5).toFixed(1),
          t_min_c: +(t24 - 3.1).toFixed(1),
          t_max_c: +(t24 + 1.8).toFixed(1),
          tw_mean_c: +(tw24 - 0.4).toFixed(1),
          prcp_24h_mm: 11.2,
          implied_snow_cm: +(sn24 * 1.15).toFixed(1),
          wind_max_ms: 7.1,
          pressure_hpa: 921,
          cloud_low_pct: 86,
          phase_verdict: tw24 <= 0.8 ? 'Snow' : 'Mixed',
        },
        gfs_seamless: {
          available: true,
          t_mean_c: +(t24 + 0.8).toFixed(1),
          t_min_c: +(t24 - 1.9).toFixed(1),
          t_max_c: +(t24 + 3.0).toFixed(1),
          tw_mean_c: +(tw24 + 0.6).toFixed(1),
          prcp_24h_mm: 8.6,
          implied_snow_cm: +(sn24 * 0.78).toFixed(1),
          wind_max_ms: 5.9,
          pressure_hpa: 923,
          cloud_low_pct: 74,
          phase_verdict: tw24 <= 0.1 ? 'Snow' : 'Rain',
        },
      },
      era5_baseline: {
        t_mean_c: moTowns[tn].thermal_regime.clim_mean_t_c,
        t_std_c: 3.9,
        tw_mean_c: +(moTowns[tn].thermal_regime.clim_mean_t_c - 1.2).toFixed(1),
        prcp_24h_mm: 2.1,
        snow_24h_cm: +(m.elev_m > 900 ? 1.8 : 0.4),
      },
      v5_moe: {
        snow_prob: prob,
        alert: mcTowns[tn].alert,
        pred_snow_24h_cm: sn24,
        q85_upper_cm: q85_24,
        cold_pool_nudge_c: nudge,
        t_mean_c: t24,
        tw_mean_c: tw24,
      },
      divergence: {
        t_spread_c: 1.5,
        prcp_spread_mm: 3.0,
        phase_disagreement: tw24 > -0.2 && tw24 < 0.8,
      },
    };
  }

  const previewFeedStatus = {
    anm: {
      source: 'offline_preview',
      healthy: false,
      is_fallback: false,
      is_stale: false,
      station_count: 37,
      warning: 'Offline preview mode — displaying synthesized Carpathian dataset.',
      primary_error: null,
      obs_age_min: 0,
    },
    deterministic: { source: 'offline_preview', healthy: false, degraded: false, ok_count: 4, total_count: 4, model_errors: {}, padded_hours: 0, radar_gate_active: false },
    ensemble: { source: 'offline_preview', healthy: false, degraded: false, members: 0, families: [] },
    any_fallback: false,
    any_stale: false,
    degraded: false,
  };

  return {
    minutecast: {
      mode: 'minutecast',
      step_hours: 336,
      source: 'preview',
      generated_utc: isoNow,
      elapsed_sec: 0,
      anm_stations_assimilated: 37,
      padded_hours: 0,
      inversions: { sinaia_campina_dt_c: -2.1, predeal_brasov_dt_c: -1.4 },
      feed_status: previewFeedStatus,
      feeds_comparison: feedsTowns,
      town_meta: DEFAULT_TOWN_META,
      towns: mcTowns,
    },
    daycast: {
      mode: 'daycast',
      n_days: 7,
      source: 'preview',
      deep_ensemble_merged: false,
      generated_utc: isoNow,
      elapsed_sec: 0,
      anm_stations_assimilated: 37,
      padded_hours: 0,
      inversions: { sinaia_campina_dt_c: -2.1, predeal_brasov_dt_c: -1.4 },
      feed_status: previewFeedStatus,
      feeds_comparison: feedsTowns,
      town_meta: DEFAULT_TOWN_META,
      towns_daily: dcTowns,
    },
    weekcast: {
      mode: 'weekcast',
      n_days: 7,
      source: 'preview',
      deep_ensemble_merged: false,
      generated_utc: isoNow,
      elapsed_sec: 0,
      anm_stations_assimilated: 37,
      padded_hours: 0,
      inversions: { sinaia_campina_dt_c: -2.1, predeal_brasov_dt_c: -1.4 },
      feed_status: previewFeedStatus,
      feeds_comparison: feedsTowns,
      town_meta: DEFAULT_TOWN_META,
      towns_daily: dcTowns,
    },
    monthcast: {
      mode: 'monthcast',
      month: 12,
      month_name: 'December',
      year: 2026,
      days_in_month: 31,
      source: 'preview',
      generated_utc: isoNow,
      elapsed_sec: 0,
      regional_summary: {
        ploiesti_to_omu_dt_c: -12.8,
        sinaia_to_campina_dt_c: -2.0,
        inversion_frequency_pct: 22.8,
        climatology_window: '1995-2022 ERA5 Baseline (Preview)',
      },
      town_meta: DEFAULT_TOWN_META,
      towns_month: moTowns,
    },
    feeds: { generated_utc: isoNow, feed_status: previewFeedStatus, towns: feedsTowns },
    grid: buildOfflinePreviewGrid(isoNow),
  };
}

export function buildDerivedTimelineFrame(
  horizon: 'hourly' | 'daily',
  idx: number,
  grid: SpatialGridData | null,
  mcData: ForecastPayload | null,
  dailyData: ForecastPayload | null
): TimelineFrame | null {
  if (!grid || !grid.elev_m) return null;
  const H = grid.H;
  const W = grid.W;
  const latMin = grid.lat_min ?? DEM_BBOX.latMin;
  const latMax = grid.lat_max ?? DEM_BBOX.latMax;
  const lonMin = grid.lon_min ?? DEM_BBOX.lonMin;
  const lonMax = grid.lon_max ?? DEM_BBOX.lonMax;
  const nPx = H * W;
  const pack = new Float32Array(nPx);
  const snow = new Float32Array(nPx);
  const rain = new Float32Array(nPx);

  const mcTowns = mcData?.towns || {};
  const dcTowns = dailyData?.towns_daily || {};
  const pins: { rPos: number; cPos: number; elev: number; pV: number; sV: number; rV: number }[] = [];
  let label = horizon === 'hourly' ? `H+${String(idx).padStart(2, '0')}` : `Day ${idx + 1}`;

  for (const tn of TOWN_ORDER) {
    const m = DEFAULT_TOWN_META[tn];
    if (!m) continue;
    let pV = 0;
    let sV = 0;
    let rV = 0;
    if (horizon === 'hourly') {
      const h = mcTowns[tn]?.hourly?.[idx];
      if (!h) continue;
      if (h.time_utc) label = h.time_utc;
      pV = Number(h.snowpack_depth_cm || 0);
      sV = Number(h.snow_cm || 0);
      rV = Math.max(0, Number(h.prcp_mm || 0) * (1 - Number(h.snow_phase || 0)));
    } else {
      const d = dcTowns[tn]?.[idx];
      if (!d) continue;
      if (d.date) label = d.date;
      pV = Number(d.eod_snowpack_depth_cm || 0);
      sV = Number(d.fresh_snow_cm || 0);
      const approxSnowMm = sV / 1.3;
      rV = d.tw_mean_c > 0.4 ? Math.max(0, Number(d.prcp_mm || 0) - approxSnowMm) : 0;
    }
    const rPos = ((latMax - m.lat) / (latMax - latMin)) * (H - 1);
    const cPos = ((m.lon - lonMin) / (lonMax - lonMin)) * (W - 1);
    pins.push({ rPos, cPos, elev: m.elev_m, pV, sV, rV });
  }
  if (!pins.length) return null;

  const elevGrid = grid.elev_m;
  for (let r = 0; r < H; r++) {
    const eRow = elevGrid[r];
    for (let c = 0; c < W; c++) {
      const el = Number(eRow[c]);
      let wSum = 0;
      let pAcc = 0;
      let sAcc = 0;
      let rAcc = 0;
      for (let k = 0; k < pins.length; k++) {
        const pk = pins[k];
        const dr = (r - pk.rPos) / 14;
        const dc = (c - pk.cPos) / 14;
        const dz = (el - pk.elev) / 360;
        const w = 1 / (dr * dr + dc * dc + dz * dz + 0.08);
        wSum += w;
        pAcc += w * pk.pV;
        sAcc += w * pk.sV;
        rAcc += w * pk.rV;
      }
      const i = r * W + c;
      pack[i] = pAcc / wSum;
      snow[i] = sAcc / wSum;
      rain[i] = rAcc / wSum;
    }
  }
  return { index: idx, label, time_utc: label, snowpack_cm: pack, snow_cm: snow, rain_mm: rain, derived: true };
}
