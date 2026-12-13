package io.github.swapnilskumbhar.bolo.app;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Hands a file Bolo made (backup, Excel, parchi) to Android's share screen: WhatsApp, Drive, Files...
 * A WebView has neither navigator.share nor downloads, so the website's way does nothing in the app.
 * Bolo itself still has no internet access: the file goes only to the app the shopkeeper picks.
 */
@CapacitorPlugin(name = "BoloShare")
public class BoloSharePlugin extends Plugin {
    private static final String CHOSEN = "io.github.swapnilskumbhar.bolo.app.SHARE_CHOSEN";
    private volatile boolean chosen;
    private BroadcastReceiver receiver;

    @Override
    public void load() {
        receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) { chosen = true; }
        };
        ContextCompat.registerReceiver(getContext(), receiver, new IntentFilter(CHOSEN), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    protected void handleOnDestroy() {
        if (receiver != null) getContext().unregisterReceiver(receiver);
        receiver = null;
    }

    /** share({ name, data or base64, mime, title }) -> { shared }: true only if an app was picked on the share screen. */
    @PluginMethod
    public void share(PluginCall call) {
        String data = call.getString("data");
        String name = new File(call.getString("name", "bolo.txt")).getName(); // a plain file name, never a path
        String base64 = call.getString("base64"); // a PDF: bytes, not text
        if (data == null && base64 == null) { call.reject("data missing"); return; }
        try {
            File dir = new File(getContext().getCacheDir(), "share");
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete(); // only the latest copy stays behind
            if (!dir.isDirectory() && !dir.mkdirs()) throw new java.io.IOException("no share folder");
            File file = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(file)) { out.write(base64 != null ? Base64.decode(base64, Base64.DEFAULT) : data.getBytes(StandardCharsets.UTF_8)); }

            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND)
                .setType(call.getString("mime", "application/octet-stream"))
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(ClipData.newRawUri(name, uri));
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            PendingIntent picked = PendingIntent.getBroadcast(getContext(), 0, new Intent(CHOSEN).setPackage(getContext().getPackageName()), flags);
            chosen = false;
            startActivityForResult(call, Intent.createChooser(send, call.getString("title", name), picked.getIntentSender()), "closed");
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    /** The share screen closed. "Which app" arrives as a broadcast at about the same moment, so give it a beat. */
    @ActivityCallback
    private void closed(PluginCall call, ActivityResult result) {
        if (call == null) return;
        new Handler(Looper.getMainLooper()).postDelayed(() -> call.resolve(new JSObject().put("shared", chosen)), 600);
    }
}
