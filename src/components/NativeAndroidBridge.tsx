"use client";

import { useEffect } from "react";
import { App } from "@capacitor/app";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";

/**
 * Native Android bridge for Capacitor Live URL mode:
 * - Styles the Android status bar to match the dark RPG theme (#060913).
 * - Handles the hardware / gesture Back button cleanly by closing any open
 *   modal first, then navigating WebView history, and only minimizing the app
 *   when on the root screen.
 */
export function NativeAndroidBridge() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    void StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    void StatusBar.setBackgroundColor({ color: "#0D0F14" }).catch(() => {});

    let handle: PluginListenerHandle | null = null;
    let cancelled = false;

    void App.addListener("backButton", ({ canGoBack }) => {
      if (cancelled) return;
      const sheet=document.querySelector("dialog[open]");
      if(sheet){sheet.dispatchEvent(new Event("cancel",{cancelable:true}));return}
      const openDialog = document.querySelector('[role="dialog"]');
      if (openDialog) {
        window.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
        return;
      }

      if(!window.dispatchEvent(new Event("tour-back",{cancelable:true})))return;
      if (canGoBack || window.history.length > 1) {
        window.history.back();
        return;
      }

      void App.minimizeApp().catch(() => {
        if (!cancelled) void App.exitApp().catch(() => {});
      });
    })
      .then((listener) => {
        if (cancelled) {
          void listener.remove().catch(() => {});
        } else {
          handle = listener;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (handle) {
        void handle.remove().catch(() => {});
      }
    };
  }, []);

  return null;
}
