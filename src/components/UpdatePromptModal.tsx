"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Capacitor } from "@capacitor/core";
import { Download, Sparkles } from "lucide-react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import {
  APP_VERSION,
  DEFAULT_APK_DOWNLOAD_URL,
  evaluateAppUpdate,
  loadDismissedUpdate,
  parseVersionManifest,
  REMOTE_VERSION_MANIFEST_URL,
  saveDismissedUpdate,
  UPDATE_CHECK_THROTTLE_MS,
  type AppUpdateKind,
  type AppVersionManifest,
} from "@/lib/app-version";
import { useLanguage } from "@/store/useLanguageStore";

const PREVIEW_MANIFEST_OPTIONAL: AppVersionManifest = {
  latestVersion: "1.2.0",
  minSupportedVersion: "1.1.0",
  forceUpdate: false,
  downloadUrl: DEFAULT_APK_DOWNLOAD_URL,
  releaseNotesEn: [
    "Full offline support for Focus Timer, Tasks, Study Hub, and Normal Store.",
    "Automatic cloud sync when you reconnect.",
  ],
  releaseNotesAr: [
    "دعم كامل للأوفلاين للتايمر والمهام و Study Hub والمتجر العادي.",
    "مزامنة تلقائية للتقدم فور عودة الاتصال بالإنترنت.",
  ],
};

export function UpdatePromptModal() {
  const isOnline = useOnlineStatus();
  const { isAr, dir } = useLanguage();

  const [updateState, setUpdateState] = useState<{
    kind: AppUpdateKind;
    manifest: AppVersionManifest | null;
  }>({ kind: "none", manifest: null });

  const lastCheckedAtRef = useRef<number>(0);
  const wasOfflineRef = useRef<boolean>(false);

  const checkForUpdate = useCallback(async (forceCheck = false) => {
    if (!Capacitor.isNativePlatform()) return;
    const now = Date.now();
    if (
      !forceCheck &&
      now - lastCheckedAtRef.current < UPDATE_CHECK_THROTTLE_MS
    ) {
      return;
    }
    lastCheckedAtRef.current = now;

    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    const timerId = window.setTimeout(() => {
      controller?.abort();
    }, 5000);

    try {
      const res = await fetch(`${REMOTE_VERSION_MANIFEST_URL}?t=${now}`, {
        cache: "no-store",
        signal: controller?.signal,
      });
      if (!res.ok) return;
      const json: unknown = await res.json();
      const manifest = parseVersionManifest(json);
      const decision = evaluateAppUpdate({
        currentVersion: APP_VERSION,
        manifest,
        dismissed: loadDismissedUpdate(),
        nowMs: Date.now(),
      });
      if (decision.kind !== "none" && decision.manifest) {
        setUpdateState({ kind: decision.kind, manifest: decision.manifest });
      }
    } catch {
      // Fail silently — never block or annoy the user offline/on transient error
    } finally {
      window.clearTimeout(timerId);
    }
  }, []);

  // Localhost-only dev preview via ?previewUpdate=optional | mandatory
  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || typeof window === "undefined") return;
    if (Capacitor.isNativePlatform()) return;
    const host = window.location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1") return;
    const preview = new URLSearchParams(window.location.search).get(
      "previewUpdate"
    );
    if (preview !== "optional" && preview !== "mandatory") return;
    queueMicrotask(() => {
      setUpdateState({
        kind: preview,
        manifest: {
          ...PREVIEW_MANIFEST_OPTIONAL,
          forceUpdate: preview === "mandatory",
          minSupportedVersion: preview === "mandatory" ? "1.2.0" : "1.1.0",
        },
      });
    });
  }, []);

  // Check on mount (native + online) and on offline -> online transitions
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    if (!isOnline) {
      wasOfflineRef.current = true;
      return;
    }
    const reconnected = wasOfflineRef.current;
    wasOfflineRef.current = false;
    void checkForUpdate(reconnected);
  }, [isOnline, checkForUpdate]);

  const isOpen = updateState.kind !== "none" && updateState.manifest !== null;
  const isMandatory = updateState.kind === "mandatory";

  const handleDismiss = useCallback(() => {
    if (isMandatory || !updateState.manifest) return;
    saveDismissedUpdate(updateState.manifest.latestVersion);
    setUpdateState({ kind: "none", manifest: null });
  }, [isMandatory, updateState.manifest]);

  // Body scroll lock + Escape key (optional updates only)
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isMandatory) {
        handleDismiss();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, isMandatory, handleDismiss]);

  if (!isOpen || !updateState.manifest || typeof document === "undefined") {
    return null;
  }

  const manifest = updateState.manifest;
  const notes = isAr
    ? manifest.releaseNotesAr.length > 0
      ? manifest.releaseNotesAr
      : manifest.releaseNotesEn
    : manifest.releaseNotesEn.length > 0
      ? manifest.releaseNotesEn
      : manifest.releaseNotesAr;

  const handleDownload = () => {
    window.open(manifest.downloadUrl, "_blank", "noopener,noreferrer");
  };

  return createPortal(
    <div
      className="safe-modal-pad fixed inset-0 z-[120] flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(14, 15, 18, 0.92)" }}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="levelia-update-title"
      dir={dir}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isMandatory) {
          handleDismiss();
        }
      }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-border-subtle bg-surface p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent-primary/40 bg-accent-primary/10 px-2.5 py-1 text-xs font-bold text-accent-primary">
            <Sparkles className="h-3 w-3" />
            <span>
              {isMandatory
                ? isAr
                  ? "تحديث إلزامي"
                  : "Update Required"
                : isAr
                  ? "تحديث جديد متاح"
                  : "Update Available"}
            </span>
          </span>

          <span
            dir="ltr"
            className="rounded-full border border-border-subtle bg-background px-2.5 py-1 font-mono text-xs font-bold text-text-secondary"
          >
            v{APP_VERSION} → v{manifest.latestVersion}
          </span>
        </div>

        <h2
          id="levelia-update-title"
          className="mt-4 text-lg font-extrabold text-foreground"
        >
          {isMandatory
            ? isAr
              ? "يرجى تحديث تطبيق Levelia Focus"
              : "Please update Levelia Focus"
            : isAr
              ? "إصدار أحدث جاهز للتحميل"
              : "A newer version is ready"}
        </h2>

        <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
          {isMandatory
            ? isAr
              ? "يتطلب الاستمرار تثبيت أحدث إصدار لضمان المزامنة الآمنة وأحدث المميزات."
              : "Installing the latest version is required to continue syncing safely."
            : isAr
              ? "ثبّت أحدث ملف APK للحصول على التحسينات وإصلاحات الأخطاء."
              : "Install the latest APK for improvements and bug fixes."}
        </p>

        {notes.length > 0 && (
          <ul className="mt-3.5 space-y-1.5 rounded-xl border border-border-subtle bg-background p-3 text-xs leading-relaxed text-foreground">
            {notes.map((line, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-primary"
                  aria-hidden="true"
                />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent-primary text-xs font-extrabold text-background transition-colors hover:bg-accent-primary"
          >
            <Download className="h-4 w-4" />
            <span>{isAr ? "تحميل التحديث" : "Download Update"}</span>
          </button>

          {!isMandatory && (
            <button
              type="button"
              onClick={handleDismiss}
              className="h-10 w-full rounded-xl border border-border-subtle bg-background text-xs font-bold text-text-secondary transition-colors hover:text-foreground"
            >
              {isAr ? "لاحقاً" : "Later"}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
