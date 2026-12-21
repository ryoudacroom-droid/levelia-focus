package com.levelia.focus;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import com.getcapacitor.JSObject;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/**
 * Foreground monitoring service active ONLY during Deep Focus sessions.
 * - Unblocked apps & websites NEVER trigger warnings or pause the timer.
 * - Blocked foreground app or browser URL triggers a 30-second countdown overlay,
 *   high-priority notification, and vibration.
 * - Returning to Levelia Focus (or leaving the blocked app/site) before 30s cancels the alert.
 * - Reaching 0s brings Levelia Focus back to the foreground and emits a violation event.
 */
public class DeepFocusMonitorService extends Service {

    public static final String ACTION_START = "com.levelia.focus.DEEP_FOCUS_START";
    public static final String ACTION_STOP = "com.levelia.focus.DEEP_FOCUS_STOP";

    private static final String CHANNEL_MONITOR = "levelia_deep_focus_monitor";
    private static final String CHANNEL_ALERT = "levelia_deep_focus_alert";
    private static final int NOTIF_ID_MONITOR = 4201;
    private static final int NOTIF_ID_ALERT = 4202;
    private static final long POLL_INTERVAL_MS = 1000L;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean isMonitoring = false;
    private long graceDeadlineElapsedMs = 0L;
    private String activeBlockedTarget = null;
    private String activeBlockedType = null;

    private WindowManager windowManager;
    private View overlayView;
    private TextView overlayMessage;

    private static final Set<String> KNOWN_BROWSERS = new HashSet<>();
    static {
        KNOWN_BROWSERS.add("com.android.chrome");
        KNOWN_BROWSERS.add("com.chrome.beta");
        KNOWN_BROWSERS.add("org.mozilla.firefox");
        KNOWN_BROWSERS.add("com.microsoft.emmx");
        KNOWN_BROWSERS.add("com.brave.browser");
        KNOWN_BROWSERS.add("com.sec.android.app.sbrowser");
        KNOWN_BROWSERS.add("com.opera.browser");
        KNOWN_BROWSERS.add("com.duckduckgo.mobile.android");
    }

