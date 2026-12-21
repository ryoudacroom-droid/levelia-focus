package com.levelia.focus;

import android.Manifest;
import android.app.AppOpsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Process;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONException;

@CapacitorPlugin(
    name = "DeepFocus",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class DeepFocusPlugin extends Plugin {

    public static final String PREFS_NAME = "levelia_deep_focus_prefs";
    public static final String KEY_BLOCKED_PACKAGES = "blocked_packages";
    public static final String KEY_BLOCKED_DOMAINS = "blocked_domains";
    public static final String KEY_SESSION_ACTIVE = "session_active";
    public static final String KEY_SESSION_ID = "session_id";
    public static final String KEY_EXPECTED_END_MS = "expected_end_ms";
    public static final String KEY_GRACE_SECONDS = "grace_seconds";

    private static WeakReference<DeepFocusPlugin> instanceRef = new WeakReference<>(null);

    @Override
    public void load() {
        super.load();
        instanceRef = new WeakReference<>(this);
    }

    public static void emitEvent(String eventName, JSObject data) {
        DeepFocusPlugin plugin = instanceRef.get();
        if (plugin != null) {
            plugin.notifyListeners(eventName, data, true);
        }
    }

    private boolean hasUsageAccess(Context ctx) {
        AppOpsManager appOps = (AppOpsManager) ctx.getSystemService(Context.APP_OPS_SERVICE);
        if (appOps == null) return false;
        int mode;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            mode = appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                ctx.getPackageName()
            );
        } else {
            mode = appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                ctx.getPackageName()
            );
        }
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        Context ctx = getContext();
        JSObject ret = new JSObject();
        ret.put("usageAccess", hasUsageAccess(ctx));
        ret.put("overlay", Settings.canDrawOverlays(ctx));
        ret.put("accessibility", DeepFocusAccessibilityService.isRunning());
        ret.put("notifications", NotificationManagerCompat.from(ctx).areNotificationsEnabled());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestUsageAccess(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        Intent intent = new Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:" + getContext().getPackageName())
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void requestAccessibilitySettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissionForAlias("notifications", call, "notificationsCallback");
        } else {
            Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        }
    }

    @PluginMethod
    public void notificationsCallback(PluginCall call) {
        call.resolve();
    }

    private Set<String> toStringSet(JSArray arr) {
        Set<String> set = new HashSet<>();
        if (arr == null) return set;
        try {
            List<String> list = arr.toList();
            for (String item : list) {
                if (item != null && !item.trim().isEmpty()) {
                    set.add(item.trim().toLowerCase());
                }
            }
        } catch (JSONException ignored) {
        }
        return set;
    }

    private void saveBlocklist(Context ctx, Set<String> packages, Set<String> domains) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putStringSet(KEY_BLOCKED_PACKAGES, packages)
            .putStringSet(KEY_BLOCKED_DOMAINS, domains)
            .apply();
    }

    @PluginMethod
    public void updateBlocklist(PluginCall call) {
        Set<String> pkgs = toStringSet(call.getArray("blockedPackages"));
        Set<String> domains = toStringSet(call.getArray("blockedDomains"));
        saveBlocklist(getContext(), pkgs, domains);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void startSession(PluginCall call) {
        Context ctx = getContext();
        String sessionId = call.getString("sessionId", "");
        long expectedEndAtMs = call.getLong("expectedEndAtMs", 0L);
        int graceSeconds = call.getInt("graceSeconds", 30);
        Set<String> pkgs = toStringSet(call.getArray("blockedPackages"));
        Set<String> domains = toStringSet(call.getArray("blockedDomains"));

        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putBoolean(KEY_SESSION_ACTIVE, true)
            .putString(KEY_SESSION_ID, sessionId)
            .putLong(KEY_EXPECTED_END_MS, expectedEndAtMs)
            .putInt(KEY_GRACE_SECONDS, Math.max(5, graceSeconds))
            .putStringSet(KEY_BLOCKED_PACKAGES, pkgs)
            .putStringSet(KEY_BLOCKED_DOMAINS, domains)
            .apply();

        Intent serviceIntent = new Intent(ctx, DeepFocusMonitorService.class);
        serviceIntent.setAction(DeepFocusMonitorService.ACTION_START);
        ContextCompat.startForegroundService(ctx, serviceIntent);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopSession(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_SESSION_ACTIVE, false).apply();

        Intent serviceIntent = new Intent(ctx, DeepFocusMonitorService.class);
        serviceIntent.setAction(DeepFocusMonitorService.ACTION_STOP);
        ctx.startService(serviceIntent);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }
}
