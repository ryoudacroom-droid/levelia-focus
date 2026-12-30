/**
 * Single source of truth for the bundled Android APK version and
 * zero-dependency semver update evaluation.
 *
 * Keep APP_VERSION mirrored with `versionName` in `android/app/build.gradle`
 * and update the public announcement after publishing the signed APK.
 */
export const APP_VERSION = "1.4.0";
export const REMOTE_VERSION_MANIFEST_URL =
  "https://levelia-focus.pages.dev/app-version.json";
export const DEFAULT_APK_DOWNLOAD_URL =
  "https://github.com/ryoudacroom-droid/levelia-focus/releases/latest/download/Levelia-Focus.apk";
export const UPDATE_DISMISS_STORAGE_KEY = "levelia_update_dismissed_v1";
export const UPDATE_DISMISS_TTL_MS = 24 * 60 * 60 * 1000;
export const UPDATE_CHECK_THROTTLE_MS = 60 * 1000;

export type AppVersionManifest = {
  latestVersion: string;
  minSupportedVersion: string;
  forceUpdate: boolean;
  downloadUrl: string;
  releaseNotesEn: string[];
  releaseNotesAr: string[];
};

export type AppUpdateKind = "none" | "optional" | "mandatory";

export type AppUpdateDecision = {
  kind: AppUpdateKind;
  manifest: AppVersionManifest | null;
};

export type DismissedUpdateRecord = {
  version: string;
  dismissedAt: number;
};

function parseSemverParts(raw: string): [number, number, number] | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/^v/i, "");
  if (!/^\d+(\.\d+){0,2}$/.test(cleaned)) return null;
  const segments = cleaned.split(".").map((part) => Number.parseInt(part, 10));
  if (segments.some((n) => !Number.isFinite(n) || n < 0)) return null;
  return [segments[0] ?? 0, segments[1] ?? 0, segments[2] ?? 0];
}

/**
 * Compares two `major.minor.patch` version strings.
 * Returns -1 when a < b, 0 when equal (or unparseable), and 1 when a > b.
 */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

function sanitizeNotes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === "string")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 8);
}

function isSafeDownloadUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function parseVersionManifest(raw: unknown): AppVersionManifest | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (obj.artifactAvailable === false) return null;
  if (
    typeof obj.latestVersion !== "string" ||
    !parseSemverParts(obj.latestVersion)
  ) {
    return null;
  }
  const latestVersion = obj.latestVersion.trim().replace(/^v/i, "");
  const minRaw =
    typeof obj.minSupportedVersion === "string" &&
    parseSemverParts(obj.minSupportedVersion)
      ? obj.minSupportedVersion.trim().replace(/^v/i, "")
      : latestVersion;

  return {
    latestVersion,
    minSupportedVersion: minRaw,
    forceUpdate: Boolean(obj.forceUpdate),
    downloadUrl: isSafeDownloadUrl(obj.downloadUrl)
      ? obj.downloadUrl.trim()
      : DEFAULT_APK_DOWNLOAD_URL,
    releaseNotesEn: sanitizeNotes(obj.releaseNotesEn),
    releaseNotesAr: sanitizeNotes(obj.releaseNotesAr),
  };
}

export function evaluateAppUpdate(params: {
  currentVersion: string;
  manifest: AppVersionManifest | null;
  dismissed?: DismissedUpdateRecord | null;
  nowMs?: number;
}): AppUpdateDecision {
  const { currentVersion, manifest, dismissed = null, nowMs = Date.now() } = params;
  if (!manifest) return { kind: "none", manifest: null };

  const belowMin =
    compareVersions(currentVersion, manifest.minSupportedVersion) < 0;
  const hasNewer = compareVersions(currentVersion, manifest.latestVersion) < 0;

  if (!hasNewer && !belowMin) {
    return { kind: "none", manifest };
  }

  if (manifest.forceUpdate || belowMin) {
    return { kind: "mandatory", manifest };
  }

  if (
    dismissed &&
    dismissed.version === manifest.latestVersion &&
    nowMs - dismissed.dismissedAt >= 0 &&
    nowMs - dismissed.dismissedAt < UPDATE_DISMISS_TTL_MS
  ) {
    return { kind: "none", manifest };
  }

  return { kind: "optional", manifest };
}

export function loadDismissedUpdate(): DismissedUpdateRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(UPDATE_DISMISS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DismissedUpdateRecord>;
    if (
      typeof parsed.version !== "string" ||
      typeof parsed.dismissedAt !== "number" ||
      !Number.isFinite(parsed.dismissedAt)
    ) {
      return null;
    }
    return { version: parsed.version, dismissedAt: parsed.dismissedAt };
  } catch {
    return null;
  }
}

export function saveDismissedUpdate(version: string, nowMs: number = Date.now()): void {
  if (typeof window === "undefined") return;
  try {
    const record: DismissedUpdateRecord = { version, dismissedAt: nowMs };
    window.localStorage.setItem(
      UPDATE_DISMISS_STORAGE_KEY,
      JSON.stringify(record)
    );
  } catch {
    // Ignore storage errors
  }
}
