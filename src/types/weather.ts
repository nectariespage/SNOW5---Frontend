export type ForecastMode = 'minutecast' | 'daycast' | 'weekcast' | 'monthcast';
export type MinuteCastStep = 24 | 72 | 336;
export type Language = 'en' | 'ro';
export type WeatherTheme = 'calm' | 'snow' | 'frost' | 'mist' | 'rain' | 'wind';
export type TerrainLayerMode = 'precip' | 'snow' | 'elev';

export interface TownMeta {
  name: string;
  displayName: string;
  lat: number;
  lon: number;
  elev_m: number;
  county: string;
  terrain_class: string;
  terrain_class_ro: string;
  tpi_11km: number;
}

export interface HourlyPoint {
  hour_index: number;
  time_utc: string;
  T: number;
  Td: number;
  RH: number;
  Tw: number;
  prcp_mm: number;
  snow_phase: number;
  snow_cm: number;
  cum_snow_cm: number;
  snowpack_depth_cm: number;
  wind_speed: number;
  wind_direction: number;
  surface_pressure: number;
  cloud_cover_low: number;
  shortwave_radiation: number;
  bias_nudge_c: number;
  freezing_level_m?: number;
  snow_prob_day?: number;
}

export interface MinuteCastTown {
  snow_prob: number;
  snow_prob_24h?: number;
  alert: boolean;
  pred_snow_24h_cm: number;
  pred_snow_total_cm?: number;
  q85_24h_cm?: number;
  q85_upper_cm: number;
  prcp_total_mm?: number;
  cold_pool_nudge_c: number;
  bias_decay_tau_h: number;
  eod_snowpack_depth_cm: number;
  hourly_cm_24h?: number[];
  t_mean_24h_c: number;
  t_min_24h_c?: number;
  t_max_24h_c?: number;
  tw_mean_24h_c: number;
  hourly?: HourlyPoint[];
}

export interface DailyPoint {
  day_index: number;
  date: string;
  snow_prob: number;
  alert: boolean;
  fresh_snow_cm: number;
  cum_snow_cm: number;
  q85_upper_cm: number;
  snow_p10_cm: number;
  snow_p50_cm: number;
  snow_p90_cm: number;
  mc_spatial_p50_cm?: number;
  mc_spatial_p90_cm?: number;
  t_min_c: number;
  t_max_c: number;
  t_mean_c: number;
  tw_min_c?: number;
  tw_max_c?: number;
  tw_mean_c: number;
  prcp_mm: number;
  wind_max_ms: number;
  wind_mean_ms: number;
  wind_dir_dom_deg: number;
  cloud_cover_low_mean: number;
  shortwave_max_wm2: number;
  pressure_mean_hpa: number;
  freezing_level_m: number;
  eod_snowpack_depth_cm: number;
  daily_melt_cm: number;
  net_pack_change_cm: number;
  synoptic_confidence: number;
  dominant_phase?: string;
  ensemble_backed?: boolean;
  snow_prob_ens_mean?: number;
}

export interface MonthCastTown {
  month: number;
  month_name: string;
  year: number;
  days_in_month: number;
  thermal_regime: {
    blended_mean_t_c: number;
    blended_min_t_c: number;
    blended_max_t_c: number;
    blended_tw_mean_c: number;
    clim_mean_t_c: number;
    anomaly_c: number;
    expected_frost_days: number;
    expected_ice_days: number;
    clim_frost_days?: number;
    inversion_frequency_pct: number;
  };
  precip_snowfall: {
    projected_prcp_mm: number;
    clim_prcp_mm: number;
    prcp_pct_of_normal: number;
    projected_snow_cm: number;
    clim_snow_cm: number;
    snow_pct_of_normal: number;
    expected_snow_days: number;
    mean_slr: number;
  };
  snowpack_melt: {
    week1_eod_depth_cm: number;
    projected_month_end_depth_cm: number;
    estimated_melt_cm: number;
    persistence_index_pct: number;
    aspect_melt_factor?: number;
    balance_status: string;
  };
  wind_orographic_contrast: {
    mean_wind_ms: number;
    p95_wind_ms: number;
    orographic_precip_multiplier: number;
    cold_pool_basin_bias_c: number;
    elevation_tier: string;
  };
  operational_notes: {
    est_snow_load_kg_m2: number;
    mean_freezing_level_m: number;
    travel_risk: 'LOW' | 'MODERATE' | 'HIGH' | string;
    advisories: string[];
  };
}

export interface NwpFeedEntry {
  available: boolean;
  t_mean_c?: number;
  t_min_c?: number;
  t_max_c?: number;
  tw_mean_c?: number;
  prcp_24h_mm?: number;
  implied_snow_cm?: number;
  wind_max_ms?: number;
  pressure_hpa?: number;
  cloud_low_pct?: number;
  phase_verdict?: string;
  error?: string;
}

