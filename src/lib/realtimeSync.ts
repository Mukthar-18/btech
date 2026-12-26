import { useEffect, useRef } from 'react';
import { api } from './api';

export interface VaultSyncEvent {
  type:
    | 'media:created'
    | 'media:updated'
    | 'media:deleted'
    | 'collection:changed'
    | 'settings:changed'
    | 'reconnect';
  version: number;
  entityId?: string;
  entityIds?: string[];
  collectionId?: string;
  timestamp?: string;
}

interface UseVaultRealtimeSyncOptions {
  enabled?: boolean;
  onSync: (event: VaultSyncEvent) => void;
  onSessionRevoked?: () => void;
}

/**
 * Maintains an authenticated Server-Sent Events connection for instant cross-device
 * synchronization across all open phones, tablets, and desktops without manual refresh.
 * Automatically reconnects with exponential backoff and reconciles version changes
 * whenever a sleeping device wakes up or regains network connectivity.
 */
export function useVaultRealtimeSync({
  enabled = true,
  onSync,
  onSessionRevoked,
}: UseVaultRealtimeSyncOptions): void {
  const onSyncRef = useRef(onSync);
  const onRevokedRef = useRef(onSessionRevoked);
  onSyncRef.current = onSync;
  onRevokedRef.current = onSessionRevoked;

  useEffect(() => {
    if (!enabled) return;

    let disposed = false;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let debounceTimer: number | null = null;
    let retryDelayMs = 1500;
    let lastKnownVersion = 0;

    const triggerSync = (event: VaultSyncEvent) => {
      if (disposed) return;
      if (event.version > lastKnownVersion) {
        lastKnownVersion = event.version;
      }
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (!disposed) {
          onSyncRef.current(event);
        }
      }, 120);
    };

    const checkVersionCatchUp = async () => {
      if (disposed) return;
      try {
        const res = await api.getSyncVersion();
        if (disposed) return;
        if (lastKnownVersion === 0) {
          lastKnownVersion = res.version;
        } else if (res.version > lastKnownVersion) {
          triggerSync({
            type: 'reconnect',
            version: res.version,
            timestamp: res.updatedAt,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('verification') || msg.includes('401') || msg.includes('revoked') || msg.includes('expired')) {
          onRevokedRef.current?.();
        }
      }
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      const delay = retryDelayMs;
      retryDelayMs = Math.min(retryDelayMs * 2, 12000);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        void connect();
      }, delay);
    };

    const connect = async () => {
      if (disposed) return;
      if (source) {
        source.close();
        source = null;
      }

      try {
        const { ticket, version } = await api.createEventStreamTicket();
        if (disposed) return;

        if (lastKnownVersion > 0 && version > lastKnownVersion) {
          triggerSync({ type: 'reconnect', version });
        } else if (lastKnownVersion === 0) {
          lastKnownVersion = version;
        }

        const es = new EventSource(`/api/vault/events?ticket=${encodeURIComponent(ticket)}`, {
          withCredentials: true,
        });
        source = es;

        es.addEventListener('connected', (ev) => {
          retryDelayMs = 1500;
          try {
            const parsed = JSON.parse((ev as MessageEvent).data) as { version?: number; updatedAt?: string };
            if (typeof parsed.version === 'number') {
              if (lastKnownVersion > 0 && parsed.version > lastKnownVersion) {
                triggerSync({
                  type: 'reconnect',
                  version: parsed.version,
                  timestamp: parsed.updatedAt,
                });
              } else {
                lastKnownVersion = Math.max(lastKnownVersion, parsed.version);
              }
            }
          } catch {
            // ignore malformed payload
          }
        });

        es.addEventListener('sync', (ev) => {
          retryDelayMs = 1500;
          try {
            const parsed = JSON.parse((ev as MessageEvent).data) as VaultSyncEvent;
            if (parsed && typeof parsed.version === 'number') {
              triggerSync(parsed);
            }
          } catch {
            // ignore malformed payload
          }
        });

        es.addEventListener('session_revoked', () => {
          es.close();
          source = null;
          if (!disposed) {
            onRevokedRef.current?.();
          }
        });

        es.onerror = () => {
          es.close();
          if (source === es) {
            source = null;
          }
          scheduleReconnect();
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('verification') || msg.includes('401') || msg.includes('revoked') || msg.includes('expired')) {
          onRevokedRef.current?.();
          return;
        }
        scheduleReconnect();
      }
    };

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible') {
        void checkVersionCatchUp();
        if (!source || source.readyState === EventSource.CLOSED) {
          retryDelayMs = 1500;
          void connect();
        }
      }
    };

    void connect();
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    window.addEventListener('online', handleVisibilityOrOnline);
    window.addEventListener('focus', handleVisibilityOrOnline);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      window.removeEventListener('online', handleVisibilityOrOnline);
      window.removeEventListener('focus', handleVisibilityOrOnline);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (source) {
        source.close();
        source = null;
      }
    };
  }, [enabled]);
}
