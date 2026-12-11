package io.github.swapnilskumbhar.bolo.app;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Bolo's data on the phone, in SQLite (bolo.db in the app's private storage). Nothing leaves the phone.
 *
 * The web app keeps each khata as one JSON document under a key (the same keys it used in
 * localStorage), so this is a key-value table. A value is stored in pieces of at most CHUNK
 * characters: Android cannot read a single row bigger than about 2 MB, and a busy shop's khata
 * grows past that in time.
 *
 * Capacitor runs plugin calls one after another on one thread, so writes land in the order the
 * app made them.
 */
@CapacitorPlugin(name = "BoloDb")
public class BoloDbPlugin extends Plugin {
    private static final int CHUNK = 256 * 1024;
    private Helper helper;

    private static final class Helper extends SQLiteOpenHelper {
        Helper(Context ctx) { super(ctx, "bolo.db", null, 1); }

        @Override
        public void onConfigure(SQLiteDatabase db) { db.enableWriteAheadLogging(); }

        @Override
        public void onCreate(SQLiteDatabase db) {
            db.execSQL("CREATE TABLE kv (k TEXT NOT NULL, part INTEGER NOT NULL, v TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (k, part))");
        }

        @Override
        public void onUpgrade(SQLiteDatabase db, int from, int to) { /* version 1 only */ }
    }

    @Override
    public void load() { helper = new Helper(getContext()); }

    /** Every key and value: { items: { key: value } }. */
    @PluginMethod
    public void getAll(PluginCall call) {
        try {
            JSObject items = new JSObject();
            StringBuilder cur = null;
            String curKey = null;
            try (Cursor c = helper.getReadableDatabase().rawQuery("SELECT k, v FROM kv ORDER BY k, part", null)) {
                while (c.moveToNext()) {
                    String k = c.getString(0);
                    if (!k.equals(curKey)) {
                        if (curKey != null) items.put(curKey, cur.toString());
                        curKey = k;
                        cur = new StringBuilder();
                    }
                    cur.append(c.getString(1));
                }
            }
            if (curKey != null) items.put(curKey, cur.toString());
            JSObject r = new JSObject();
            r.put("items", items);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("read failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void set(PluginCall call) {
        String k = call.getString("key");
        String v = call.getString("value");
        if (k == null || v == null) { call.reject("key and value needed"); return; }
        SQLiteDatabase db = helper.getWritableDatabase();
        db.beginTransaction();
        try {
            db.delete("kv", "k = ?", new String[] { k });
            long now = System.currentTimeMillis();
            int part = 0;
            int i = 0;
            do {
                int end = Math.min(v.length(), i + CHUNK);
                // Never split a surrogate pair (emoji) across two pieces.
                if (end < v.length() && Character.isHighSurrogate(v.charAt(end - 1))) end--;
                ContentValues row = new ContentValues();
                row.put("k", k);
                row.put("part", part++);
                row.put("v", v.substring(i, end));
                row.put("updated", now);
                db.insertOrThrow("kv", null, row);
                i = end;
            } while (i < v.length());
            db.setTransactionSuccessful();
            call.resolve();
        } catch (Exception e) {
            call.reject("write failed: " + e.getMessage());
        } finally {
            db.endTransaction();
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String k = call.getString("key");
        if (k == null) { call.reject("key needed"); return; }
        try {
            helper.getWritableDatabase().delete("kv", "k = ?", new String[] { k });
            call.resolve();
        } catch (Exception e) {
            call.reject("delete failed: " + e.getMessage());
        }
    }
}
