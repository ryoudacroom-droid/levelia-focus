import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export interface DeepFocusPermissionStatus {
  usageAccess: boolean;
  overlay: boolean;
  accessibility: boolean;
  notifications: boolean;
}

export interface DeepFocusGraceEvent {
  target: string;
  targetType: "app" | "domain";
  remainingSeconds: number;
}

export interface DeepFocusViolationEvent {
  target: string;
  targetType: "app" | "domain";
  timestamp: number;
}

export interface DeepFocusPlugin {
  getPermissionStatus(): Promise<DeepFocusPermissionStatus>;
  requestUsageAccess(): Promise<void>;
  requestOverlayPermission(): Promise<void>;
  requestAccessibilitySettings(): Promise<void>;
  requestNotificationPermission(): Promise<void>;
  startSession(options: {
    sessionId: string;
    expectedEndAtMs: number;
    blockedPackages: string[];
    blockedDomains: string[];
    graceSeconds?: number;
  }): Promise<{ ok: boolean }>;
  stopSession(): Promise<{ ok: boolean }>;
  updateBlocklist(options: {
    blockedPackages: string[];
    blockedDomains: string[];
  }): Promise<{ ok: boolean }>;
  addListener(
    eventName: "graceAlert",
    listenerFunc: (event: DeepFocusGraceEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: "graceCancelled",
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: "violation",
    listenerFunc: (event: DeepFocusViolationEvent) => void
  ): Promise<PluginListenerHandle>;
}

export const DeepFocusNative = registerPlugin<DeepFocusPlugin>("DeepFocus");

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export async function getNativeDeepFocusPermissions(): Promise<DeepFocusPermissionStatus | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await DeepFocusNative.getPermissionStatus();
  } catch {
    return null;
  }
}

export async function openNativePermission(
  kind: "usageAccess" | "overlay" | "accessibility" | "notifications"
): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    if (kind === "usageAccess") await DeepFocusNative.requestUsageAccess();
    else if (kind === "overlay") await DeepFocusNative.requestOverlayPermission();
    else if (kind === "accessibility")
      await DeepFocusNative.requestAccessibilitySettings();
    else await DeepFocusNative.requestNotificationPermission();
  } catch {
    // Ignore native permission launch failures gracefully
  }
}

export async function startNativeDeepFocusSession(params: {
  sessionId: string;
  expectedEndAtMs: number;
  blockedPackages: string[];
  blockedDomains: string[];
}): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const res = await DeepFocusNative.startSession({
      ...params,
      graceSeconds: 30,
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function stopNativeDeepFocusSession(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await DeepFocusNative.stopSession();
  } catch {
    // Ignore
  }
}

export async function updateNativeDeepFocusBlocklist(params: {
  blockedPackages: string[];
  blockedDomains: string[];
}): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await DeepFocusNative.updateBlocklist(params);
  } catch {
    // Ignore
  }
}
