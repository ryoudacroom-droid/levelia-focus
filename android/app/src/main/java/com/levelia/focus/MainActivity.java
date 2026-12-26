package com.levelia.focus;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.net.URISyntaxException;

public class MainActivity extends BridgeActivity {

    private static final String APP_HOST = "levelia-focus.pages.dev";
    private static final String OFFLINE_PAGE = "file:///android_asset/offline.html";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalBackupPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (this.bridge != null) {
            // Bridge.Builder installs its listener list after loading the plugins.
            ((LocalBackupPlugin) bridge.getPlugin("LocalBackup").getInstance()).watchNavigation();
            this.bridge.setWebViewClient(new BridgeWebViewClient(this.bridge) {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri uri = request.getUrl();
                    if (uri == null) {
                        return false;
                    }

                    String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(java.util.Locale.ROOT) : "";
                    String host = uri.getHost() != null ? uri.getHost().toLowerCase(java.util.Locale.ROOT) : "";

                    // Keep Levelia Focus app pages, localhost, and local offline fallback inside WebView
                    boolean isInternal =
                        "file".equals(scheme) ||
                        "about".equals(scheme) ||
                        "data".equals(scheme) ||
                        "blob".equals(scheme) ||
                        APP_HOST.equals(host) ||
                        "localhost".equals(host) ||
                        "127.0.0.1".equals(host);

                    if (isInternal) {
                        return super.shouldOverrideUrlLoading(view, request);
                    }

                    // Open external URLs (InstaPay, ipn.eg, OAuth, GitHub APK, tel:, mailto:, intent://) externally
                    return openExternally(uri, scheme);
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request != null && request.isForMainFrame()) {
                        Uri failingUri = request.getUrl();
                        String scheme = failingUri != null && failingUri.getScheme() != null
                            ? failingUri.getScheme().toLowerCase(java.util.Locale.ROOT)
                            : "";
                        String host = failingUri != null && failingUri.getHost() != null
                            ? failingUri.getHost().toLowerCase(java.util.Locale.ROOT)
                            : "";
                        boolean isLocalBundled =
                            "file".equals(scheme) ||
                            "localhost".equals(host) ||
                            "127.0.0.1".equals(host);
                        if (!isLocalBundled) {
                            view.loadUrl(OFFLINE_PAGE);
                            return;
                        }
                    }
                    super.onReceivedError(view, request, error);
                }
            });
        }
    }

    private boolean openExternally(Uri uri, String scheme) {
        try {
            if ("intent".equals(scheme)) {
                Intent intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                startActivity(intent);
                return true;
            }
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | URISyntaxException ignored) {
            return true;
        }
    }
}
