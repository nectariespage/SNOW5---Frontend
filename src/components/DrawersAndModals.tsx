import { useEffect, useMemo, useState } from 'react';
import { Bell, Download, HardDrive, RefreshCw, ShieldAlert, Smartphone, Trash2, X } from 'lucide-react';
import { TOWN_ORDER, getTownDisplayName } from '../data/towns';
import type { Translations } from '../i18n/translations';
import type {
  CacheEntryMeta,
  FeedStatus,
  ForecastPayload,
  HourlyPoint,
  Language,
  PushPreferences,
} from '../types/weather';
import type { PWAInstallState } from '../hooks/usePWAInstall';
import { fmt1 } from '../utils/formatting';
import {
  getNotificationPermissionState,
  subscribeToSnow5Push,
  triggerLocalTestAlert,
  unsubscribeSnow5Push,
} from '../utils/pushNotifications';

function useEscapeClose(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
}

interface CacheDrawerProps {
  open: boolean;
  onClose: () => void;
  entries: CacheEntryMeta[];
  onLoadEntry: (entry: CacheEntryMeta) => void;
  onDeleteEntry: (id: string) => void;
  onClearBrowser: () => void;
  lang: Language;
  t: Translations;
}

export function CacheArchiveDrawer({
  open,
  onClose,
  entries,
  onLoadEntry,
  onDeleteEntry,
  onClearBrowser,
  lang,
  t,
}: CacheDrawerProps) {
  const [search, setSearch] = useState('');
  const [horizonFilter, setHorizonFilter] = useState('all');
  const [originFilter, setOriginFilter] = useState('all');
  const [inspected, setInspected] = useState<CacheEntryMeta | null>(null);

  useEscapeClose(open, onClose);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (horizonFilter !== 'all' && e.mode !== horizonFilter) return false;
      if (originFilter !== 'all' && e.origin !== originFilter) return false;
      if (q && !`${e.mode} ${e.generated_utc} ${e.peak_town || ''} ${e.source || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [entries, search, horizonFilter, originFilter]);

  if (!open) return null;

  const downloadJson = (entry: CacheEntryMeta) => {
    const blob = new Blob([JSON.stringify(entry.payload || entry, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `snow5-${entry.mode}-${entry.generated_utc.slice(0, 16)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-label={t.actions.jsonCache}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl h-full snow-card flex flex-col border-l border-[var(--border-subtle)] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-sky-300" />
            <h2 className="text-base font-semibold">{t.actions.jsonCache}</h2>
            <span className="text-xs font-mono-num text-[var(--text-muted)]">({filtered.length})</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            aria-label={t.actions.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-[var(--border-subtle)] space-y-2.5">
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'ro' ? 'Caută după mod, dată, vârf...' : 'Search horizon, timestamp, peak town...'}
              className="flex-1 min-w-44 px-3 py-1.5 rounded-lg bg-slate-900/70 border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent)]"
            />
            <select
              value={horizonFilter}
              onChange={(e) => setHorizonFilter(e.target.value)}
              aria-label="Filter horizon"
              className="px-2.5 py-1.5 rounded-lg bg-slate-900/70 border border-[var(--border-subtle)] text-xs"
            >
              <option value="all">{t.charts.allDays}</option>
              <option value="minutecast">MinuteCast</option>
              <option value="daycast">DayCast</option>
              <option value="weekcast">WeekCast</option>
              <option value="monthcast">MonthCast</option>
            </select>
            <select
              value={originFilter}
              onChange={(e) => setOriginFilter(e.target.value)}
              aria-label="Filter origin"
              className="px-2.5 py-1.5 rounded-lg bg-slate-900/70 border border-[var(--border-subtle)] text-xs"
            >
              <option value="all">All</option>
              <option value="kv">KV</option>
              <option value="browser">IndexedDB</option>
              <option value="disk">Disk</option>
            </select>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClearBrowser}
              className="text-xs text-rose-300 hover:text-rose-200 cursor-pointer flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {lang === 'ro' ? 'Golește arhiva locală' : 'Clear Local Archive'}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {filtered.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] text-center py-10">
              {lang === 'ro' ? 'Niciun snapshot salvat încă.' : 'No archived forecast runs found.'}
            </p>
          ) : (
            filtered.map((entry) => (
              <div key={entry.id} className="snow-card-elevated rounded-xl p-3 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold uppercase text-sky-300">{entry.mode}</span>
                    {entry.step_hours && <span className="ml-1.5 font-mono-num text-[var(--text-muted)]">({entry.step_hours}h)</span>}
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono-num uppercase">
                      {entry.origin}
                    </span>
                  </div>
                  <span className="font-mono-num text-[11px] text-[var(--text-muted)]">{entry.generated_utc}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                  <span>
                    {entry.peak_town ? `${getTownDisplayName(entry.peak_town)}: ${fmt1(entry.peak_snow_cm)} cm` : entry.source || 'snapshot'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onLoadEntry(entry)}
                      className="px-2 py-1 rounded bg-[var(--accent)]/20 text-sky-200 hover:bg-[var(--accent)]/30 cursor-pointer"
                    >
                      {lang === 'ro' ? 'Încarcă' : 'Load'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspected(inspected?.id === entry.id ? null : entry)}
                      className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 cursor-pointer"
                    >
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadJson(entry)}
                      className="p-1 rounded hover:bg-white/10 cursor-pointer"
                      aria-label="Download JSON"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteEntry(entry.id)}
                      className="p-1 rounded hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                      aria-label="Delete snapshot"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {inspected?.id === entry.id && (
                  <pre className="p-2.5 rounded-lg bg-slate-950/90 text-[10px] font-mono-num overflow-x-auto max-h-48 text-slate-300">
                    {JSON.stringify(entry.payload || entry, null, 2).slice(0, 3500)}
                  </pre>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

interface DiagnosticsDrawerProps {
  open: boolean;
  onClose: () => void;
  connected: boolean;
  kvOrigin: string;
  feedStatus?: FeedStatus;
  logs: string[];
  runningEngine: boolean;
  onRunEngine: () => void;
  onRefreshLogs: () => void;
  lang: Language;
  t: Translations;
}

export function DiagnosticsLogsDrawer({
  open,
  onClose,
  connected,
  kvOrigin,
  feedStatus,
  logs,
  runningEngine,
  onRunEngine,
  onRefreshLogs,
  lang,
  t,
}: DiagnosticsDrawerProps) {
  useEscapeClose(open, onClose);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-label={t.actions.diagnostics}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl h-full snow-card flex flex-col border-l border-[var(--border-subtle)] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-300" />
            <h2 className="text-base font-semibold">{t.actions.diagnostics}</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer" aria-label={t.actions.close}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto flex-1 text-xs">
          <div className="snow-card-elevated rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{lang === 'ro' ? 'Stare Conectivitate' : 'Pipeline Connectivity'}</span>
              <span className={`px-2 py-0.5 rounded-full font-mono-num text-[11px] ${connected ? 'bg-emerald-500/20 text-emerald-200' : 'bg-amber-500/20 text-amber-200'}`}>
                {connected ? t.status.livePc : kvOrigin === 'cache' ? t.status.kvCache : t.status.offlinePreview}
              </span>
            </div>
            <p className="text-[var(--text-secondary)]">
              {connected
                ? lang === 'ro'
                  ? 'Tunelul către snow5_backend.py este activ. Puteți declanșa o rulare completă sau reîmprospăta fluxurile.'
                  : 'Homelab tunnel is active. You can trigger fresh Python MoE runs or stream live diagnostics.'
                : lang === 'ro'
                  ? 'PC-ul din homelab este offline; interfața folosește cache-ul serverless KV și IndexedDB.'
                  : 'Homelab PC is offline; Snow5 serves persisted Cloudflare KV & local IndexedDB snapshots cleanly.'}
            </p>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={!connected || runningEngine}
                onClick={onRunEngine}
                className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold disabled:opacity-45 cursor-pointer"
              >
                {runningEngine ? t.actions.running : t.actions.runEngine}
              </button>
              <button
                type="button"
                onClick={onRefreshLogs}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-white/5 cursor-pointer flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {lang === 'ro' ? 'Reîncarcă Jurnale' : 'Refresh Logs'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="snow-card-elevated rounded-xl p-3">
              <div className="text-[11px] text-[var(--text-muted)]">ANM Stations</div>
              <div className="font-semibold mt-0.5">{feedStatus?.anm?.station_count ?? 8} active</div>
              <div className="text-[11px] text-[var(--text-secondary)]">{feedStatus?.anm?.source || 'MeteoGate'}</div>
            </div>
            <div className="snow-card-elevated rounded-xl p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Deterministic NWP</div>
              <div className="font-semibold mt-0.5">
                {feedStatus?.deterministic?.ok_count ?? 4}/{feedStatus?.deterministic?.total_count ?? 4} feeds
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">IFS · ICON · GFS</div>
            </div>
            <div className="snow-card-elevated rounded-xl p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Ensemble</div>
              <div className="font-semibold mt-0.5">{feedStatus?.ensemble?.members ?? 122} members</div>
              <div className="text-[11px] text-[var(--text-secondary)]">ECMWF · ICON · GEFS</div>
            </div>
          </div>

          <div className="snow-card-elevated rounded-xl p-3 space-y-2">
            <div className="font-semibold">{lang === 'ro' ? 'Jurnal Rulări Recente' : 'Engine Run Log'}</div>
            <pre className="p-2.5 rounded-lg bg-slate-950/90 text-[11px] font-mono-num text-slate-300 overflow-x-auto max-h-64 whitespace-pre-wrap">
              {logs.length ? logs.join('\n') : lang === 'ro' ? 'Nicio înregistrare disponibilă offline.' : 'No live log lines available in offline/KV mode.'}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}

interface PushAndPwaModalProps {
  open: boolean;
  onClose: () => void;
  prefs: PushPreferences;
  onUpdatePrefs: (next: PushPreferences) => void;
  pwaState: PWAInstallState;
  selectedTown: string;
  selectedTownSnowCm: number;
  lang: Language;
  t: Translations;
  onToast: (title: string, body: string) => void;
}

export function PushAndPwaModal({
  open,
  onClose,
  prefs,
  onUpdatePrefs,
  pwaState,
  selectedTown,
  selectedTownSnowCm,
  lang,
  t,
  onToast,
}: PushAndPwaModalProps) {
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const perm = getNotificationPermissionState();
  useEscapeClose(open, onClose);

  if (!open) return null;

  const toggleTown = (tk: string) => {
    const exists = prefs.towns.includes(tk);
    const nextTowns = exists ? prefs.towns.filter((x) => x !== tk) : [...prefs.towns, tk];
    onUpdatePrefs({ ...prefs, towns: nextTowns.length ? nextTowns : [tk] });
  };

  const handleSubscribe = async () => {
    setBusy(true);
    const res = await subscribeToSnow5Push({ ...prefs, lang }, lang);
    setStatusMsg(res.message);
    setBusy(false);
    if (res.ok) onToast(t.push.title, res.message);
  };

  const handleUnsubscribe = async () => {
    setBusy(true);
    const res = await unsubscribeSnow5Push(lang);
    setStatusMsg(res.message);
    setBusy(false);
  };

  const handleTest = async () => {
    const ok = await triggerLocalTestAlert(getTownDisplayName(selectedTown), selectedTownSnowCm, lang);
    setStatusMsg(
      ok
        ? lang === 'ro'
          ? 'Notificare de test afișată.'
          : 'Test notification dispatched.'
        : t.push.statusDenied
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-label={t.push.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] snow-card rounded-2xl border border-[var(--border-subtle)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-300" />
            <h2 className="text-base font-semibold">{t.push.title}</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer" aria-label={t.actions.close}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          <p className="text-[var(--text-secondary)] leading-relaxed">{t.push.subtitle}</p>

          {/* PWA Installation Box */}
          <div className="snow-card-elevated rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-4 h-4 text-sky-300 shrink-0" />
              <div>
                <div className="font-semibold">{t.push.pwaInstallTitle}</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {pwaState.isInstalled
                    ? t.push.pwaInstalled
                    : pwaState.isIosSafari
                      ? t.push.iosGuideBody
                      : lang === 'ro'
                        ? 'Funcționează instantaneu și offline din meniul dispozitivului.'
                        : 'Install Snow5 on desktop or mobile for instant offline mountain forecasts.'}
                </div>
              </div>
            </div>
            {pwaState.canInstall && (
              <button
                type="button"
                onClick={() => pwaState.install()}
                className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold cursor-pointer whitespace-nowrap"
              >
                {t.actions.installApp}
              </button>
            )}
          </div>

          {/* Push Controls & Status */}
          <div className="snow-card-elevated rounded-xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {lang === 'ro' ? 'Stare Notificări:' : 'Permission Status:'}{' '}
                <span className="font-mono-num text-amber-300">{perm}</span>
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSubscribe}
                  className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold cursor-pointer whitespace-nowrap"
                >
                  {t.push.enableBtn}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleTest}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-white/5 cursor-pointer whitespace-nowrap"
                >
                  {t.push.testBtn}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleUnsubscribe}
                  className="px-3 py-1.5 rounded-lg border border-rose-400/30 text-rose-200 hover:bg-rose-500/10 cursor-pointer whitespace-nowrap"
                >
                  {t.push.disableBtn}
                </button>
              </div>
            </div>
            {statusMsg && <div className="text-sky-300 font-medium">{statusMsg}</div>}
          </div>

          {/* Thresholds & Quiet Hours */}
          <div className="snow-card-elevated rounded-xl p-3.5 space-y-3">
            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="snow-threshold-range" className="font-medium">
                  {t.push.heavySnowTrigger}
                </label>
                <span className="font-mono-num text-sky-300">{prefs.heavySnowCm} cm</span>
              </div>
              <input
                id="snow-threshold-range"
                type="range"
                min={2}
                max={40}
                value={prefs.heavySnowCm}
                onChange={(e) => onUpdatePrefs({ ...prefs, heavySnowCm: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.rainOnSnow}
                  onChange={(e) => onUpdatePrefs({ ...prefs, rainOnSnow: e.target.checked })}
                />
                <span>{t.push.rainOnSnowTrigger}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.valleyFrost}
                  onChange={(e) => onUpdatePrefs({ ...prefs, valleyFrost: e.target.checked })}
                />
                <span>{t.push.valleyFrostTrigger}</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.newRunReady}
                  onChange={(e) => onUpdatePrefs({ ...prefs, newRunReady: e.target.checked })}
                />
                <span>{t.push.newRunTrigger}</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="font-medium">{t.push.quietHours}:</span>
              <input
                type="number"
                min={0}
                max={23}
                aria-label="Quiet hours start"
                value={prefs.quietStartHour}
                onChange={(e) => onUpdatePrefs({ ...prefs, quietStartHour: Number(e.target.value) })}
                className="w-16 px-2 py-1 rounded bg-slate-900 border border-[var(--border-subtle)] font-mono-num"
              />
              <span>–</span>
              <input
                type="number"
                min={0}
                max={23}
                aria-label="Quiet hours end"
                value={prefs.quietEndHour}
                onChange={(e) => onUpdatePrefs({ ...prefs, quietEndHour: Number(e.target.value) })}
                className="w-16 px-2 py-1 rounded bg-slate-900 border border-[var(--border-subtle)] font-mono-num"
              />
            </div>
          </div>

          {/* 37 Town Selector */}
          <div className="space-y-2">
            <div className="font-semibold">
              {t.push.monitoredTowns} ({prefs.towns.length})
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto p-1">
              {TOWN_ORDER.map((tk) => {
                const active = prefs.towns.includes(tk);
                return (
                  <button
                    key={tk}
                    type="button"
                    onClick={() => toggleTown(tk)}
                    className={`px-2.5 py-1.5 rounded-lg text-left border cursor-pointer truncate ${
                      active
                        ? 'bg-[var(--accent)]/20 border-[var(--accent)] text-[var(--text-primary)] font-medium'
                        : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-white/5'
                    }`}
                  >
                    {getTownDisplayName(tk)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface BarographeModalProps {
  open: boolean;
  onClose: () => void;
  hourly: HourlyPoint[];
  selectedTown: string;
  t: Translations;
}

export function BarographeModal({ open, onClose, hourly, selectedTown, t }: BarographeModalProps) {
  useEscapeClose(open, onClose);
  if (!open) return null;
  const pts = hourly.slice(0, 24);
  const w = 520;
  const h = 180;
  const minP = Math.min(980, ...pts.map((p) => p.surface_pressure || 1010)) - 2;
  const maxP = Math.max(1030, ...pts.map((p) => p.surface_pressure || 1010)) + 2;
  const path = pts
    .map((p, i) => {
      const x = 35 + (i / Math.max(1, pts.length - 1)) * (w - 50);
      const y = 20 + (1 - ((p.surface_pressure || 1010) - minP) / Math.max(1, maxP - minP)) * (h - 40);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-label={t.easterEggs.baroTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl p-5 bg-[#2a2017] border-2 border-amber-500/50 text-amber-100 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-editorial text-xl font-bold text-amber-200">{t.easterEggs.baroTitle}</h2>
            <p className="text-xs text-amber-300/80">{getTownDisplayName(selectedTown)}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto rounded-lg bg-[#f5ecd9]">
          <line x1="35" x2={w - 15} y1={h / 2} y2={h / 2} stroke="#a88b68" strokeDasharray="3 3" />
          {path && <path d={path} fill="none" stroke="#7c2d12" strokeWidth="2.5" />}
          <text x="8" y="28" fontSize="10" fill="#78350f" className="font-mono-num">
            {Math.round(maxP)}
          </text>
          <text x="8" y={h - 20} fontSize="10" fill="#78350f" className="font-mono-num">
            {Math.round(minP)}
          </text>
        </svg>
        <p className="font-editorial italic text-sm text-amber-200/90 text-center">{t.easterEggs.baroQuote}</p>
      </div>
    </div>
  );
}

interface FieldGuideModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  t: Translations;
}

export function FieldGuideModal({ open, onClose, lang, t }: FieldGuideModalProps) {
  useEscapeClose(open, onClose);
  if (!open) return null;
  const ro = lang === 'ro';
  const items = ro
    ? [
        {
          title: 'Termometrul Umed (Tw = 0,35°C)',
          body: 'Precipitațiile trec din ploaie în ninsoare când Tw scade sub ~0,35°C, chiar dacă temperatura aerului este +1°C…+2,5°C.',
        },
        {
          title: 'Asimilare 3D Cressman & Bazine cu Aer Rece',
          body: 'Corectează grilele globale folosind stațiile live ANM, captând inversiunile termice persistente în Brașov, Bușteni, Întorsura Buzăului și Starchiojd.',
        },
        {
          title: 'Plafon Q85 / P90 & Climatologie ERA5',
          body: 'Q85 și P90 indică scenariul superior probabil în ansamblul de 122 de membri. MonthCast compară rularea cu normala ERA5 1995–2022.',
        },
        {
          title: 'Secrete ale Observatorului',
          body: 'Încearcă zoom maxim pe Starchiojd pentru a descoperi pisica locală („catloverfroggie”), tastează „chalet”, apasă de 3 ori pe altitudine sau de 5 ori pe presiune.',
        },
      ]
    : [
        {
          title: 'Wet-Bulb Temperature (Tw = 0.35°C)',
          body: 'Snow vs. rain phase flips around Tw ≤ 0.35°C even when dry-bulb air temperature sits at +1°C to +2.5°C.',
        },
        {
          title: '3D Cressman Cold-Pool Assimilation',
          body: 'Assimilates live ANM surface stations to capture sheltered valley cold-pools in Brașov, Bușteni, Întorsura Buzăului, and Starchiojd.',
        },
        {
          title: 'Q85 / P90 Upside & ERA5 1995–2022',
          body: 'Q85 and P90 capture high-end snowfall scenarios from our 122-member ensemble. MonthCast blends against the 28-year ERA5 reanalysis.',
        },
        {
          title: 'Observatory Secrets',
          body: 'Zoom tightly onto Starchiojd to spot the resident tuxedo cat ("catloverfroggie"), type "chalet", triple-click the Elevation badge, or 5-click Pressure.',
        },
      ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-label={t.actions.fieldGuide}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl snow-card rounded-2xl border border-[var(--border-subtle)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">{t.actions.fieldGuide}</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-3 text-xs">
          {items.map((it) => (
            <div key={it.title} className="snow-card-elevated rounded-xl p-3 space-y-1">
              <div className="font-semibold text-sky-300">{it.title}</div>
              <p className="text-[var(--text-secondary)] leading-relaxed">{it.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
