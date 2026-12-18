import type { Language, PushPreferences } from '../types/weather';
import { getApiBase } from './apiClient';
import { idbSavePushPrefs } from './indexedDbCache';

export interface PushSubscribeResult {
  ok: boolean;
  mode: 'web-push' | 'local-only' | 'denied' | 'unsupported';
  message: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export function isWithinQuietHours(prefs: PushPreferences, date = new Date()): boolean {
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Bucharest',
    hour: '2-digit',
    hour12: false,
  }).format(date);
  const hr = Number(hourStr);
  const start = prefs.quietStartHour;
  const end = prefs.quietEndHour;
  if (start === end) return false;
  if (start < end) return hr >= start && hr < end;
  return hr >= start || hr < end;
}

export async function subscribeToSnow5Push(
  prefs: PushPreferences,
  lang: Language
): Promise<PushSubscribeResult> {
  await idbSavePushPrefs(prefs);

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      ok: false,
      mode: 'unsupported',
      message: lang === 'ro' ? 'Browserul nu suportă notificări push.' : 'Notifications API is unavailable in this browser.',
    };
  }

  let perm = Notification.permission;
  if (perm === 'default') {
    perm = await Notification.requestPermission();
  }
  if (perm !== 'granted') {
    return {
      ok: false,
      mode: 'denied',
      message:
        lang === 'ro'
          ? 'Permisiunea pentru notificări a fost refuzată în browser.'
          : 'Notification permission was denied in browser settings.',
    };
  }

  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return {
      ok: true,
      mode: 'local-only',
      message:
        lang === 'ro'
          ? 'Preferințe salvate local (PushManager indisponibil).'
          : 'Preferences saved locally (PushManager unavailable in this browser).',
    };
  }

  try {
    const apiBase = getApiBase();
    const vapidRes = await fetch(`${apiBase}/api/push/vapid-key`, { signal: AbortSignal.timeout(3500) });
    if (!vapidRes.ok) throw new Error('VAPID key unavailable');
    const { publicKey } = (await vapidRes.json()) as { publicKey?: string };
    if (!publicKey) throw new Error('Missing VAPID public key');

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const syncRes = await fetch(`${apiBase}/api/push/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub.toJSON(), preferences: prefs }),
    });
    if (!syncRes.ok) throw new Error('Worker subscription sync failed');

    return {
      ok: true,
      mode: 'web-push',
      message:
        lang === 'ro'
          ? 'Abonat la alertele Web Push prin Cloudflare KV.'
          : 'Subscribed to background Web Push via Cloudflare KV.',
    };
  } catch {
    return {
      ok: true,
      mode: 'local-only',
      message:
        lang === 'ro'
          ? 'Preferințe salvate local; workerul VAPID va sincroniza când este online.'
          : 'Saved locally; background VAPID push activates once Worker push keys are configured.',
    };
  }
}

export async function unsubscribeSnow5Push(lang: Language): Promise<{ ok: boolean; message: string }> {
  if (!('serviceWorker' in navigator)) {
    return { ok: true, message: lang === 'ro' ? 'Preferințele push au fost oprite.' : 'Push alerts disabled.' };
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      const apiBase = getApiBase();
      await fetch(`${apiBase}/api/push/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => {});
      await sub.unsubscribe();
    }
  } catch {}
  return {
    ok: true,
    message: lang === 'ro' ? 'Dezabonat de la alertele push.' : 'Unsubscribed from background push alerts.',
  };
}

export async function triggerLocalTestAlert(
  townDisplayName: string,
  snowCm: number,
  lang: Language
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  let perm = Notification.permission;
  if (perm === 'default') perm = await Notification.requestPermission();
  if (perm !== 'granted') return false;

  const title =
    lang === 'ro'
      ? `Snow5 Alertă · ${townDisplayName}`
      : `Snow5 Alert · ${townDisplayName}`;
  const body =
    lang === 'ro'
      ? `Test alertă zăpadă: ${snowCm.toFixed(1)} cm prognozați în următoarele 24h (Carpații Prahovei/Brașovului).`
      : `Test snowfall alert: ${snowCm.toFixed(1)} cm projected over the next 24h in the Carpathians.`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: 'snow5-test-alert',
          data: { url: `/?town=${encodeURIComponent(townDisplayName)}` },
        });
        return true;
      }
    }
    new Notification(title, { body, icon: '/pwa-192x192.png' });
    return true;
  } catch {
    return false;
  }
}