    private final Runnable pollTask = new Runnable() {
        @Override
        public void run() {
            if (!isMonitoring) return;
            evaluateForegroundState();
            handler.postDelayed(this, POLL_INTERVAL_MS);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        createNotificationChannels();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopMonitoring();
            stopSelf();
            return START_NOT_STICKY;
        }
        startForeground(NOTIF_ID_MONITOR, buildMonitorNotification());
        if (!isMonitoring) {
            isMonitoring = true;
            handler.post(pollTask);
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        stopMonitoring();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void stopMonitoring() {
        isMonitoring = false;
        handler.removeCallbacks(pollTask);
        cancelGraceAlert(false);
    }

    private void evaluateForegroundState() {
        SharedPreferences prefs = getSharedPreferences(DeepFocusPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(DeepFocusPlugin.KEY_SESSION_ACTIVE, false)) {
            stopMonitoring();
            stopSelf();
            return;
        }

        long expectedEnd = prefs.getLong(DeepFocusPlugin.KEY_EXPECTED_END_MS, 0L);
        if (expectedEnd > 0L && System.currentTimeMillis() >= expectedEnd) {
            prefs.edit().putBoolean(DeepFocusPlugin.KEY_SESSION_ACTIVE, false).apply();
            stopMonitoring();
            stopSelf();
            return;
        }

        Set<String> blockedPackages = prefs.getStringSet(DeepFocusPlugin.KEY_BLOCKED_PACKAGES, Collections.emptySet());
        Set<String> blockedDomains = prefs.getStringSet(DeepFocusPlugin.KEY_BLOCKED_DOMAINS, Collections.emptySet());
        int graceSeconds = prefs.getInt(DeepFocusPlugin.KEY_GRACE_SECONDS, 30);

        String fgPkg = detectForegroundPackage();
        if (fgPkg == null || fgPkg.equals(getPackageName())) {
            cancelGraceAlert(true);
            return;
        }

        String matchedTarget = null;
        String matchedType = null;

        if (blockedPackages.contains(fgPkg.toLowerCase())) {
            matchedTarget = fgPkg;
            matchedType = "app";
        } else if (KNOWN_BROWSERS.contains(fgPkg.toLowerCase())) {
            String domain = DeepFocusAccessibilityService.getLatestBrowserDomain();
            if (domain != null && isDomainBlocked(domain, blockedDomains)) {
                matchedTarget = domain;
                matchedType = "domain";
            }
        }

        // Core rule: unblocked apps/sites NEVER pause timer or trigger warning
        if (matchedTarget == null) {
            cancelGraceAlert(true);
            return;
        }

        long nowElapsed = SystemClock.elapsedRealtime();
        if (graceDeadlineElapsedMs == 0L || !matchedTarget.equals(activeBlockedTarget)) {
            activeBlockedTarget = matchedTarget;
            activeBlockedType = matchedType;
            graceDeadlineElapsedMs = nowElapsed + (graceSeconds * 1000L);
            triggerVibration();
        }

        int remainingSec = Math.max(0, (int) Math.ceil((graceDeadlineElapsedMs - nowElapsed) / 1000.0));
        if (remainingSec > 0) {
            showOrUpdateOverlay(matchedTarget, remainingSec);
            showAlertNotification(matchedTarget, remainingSec);

            JSObject payload = new JSObject();
            payload.put("target", matchedTarget);
            payload.put("targetType", matchedType);
            payload.put("remainingSeconds", remainingSec);
            DeepFocusPlugin.emitEvent("graceAlert", payload);
        } else {
            // 30s countdown expired -> bring Levelia Focus to foreground & emit violation
            JSObject violation = new JSObject();
            violation.put("target", activeBlockedTarget);
            violation.put("targetType", activeBlockedType != null ? activeBlockedType : "app");
            violation.put("timestamp", System.currentTimeMillis());
            DeepFocusPlugin.emitEvent("violation", violation);

            cancelGraceAlert(false);
            bringAppToForeground();
        }
    }

    private String detectForegroundPackage() {
        UsageStatsManager usm = (UsageStatsManager) getSystemService(Context.USAGE_STATS_SERVICE);
        if (usm == null) return null;
        long now = System.currentTimeMillis();
        UsageEvents events = usm.queryEvents(now - 5000L, now);
        if (events == null) return null;

        UsageEvents.Event event = new UsageEvents.Event();
        String latestPkg = null;
        long latestTime = 0L;
        while (events.hasNextEvent()) {
            events.getNextEvent(event);
            if (event.getEventType() == UsageEvents.Event.ACTIVITY_RESUMED && event.getTimeStamp() >= latestTime) {
                latestTime = event.getTimeStamp();
                latestPkg = event.getPackageName();
            }
        }
        return latestPkg;
    }

    private boolean isDomainBlocked(String domain, Set<String> rules) {
        String clean = domain.toLowerCase().trim();
        if (clean.startsWith("www.")) clean = clean.substring(4);
        for (String rule : rules) {
            String r = rule.toLowerCase().trim();
            if (r.startsWith("www.")) r = r.substring(4);
            if (clean.equals(r) || clean.endsWith("." + r)) {
                return true;
            }
        }
        return false;
    }

    private void cancelGraceAlert(boolean emitCancelled) {
        boolean hadAlert = graceDeadlineElapsedMs != 0L;
        graceDeadlineElapsedMs = 0L;
        activeBlockedTarget = null;
        activeBlockedType = null;
        dismissOverlay();
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(NOTIF_ID_ALERT);
        if (hadAlert && emitCancelled) {
            DeepFocusPlugin.emitEvent("graceCancelled", new JSObject());
        }
    }

    private void bringAppToForeground() {
        Intent launch = new Intent(this, MainActivity.class);
        launch.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
                | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        );
        startActivity(launch);
    }

    private void showOrUpdateOverlay(String target, int remainingSec) {
        if (!Settings.canDrawOverlays(this) || windowManager == null) return;
        String text = "Return to Levelia Focus in " + remainingSec + "s\n(" + target + ")";
        if (overlayView == null) {
            LinearLayout container = new LinearLayout(this);
            container.setOrientation(LinearLayout.VERTICAL);
            container.setBackgroundColor(Color.parseColor("#E60E0F12"));
            container.setPadding(40, 32, 40, 32);
            container.setGravity(Gravity.CENTER_HORIZONTAL);

            TextView title = new TextView(this);
            title.setText("DEEP FOCUS ALERT");
            title.setTextColor(Color.parseColor("#E5A93C"));
            title.setTextSize(12);
            title.setGravity(Gravity.CENTER);
            container.addView(title);

            overlayMessage = new TextView(this);
            overlayMessage.setText(text);
            overlayMessage.setTextColor(Color.parseColor("#F4F5F7"));
            overlayMessage.setTextSize(15);
            overlayMessage.setPadding(0, 12, 0, 20);
            overlayMessage.setGravity(Gravity.CENTER);
            container.addView(overlayMessage);

            Button returnBtn = new Button(this);
            returnBtn.setText("Return to Levelia Focus");
            returnBtn.setTextColor(Color.parseColor("#0E0F12"));
            returnBtn.setBackgroundColor(Color.parseColor("#E5A93C"));
            returnBtn.setOnClickListener(v -> {
                cancelGraceAlert(true);
                bringAppToForeground();
            });
            container.addView(returnBtn);

            WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                    | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT
            );
            params.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            params.y = 80;

            overlayView = container;
            try {
                windowManager.addView(overlayView, params);
            } catch (Exception ignored) {
                overlayView = null;
            }
        } else if (overlayMessage != null) {
            overlayMessage.setText(text);
        }
    }

    private void dismissOverlay() {
        if (overlayView != null && windowManager != null) {
            try {
                windowManager.removeView(overlayView);
            } catch (Exception ignored) {
            }
            overlayView = null;
            overlayMessage = null;
        }
    }

    private void triggerVibration() {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null && v.hasVibrator()) {
                v.vibrate(VibrationEffect.createOneShot(250, VibrationEffect.DEFAULT_AMPLITUDE));
            }
        } catch (Exception ignored) {
        }
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel monitor = new NotificationChannel(
                CHANNEL_MONITOR,
                "Deep Focus Session",
                NotificationManager.IMPORTANCE_LOW
            );
            NotificationChannel alert = new NotificationChannel(
                CHANNEL_ALERT,
                "Deep Focus Alerts",
                NotificationManager.IMPORTANCE_HIGH
            );
            alert.enableVibration(true);
            nm.createNotificationChannel(monitor);
            nm.createNotificationChannel(alert);
        }
    }

    private Notification buildMonitorNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        return new NotificationCompat.Builder(this, CHANNEL_MONITOR)
            .setContentTitle("Levelia Deep Focus Active")
            .setContentText("Watching only your selected blocked apps & sites.")
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setOngoing(true)
            .setContentIntent(pi)
            .build();
    }

    private void showAlertNotification(String target, int remainingSec) {
        Intent openIntent = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(
            this,
            1,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Notification n = new NotificationCompat.Builder(this, CHANNEL_ALERT)
            .setContentTitle("Return to Levelia Focus (" + remainingSec + "s)")
            .setContentText("Blocked item detected: " + target)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pi)
            .build();
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIF_ID_ALERT, n);
    }
}
