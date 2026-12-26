package com.levelia.focus;

import static org.junit.Assert.*;
import com.getcapacitor.PluginCall;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import org.junit.Test;

public class LocalBackupPluginTest {
    private final LocalBackupPlugin plugin = new LocalBackupPlugin();

    private static class Call extends PluginCall {
        String result;
        Call() { super(null, "LocalBackup", "1", "test", null); }
        @Override public String getString(String key) { return "ticket"; }
        @Override public void reject(String message) { result = message; }
        @Override public void resolve() { result = "ok"; }
    }

    // Inject provider streams without granting production code a test-only API.
    private void set(String field, Object value) throws Exception {
        var member = LocalBackupPlugin.class.getDeclaredField(field);
        member.setAccessible(true);
        member.set(plugin, value);
    }

    @Test public void failedCloseInvalidatesTicket() throws Exception {
        set("ticket", "ticket");
        set("output", new OutputStream() {
            public void write(int b) {}
            public void close() throws IOException { throw new IOException("full"); }
        });
        Call call = new Call();
        plugin.finish(call);
        assertEquals("close failed", call.result);
        plugin.finish(call);
        assertEquals("closed", call.result);
    }

    @Test public void revokedReadClosesOnceEvenOnDestroy() throws Exception {
        int[] closes = {0};
        set("ticket", "ticket");
        set("input", new InputStream() {
            public int read() { throw new SecurityException(); }
            public void close() { closes[0]++; }
        });
        Call call = new Call();
        plugin.read(call);
        assertEquals("read failed", call.result);
        plugin.handleOnDestroy();
        assertEquals(1, closes[0]);
        plugin.choose(call);
        assertEquals("busy", call.result);
    }

    @Test public void restoredOrDuplicateCallbackCannotConsumeAnotherRequest() throws Exception {
        var open = LocalBackupPlugin.class.getDeclaredMethod("openDocument",
            PluginCall.class, androidx.activity.result.ActivityResult.class);
        open.setAccessible(true);
        Call original = new Call();
        open.invoke(plugin, original, null);
        set("pending", original);
        open.invoke(plugin, new Call(), null);
        Call second = new Call();
        plugin.choose(second);
        assertEquals("busy", second.result);
    }
}
