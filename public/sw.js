/* Uni Play Service Worker — PWA installability & notification click/action handling */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = (event.notification && event.notification.data) || {};
  const rawUrl = data.url || '/';
  const conversationId = data.conversationId || null;
  const notificationId = data.notificationId || null;
  const action = event.action || '';
  const inlineReply = typeof event.reply === 'string' ? event.reply.trim() : '';

  const targetUrlObj = new URL(rawUrl, self.location.origin);
  if (action === 'reply' && !inlineReply) {
    targetUrlObj.searchParams.set('focusReply', '1');
  } else if (action === 'mark_read' && conversationId) {
    targetUrlObj.searchParams.set('markRead', conversationId);
  }
  const targetUrl = targetUrlObj.href;
  const targetPath = targetUrlObj.pathname + targetUrlObj.search;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          try {
            const clientOrigin = new URL(client.url).origin;
            if (clientOrigin !== self.location.origin) continue;

            if (action === 'mark_read') {
              client.postMessage({
                type: 'UNIPLAY_NOTIFICATION_ACTION',
                action: 'mark_read',
                conversationId,
                notificationId,
                url: targetPath,
              });
              return;
            }

            if (action === 'reply' && inlineReply) {
              client.postMessage({
                type: 'UNIPLAY_NOTIFICATION_ACTION',
                action: 'reply',
                replyText: inlineReply,
                conversationId,
                notificationId,
                url: targetPath,
              });
              return;
            }

            if ('focus' in client) {
              await client.focus();
              client.postMessage({
                type: 'UNIPLAY_NOTIFICATION_CLICK',
                action: action || 'open',
                conversationId,
                notificationId,
                url: targetPath,
              });
              return;
            }
          } catch {
            // Ignore malformed client URLs
          }
        }

        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
