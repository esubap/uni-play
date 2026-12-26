const DEVICE_NOTIF_PREF_KEY = 'uni-play-device-notifications';
export const DEVICE_NOTIF_EVENT = 'uniplay:device-notif-pref-changed';
export const INCOMING_CHAT_POPUP_EVENT = 'uniplay:incoming-message-popup';

let activeChatConversationId: string | null = null;

export function setActiveChatConversationId(conversationId: string | null): void {
  activeChatConversationId = conversationId;
}

export function getActiveChatConversationId(): string | null {
  return activeChatConversationId;
}

export function parseConversationIdFromLink(
  link: string | null | undefined
): string | null {
  if (!link) return null;
  try {
    const url = new URL(link, 'https://uni-play.local');
    if (!url.pathname.startsWith('/chat')) return null;
    return url.searchParams.get('conv');
  } catch {
    return null;
  }
}

export type DeviceNotificationState =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported';

export function isDeviceNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getDeviceNotificationPermission(): DeviceNotificationState {
  if (!isDeviceNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export function isDeviceNotificationsEnabled(): boolean {
  if (!isDeviceNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    return localStorage.getItem(DEVICE_NOTIF_PREF_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setDeviceNotificationsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(DEVICE_NOTIF_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage issues
  }
  window.dispatchEvent(new CustomEvent(DEVICE_NOTIF_EVENT));
}

export async function requestDeviceNotificationPermission(): Promise<DeviceNotificationState> {
  if (!isDeviceNotificationSupported()) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      setDeviceNotificationsEnabled(true);
    } else {
      window.dispatchEvent(new CustomEvent(DEVICE_NOTIF_EVENT));
    }
    return result;
  } catch {
    return getDeviceNotificationPermission();
  }
}

export interface DeviceNotificationAction {
  action: string;
  title: string;
  type?: 'button' | 'text';
  placeholder?: string;
}

export interface DeviceAlertPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  conversationId?: string | null;
  notificationId?: string | null;
  actions?: DeviceNotificationAction[];
}

export async function showDeviceNotification(
  payload: DeviceAlertPayload
): Promise<boolean> {
  if (!isDeviceNotificationsEnabled()) return false;

  const targetUrl = payload.url || '/';

  try {
    if ('serviceWorker' in navigator) {
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 800)),
      ]);
      if (registration && 'showNotification' in registration) {
        const options: NotificationOptions & {
          actions?: DeviceNotificationAction[];
        } = {
          body: payload.body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: payload.tag,
          data: {
            url: targetUrl,
            conversationId: payload.conversationId ?? null,
            notificationId: payload.notificationId ?? null,
          },
        };
        if (payload.actions && payload.actions.length > 0) {
          options.actions = payload.actions;
        }
        await registration.showNotification(payload.title, options);
        return true;
      }
    }

    const notif = new Notification(payload.title, {
      body: payload.body,
      icon: '/icon-192.png',
      tag: payload.tag,
    });
    notif.onclick = () => {
      window.focus();
      if (targetUrl.startsWith('/')) {
        window.location.assign(targetUrl);
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}
