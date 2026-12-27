package com.levelia.focus;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.webkit.WebView;
import com.getcapacitor.WebViewListener;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.UUID;

@CapacitorPlugin(name = "LocalBackup")
public class LocalBackupPlugin extends Plugin {
    private static final int BLOCK = 49152;
    private InputStream input;
    private OutputStream output;
    private String ticket;
    private PluginCall pending;
    private boolean destroyed;

    void watchNavigation() {
        bridge.addWebViewListener(new WebViewListener() {
            @Override
            public void onPageStarted(WebView view) {
                // The old JS context can no longer consume a ticket.
                execute(() -> abandon(false));
            }
        });
    }

    private synchronized void abandon(boolean destroy) {
        destroyed |= destroy;
        if (pending != null) bridge.releaseCall(pending);
        pending = null;
        release();
    }

    @PluginMethod
    public synchronized void choose(PluginCall call) {
        if (destroyed || pending != null || ticket != null) { call.reject("busy"); return; }
        boolean save = Boolean.TRUE.equals(call.getBoolean("save"));
        Intent intent = new Intent(save ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(save ? "application/octet-stream" : "*/*");
        if (save) {
            String name = call.getString("portableName");
            if (name == null || !name.matches("Levelia-[a-f0-9]{8}-[0-9]{1,4}\\.levelia")) {
                name = "Levelia-" + System.currentTimeMillis() + ".lvbackup";
            }
            intent.putExtra(Intent.EXTRA_TITLE, name);
        }
        pending = call;
        try {
            startActivityForResult(call, intent, "selected");
        } catch (RuntimeException e) {
            pending = null;
            call.reject("picker unavailable");
        }
    }

    @ActivityCallback
    private void selected(PluginCall call, ActivityResult result) {
        execute(() -> openDocument(call, result));
    }

    private synchronized void openDocument(PluginCall call, ActivityResult result) {
        // A restored or repeated result must never open/truncate a document.
        if (destroyed || call == null || pending != call) return;
        pending = null;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            call.reject("cancelled"); return;
        }
        if (result.getResultCode() != Activity.RESULT_OK || uri == null ||
            !"content".equals(uri.getScheme()) || uri.getAuthority() == null) {
            call.reject("provider"); return;
        }
        try {
            if (Boolean.TRUE.equals(call.getBoolean("save"))) {
                output = getContext().getContentResolver().openOutputStream(uri, "wt");
            } else {
                input = getContext().getContentResolver().openInputStream(uri);
            }
            if (input == null && output == null) throw new IOException();
            ticket = UUID.randomUUID().toString();
            JSObject value = new JSObject();
            value.put("ticket", ticket);
            call.resolve(value);
        } catch (IOException | RuntimeException e) {
            release();
            call.reject("provider");
        }
    }

    private boolean valid(PluginCall call) {
        if (ticket != null && ticket.equals(call.getString("ticket"))) return true;
        call.reject("closed");
        return false;
    }

    @PluginMethod
    public synchronized void read(PluginCall call) {
        if (!valid(call)) return;
        if (input == null) { call.reject("mode"); return; }
        try {
            byte[] bytes = new byte[BLOCK];
            int n = input.read(bytes);
            JSObject value = new JSObject();
            value.put("data", n < 0 ? "" : Base64.encodeToString(bytes, 0, n, Base64.NO_WRAP));
            call.resolve(value);
        } catch (IOException | RuntimeException e) {
            release();
            call.reject("read failed");
        }
    }

    @PluginMethod
    public synchronized void write(PluginCall call) {
        if (!valid(call)) return;
        String data = call.getString("data");
        if (output == null || data == null || data.length() > 65536) { call.reject("block"); return; }
        try {
            output.write(Base64.decode(data, Base64.NO_WRAP));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            release();
            call.reject("write failed");
        }
    }

    private synchronized boolean release() {
        try {
            if (input != null) input.close();
            if (output != null) output.close();
            return true;
        } catch (IOException | RuntimeException e) {
            return false;
        } finally {
            ticket = null;
            input = null;
            output = null;
        }
    }

    @PluginMethod
    public synchronized void finish(PluginCall call) {
        if (!valid(call)) return;
        if (release()) call.resolve();
        else call.reject("close failed");
    }

    @Override
    protected void handleOnDestroy() { abandon(true); }
}
