package com.levelia.focus;

import android.accessibilityservice.AccessibilityService;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import java.net.URI;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Optional AccessibilityService used strictly to read the active browser URL bar
 * domain when a Deep Focus session is running, so blocked websites trigger the
 * same 30-second grace alert as blocked apps.
 */
public class DeepFocusAccessibilityService extends AccessibilityService {

    private static volatile boolean running = false;
    private static volatile String latestBrowserDomain = null;

    private static final Map<String, String[]> URL_BAR_IDS = new HashMap<>();
    static {
        URL_BAR_IDS.put("com.android.chrome", new String[] { "com.android.chrome:id/url_bar" });
        URL_BAR_IDS.put("com.chrome.beta", new String[] { "com.chrome.beta:id/url_bar" });
        URL_BAR_IDS.put("com.brave.browser", new String[] { "com.brave.browser:id/url_bar" });
        URL_BAR_IDS.put("com.microsoft.emmx", new String[] { "com.microsoft.emmx:id/url_bar" });
        URL_BAR_IDS.put("org.mozilla.firefox", new String[] { "org.mozilla.firefox:id/mozac_browser_toolbar_url_view" });
        URL_BAR_IDS.put("com.sec.android.app.sbrowser", new String[] { "com.sec.android.app.sbrowser:id/location_bar_edit_text" });
        URL_BAR_IDS.put("com.opera.browser", new String[] { "com.opera.browser:id/url_field" });
        URL_BAR_IDS.put("com.duckduckgo.mobile.android", new String[] { "com.duckduckgo.mobile.android:id/omnibarTextInput" });
    }

    public static boolean isRunning() {
        return running;
    }

    public static String getLatestBrowserDomain() {
        return latestBrowserDomain;
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        running = true;
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getPackageName() == null) return;
        String pkg = event.getPackageName().toString().toLowerCase();
        String[] ids = URL_BAR_IDS.get(pkg);
        if (ids == null) return;

        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return;

        try {
            for (String viewId : ids) {
                List<AccessibilityNodeInfo> nodes = root.findAccessibilityNodeInfosByViewId(viewId);
                if (nodes != null && !nodes.isEmpty()) {
                    CharSequence text = nodes.get(0).getText();
                    if (text != null) {
                        String host = extractHost(text.toString());
                        if (host != null) {
                            latestBrowserDomain = host;
                            return;
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onInterrupt() {
        // No-op
    }

    @Override
    public void onDestroy() {
        running = false;
        latestBrowserDomain = null;
        super.onDestroy();
    }

    private String extractHost(String raw) {
        String s = raw.trim().toLowerCase();
        if (s.isEmpty() || !s.contains(".") || s.contains(" ")) return null;
        try {
            String candidate = (s.startsWith("http://") || s.startsWith("https://")) ? s : ("https://" + s);
            String host = URI.create(candidate).getHost();
            if (host == null) return null;
            if (host.startsWith("www.")) host = host.substring(4);
            return host;
        } catch (Exception ignored) {
            return null;
        }
    }
}
