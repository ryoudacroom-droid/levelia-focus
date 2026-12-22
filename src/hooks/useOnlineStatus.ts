"use client";

import { useEffect, useState } from "react";

function readNavigatorOnline(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.onLine !== "boolean") {
    return true;
  }
  return navigator.onLine;
}

/**
 * Tracks live browser / Capacitor WebView connectivity.
 * Re-checks on window online/offline events, visibilitychange, and native
 * Capacitor App.appStateChange when available.
 */
export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(true);

  useEffect(() => {
    const sync = () => {
      setIsOnline(readNavigatorOnline());
    };

    queueMicrotask(sync);

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        sync();
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);

    let disposed = false;
    let appListenerHandle: { remove: () => Promise<void> } | null = null;

    void (async () => {
      try {
        const { Capacitor } = await import("@capacitor/core");
        if (!Capacitor.isNativePlatform()) return;
        const { App } = await import("@capacitor/app");
        const handle = await App.addListener("appStateChange", ({ isActive }) => {
          if (disposed || !isActive) return;
          sync();
        });
        if (disposed) {
          void handle.remove().catch(() => {});
        } else {
          appListenerHandle = handle;
        }
      } catch {
        // Not running in native Capacitor environment
      }
    })();

    return () => {
      disposed = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
      if (appListenerHandle) {
        void appListenerHandle.remove().catch(() => {});
      }
    };
  }, []);

  return isOnline;
}