export interface TownFeedComparison {
  anm_live?: {
    station_name?: string;
    distance_km?: number;
    station_elev_m?: number;
    obs_temp_c?: number;
    elev_adj_temp_c?: number;
    obs_rh?: number;
    obs_tw_c?: number;
    obs_time_utc?: string;
    cold_pool_nudge_c?: number;
  };
  nwp?: Record<string, NwpFeedEntry>;
  era5_baseline?: {
    t_mean_c: number;
    t_std_c: number;
    tw_mean_c: number;
    prcp_24h_mm: number;
    snow_24h_cm: number;
  };
  v5_moe?: {
    snow_prob: number;
    alert: boolean;
    pred_snow_24h_cm: number;
    q85_upper_cm: number;
    cold_pool_nudge_c: number;
    t_mean_c: number;
    tw_mean_c: number;
  };
  divergence?: {
    t_spread_c: number;
    prcp_spread_mm: number;
    phase_disagreement: boolean;
  };
}

export interface FeedStatus {
  anm?: {
    source?: string;
    healthy?: boolean;
    is_fallback?: boolean;
    is_stale?: boolean;
    station_count?: number;
    warning?: string;
    primary_error?: string | null;
    obs_age_min?: number;
  };
  deterministic?: {
    source?: string;
    healthy?: boolean;
    degraded?: boolean;
    ok_count?: number;
    total_count?: number;
    model_errors?: Record<string, string>;
    padded_hours?: number;
    radar_gate_active?: boolean;
    warning?: string;
  };
  ensemble?: {
    source?: string;
    healthy?: boolean;
    degraded?: boolean;
    members?: number;
    families?: string[];
    warning?: string;
  };
  any_fallback?: boolean;
  any_stale?: boolean;
  degraded?: boolean;
}

export interface ForecastPayload {
  mode: string;
  step_hours?: number;
  n_days?: number;
  month?: number;
  month_name?: string;
  year?: number;
  days_in_month?: number;
  source?: string;
  generated_utc: string;
  elapsed_sec?: number;
  anm_stations_assimilated?: number;
  padded_hours?: number;
  deep_ensemble_merged?: boolean;
  deep_ensemble_generated_utc?: string;
  inversions?: {
    sinaia_campina_dt_c?: number;
    predeal_brasov_dt_c?: number;
  };
  regional_summary?: {
    ploiesti_to_omu_dt_c?: number;
    sinaia_to_campina_dt_c?: number;
    inversion_frequency_pct?: number;
    climatology_window?: string;
  };
  feed_status?: FeedStatus;
  feeds_comparison?: Record<string, TownFeedComparison>;
  town_meta?: Record<string, Partial<TownMeta>>;
  towns?: Record<string, MinuteCastTown>;
  towns_daily?: Record<string, DailyPoint[]>;
  towns_5d?: Record<string, DailyPoint[]>;
  towns_month?: Record<string, MonthCastTown>;
  minutecast?: ForecastPayload;
  fast_nowcast?: ForecastPayload;
  daycast?: ForecastPayload;
  weekcast?: ForecastPayload;
  monthcast?: ForecastPayload;
}

export interface GridTownPin {
  name: string;
  row: number;
  col: number;
  elev_m: number;
}

export interface SpatialGridData {
  H: number;
  W: number;
  lat_min: number;
  lat_max: number;
  lon_min: number;
  lon_max: number;
  elev_m: number[][];
  snowpack_cm?: number[][] | Float32Array;
  snow_p50_cm?: number[][] | Float32Array;
  rain_mm?: number[][] | Float32Array;
  snowpack_available?: boolean;
  grid_source?: string;
  grid_mode?: string;
  grid_generated_utc?: string;
  grid_age_hours?: number;
  is_stale?: boolean;
  town_pins?: GridTownPin[];
}

export interface TimelineFrame {
  index: number;
  label: string;
  time_utc?: string;
  snowpack_cm?: number[][] | Float32Array;
  snow_cm?: number[][] | Float32Array;
  rain_mm?: number[][] | Float32Array;
  derived?: boolean;
  maxIdx?: number;
}

export interface CacheEntryMeta {
  id: string;
  origin: 'disk' | 'browser' | 'kv';
  generated_utc: string;
  mode: string;
  step_hours?: number | null;
  source?: string;
  anm_stations_assimilated?: number;
  peak_snow_cm?: number;
  peak_town?: string;
  size_bytes?: number;
  payload?: ForecastPayload;
}

export interface BackendErrorInfo {
  code: string;
  title: string;
  message: string;
  stage?: string;
  fix_steps?: string[];
  traceback?: string;
  time?: string;
}

export interface KvCacheStatus {
  origin: 'live' | 'cache' | 'offline';
  updated_at_utc?: string | null;
  horizons?: string[];
  entries?: CacheEntryMeta[];
}

export interface MeteorologySnapshot {
  T: number;
  Tw: number;
  snowProb: number;
  snowRate: number;
  rainRate: number;
  windMs: number;
  windDir: number;
  cloudLow: number;
  rh: number;
  solar: number;
  nudge: number;
  packDepth: number;
}

export interface EdgeCaseAlert {
  level: 'warn' | 'danger' | 'info' | 'ok';
  title: string;
  tag: string;
  body: string;
}

export interface PushPreferences {
  towns: string[];
  heavySnowCm: number;
  rainOnSnow: boolean;
  valleyFrost: boolean;
  newRunReady: boolean;
  quietStartHour: number;
  quietEndHour: number;
  lang: Language;
}
