import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_TOWN_META, DEM_BBOX, TOWN_ORDER, getTownDisplayName } from '../data/towns';
import {
  buildMinuteCastDayGroups,
  formatBucharestParts,
  inferMinuteCastStep,
  isFrozenPrecipHour,
} from './formatting';
import {
  buildDerivedTimelineFrame,
  buildOfflinePreviewBundle,
  buildOfflinePreviewGrid,
} from './previewGenerator';
import {
  buildEdgeCaseAlertsAndReport,
  getCurrentMeteorologySnapshot,
  getMinuteCastStatsForTown,
  resolveWeatherTheme,
} from './weatherLogic';

test('All 37 exact Carpathian towns exist with valid coordinates inside DEM_BBOX', () => {
  assert.equal(TOWN_ORDER.length, 37);
  assert.ok(TOWN_ORDER.includes('Starchiojd'));
  assert.ok(TOWN_ORDER.includes('Vf. Omu'));
  assert.ok(TOWN_ORDER.includes('Brasov'));
  assert.equal(getTownDisplayName('Brasov'), 'Brașov');
  assert.equal(getTownDisplayName('Starchiojd'), 'Starchiojd');
  assert.equal(getTownDisplayName('Intorsura Buzaului'), 'Întorsura Buzăului');

  for (const key of TOWN_ORDER) {
    const meta = DEFAULT_TOWN_META[key];
    assert.ok(meta, `Missing metadata for ${key}`);
    assert.ok(meta.lat >= DEM_BBOX.latMin && meta.lat <= DEM_BBOX.latMax, `${key} lat out of bbox`);
    assert.ok(meta.lon >= DEM_BBOX.lonMin && meta.lon <= DEM_BBOX.lonMax, `${key} lon out of bbox`);
  }
});

test('Europe/Bucharest date formatting and frozen phase detection work accurately', () => {
  const parts = formatBucharestParts('2026-01-15T12:00:00Z');
  assert.ok(parts);
  assert.equal(parts.timeHm, '14:00');
  assert.equal(parts.tz, 'EET');

  assert.equal(
    isFrozenPrecipHour({ snow_cm: 0.4, Tw: -1.2, snow_phase: 0.8 }),
    true
  );
  assert.equal(
    isFrozenPrecipHour({ snow_cm: 0, Tw: 3.4, snow_phase: 0.1 }),
    false
  );
});

test('Offline preview bundle generates 37 towns across all 4 horizons and derives timeline frames', () => {
  const bundle = buildOfflinePreviewBundle();
  assert.equal(Object.keys(bundle.minutecast.towns || {}).length, 37);
  assert.equal(Object.keys(bundle.daycast.towns_daily || {}).length, 37);
  assert.equal(Object.keys(bundle.weekcast.towns_daily || {}).length, 37);
  assert.equal(Object.keys(bundle.monthcast.towns_month || {}).length, 37);

  const mcHrs = bundle.minutecast.towns?.['Vf. Omu']?.hourly || [];
  assert.equal(mcHrs.length, 336);
  assert.equal(inferMinuteCastStep(bundle.minutecast), 336);

  const groups = buildMinuteCastDayGroups(mcHrs);
  assert.ok(groups.length >= 13);

  const stats72 = getMinuteCastStatsForTown(bundle.minutecast, 'Sinaia Oras', 72);
  assert.ok(stats72);
  assert.equal(stats72.hrs.length, 72);

  const grid = buildOfflinePreviewGrid('2026-01-15T12:00:00Z');
  assert.equal(grid.H, 100);
  assert.equal(grid.W, 120);

  const derivedFrame = buildDerivedTimelineFrame('hourly', 12, grid, bundle.minutecast, bundle.daycast);
  assert.ok(derivedFrame);
  assert.ok(derivedFrame.snowpack_cm);
  assert.ok(derivedFrame.snow_cm);
  assert.ok(derivedFrame.rain_mm);
  assert.equal(derivedFrame.snowpack_cm.length, 100 * 120);
});

test('Weather theme resolution and bilingual edge-case diagnostics work in EN and RO', () => {
  const bundle = buildOfflinePreviewBundle();
  const snap = getCurrentMeteorologySnapshot({
    mode: 'minutecast',
    stepHours: 24,
    selectedTown: 'Vf. Omu',
    hoveredHourIdx: 3,
    selectedDayIdx: 0,
    dataByMode: {
      minutecast: bundle.minutecast,
      daycast: bundle.daycast,
      weekcast: bundle.weekcast,
      monthcast: bundle.monthcast,
    },
  });
  const theme = resolveWeatherTheme(snap, bundle.minutecast.inversions);
  assert.ok(['calm', 'snow', 'frost', 'mist', 'rain', 'wind'].includes(theme));

  const reportEn = buildEdgeCaseAlertsAndReport({
    lang: 'en',
    simpleMode: false,
    mode: 'minutecast',
    stepHours: 24,
    selectedTown: 'Starchiojd',
    connected: false,
    dataByMode: {
      minutecast: bundle.minutecast,
      daycast: bundle.daycast,
      weekcast: bundle.weekcast,
      monthcast: bundle.monthcast,
    },
  });
  assert.ok(reportEn.alerts.length >= 1);
  assert.ok(reportEn.narrative.includes('Starchiojd'));

  const reportRo = buildEdgeCaseAlertsAndReport({
    lang: 'ro',
    simpleMode: true,
    mode: 'minutecast',
    stepHours: 24,
    selectedTown: 'Brasov',
    connected: true,
    dataByMode: {
      minutecast: bundle.minutecast,
      daycast: bundle.daycast,
      weekcast: bundle.weekcast,
      monthcast: bundle.monthcast,
    },
  });
  assert.ok(reportRo.narrative.includes('Brașov'));
});
