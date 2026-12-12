package io.github.swapnilskumbhar.bolo.app;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.res.AssetManager;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * The speech models ship inside the APK (assets/models/...), but Vosk and the voice need real files.
 * Copy a model folder to the app's private storage once per installed version of the app.
 * The copy goes to a temporary folder first, so a copy cut short by a closed app is never used.
 */
final class ModelFiles {
    private ModelFiles() {}

    static synchronized File unpack(Context ctx, String assetDir) throws IOException {
        File dest = new File(ctx.getFilesDir(), assetDir);
        File mark = new File(dest, ".installed");
        String version = installedVersion(ctx);
        if (mark.isFile() && version.equals(read(mark))) return dest;

        File tmp = new File(dest.getPath() + ".tmp");
        delete(tmp);
        copy(ctx.getAssets(), assetDir, tmp);
        try (OutputStream out = new FileOutputStream(new File(tmp, ".installed"))) {
            out.write(version.getBytes(StandardCharsets.UTF_8));
        }
        delete(dest);
        if (!tmp.renameTo(dest)) throw new IOException("could not move " + tmp);
        return dest;
    }

    private static String installedVersion(Context ctx) {
        try {
            PackageInfo p = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            return p.versionCode + ":" + p.lastUpdateTime;
        } catch (Exception e) {
            return "0";
        }
    }

    private static void copy(AssetManager am, String path, File to) throws IOException {
        String[] children = am.list(path);
        if (children == null || children.length == 0) {
            File parent = to.getParentFile();
            if (parent != null && !parent.isDirectory() && !parent.mkdirs()) throw new IOException("mkdir " + parent);
            try (InputStream in = am.open(path); OutputStream out = new FileOutputStream(to)) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
            return;
        }
        if (!to.isDirectory() && !to.mkdirs()) throw new IOException("mkdir " + to);
        for (String c : children) copy(am, path + "/" + c, new File(to, c));
    }

    private static String read(File f) {
        try (InputStream in = new java.io.FileInputStream(f)) {
            byte[] b = new byte[(int) Math.min(f.length(), 256)];
            int n = in.read(b);
            return n > 0 ? new String(b, 0, n, StandardCharsets.UTF_8) : "";
        } catch (IOException e) {
            return "";
        }
    }

    private static void delete(File f) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) delete(k);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
