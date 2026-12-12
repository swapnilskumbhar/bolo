package io.github.swapnilskumbhar.bolo.app;

import android.Manifest;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.SystemClock;
import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;

/**
 * Speech to text on the phone, with Vosk and its small Hindi model (bundled in the APK).
 * No internet and no Google app needed.
 *
 * Same shape as the speech-recognition plugin the app used before, so speech.js changes little:
 *  - start({ maxResults }) resolves once the mic is open;
 *  - "partialResults" { matches: [text, ...] } whenever the words so far change, and once more
 *    with the final text (and other readings) after stop();
 *  - "listeningState" { status: "started" | "stopped" };
 *  - stop() ends listening. Listening also ends by itself if nothing is said for a while.
 */
@CapacitorPlugin(
    name = "BoloSpeech",
    permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = BoloSpeechPlugin.MIC) }
)
public class BoloSpeechPlugin extends Plugin {
    static final String MIC = "speechRecognition";
    private static final String TAG = "BoloSpeech";
    private static final int RATE = 16000;
    private static final long NO_SPEECH_MS = 8000; // nothing heard at all: give up, like Android's recognizer
    private static final long MAX_MS = 30000;

    private final CountDownLatch loaded = new CountDownLatch(1);
    private volatile Model model;
    private volatile String loadError = null;
    private volatile Session session;

    private volatile byte[] lastAudio; // the last sentence, for rehear()

    private static final class Session {
        volatile boolean stop = false;
        final java.io.ByteArrayOutputStream audio = new java.io.ByteArrayOutputStream();
    }

    @Override
    public void load() {
        Thread t = new Thread(() -> {
            long t0 = SystemClock.elapsedRealtime();
            try {
                File dir = ModelFiles.unpack(getContext(), "models/vosk-hi");
                model = new Model(dir.getAbsolutePath());
                Log.i(TAG, "model ready in " + (SystemClock.elapsedRealtime() - t0) + " ms");
            } catch (Throwable e) {
                loadError = String.valueOf(e.getMessage());
                Log.e(TAG, "model failed", e);
            } finally {
                loaded.countDown();
            }
        }, "bolo-vosk-load");
        t.start();
    }

    @PluginMethod
    public void available(PluginCall call) {
        JSObject r = new JSObject();
        r.put("available", loadError == null);
        r.put("ready", model != null);
        call.resolve(r);
    }

    /** Resolves when the model is loaded (the first start after install copies it, a few seconds). */
    @PluginMethod
    public void prepare(PluginCall call) {
        new Thread(() -> {
            if (!waitForModel()) { call.reject("model: " + loadError); return; }
            JSObject r = new JSObject();
            r.put("ready", true);
            call.resolve(r);
        }, "bolo-vosk-prepare").start();
    }

    @PluginMethod
    public void isListening(PluginCall call) {
        JSObject r = new JSObject();
        r.put("listening", session != null);
        call.resolve(r);
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState(MIC) != PermissionState.GRANTED) {
            requestPermissionForAlias(MIC, call, "micAnswered");
            return;
        }
        begin(call);
    }

    @PermissionCallback
    private void micAnswered(PluginCall call) {
        if (getPermissionState(MIC) == PermissionState.GRANTED) begin(call);
        else call.reject("Missing permission");
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Session s = session;
        if (s != null) s.stop = true;
        call.resolve();
    }

    /**
     * rehear({ phrases }) -> { text }: the last sentence again, choosing only among these phrases, or "" if none fits.
     * Its audio is kept in memory only, and only until the next time the mic is used.
     */
    @PluginMethod
    public void rehear(PluginCall call) {
        JSArray phrases = call.getArray("phrases");
        byte[] audio = lastAudio;
        if (phrases == null || audio == null || model == null) { call.resolve(new JSObject().put("text", "")); return; }
        new Thread(() -> {
            phrases.put("[unk]");
            try (Recognizer rz = new Recognizer(model, RATE, phrases.toString())) {
                StringBuilder said = new StringBuilder();
                byte[] part = new byte[RATE / 5]; // 100 ms
                for (int at = 0; at < audio.length; at += part.length) {
                    int n = Math.min(part.length, audio.length - at);
                    System.arraycopy(audio, at, part, 0, n);
                    if (rz.acceptWaveForm(part, n)) append(said, clean(new JSONObject(rz.getResult()).optString("text")));
                }
                append(said, clean(new JSONObject(rz.getFinalResult()).optString("text")));
                Log.i(TAG, "heard again, " + (said.length() == 0 ? "no match" : "matched"));
                call.resolve(new JSObject().put("text", said.toString()));
            } catch (Throwable e) {
                Log.e(TAG, "rehear failed", e);
                call.resolve(new JSObject().put("text", ""));
            }
        }, "bolo-vosk-rehear").start();
    }

    private boolean waitForModel() {
        try {
            loaded.await(60, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return model != null;
    }

    private void begin(PluginCall call) {
        Session old = session;
        if (old != null) old.stop = true;
        int maxResults = Math.max(1, Math.min(5, call.getInt("maxResults", 4)));
        Session s = new Session();
        session = s;
        lastAudio = null;
        new Thread(() -> run(s, call, maxResults), "bolo-vosk-listen").start();
    }

    private void run(Session s, PluginCall call, int maxResults) {
        if (!waitForModel()) { call.reject("model: " + loadError); if (session == s) session = null; return; }
        int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord rec = null;
        Recognizer rz = null;
        try {
            rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT, Math.max(min, RATE));
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException("mic not ready");
            rz = new Recognizer(model, RATE);
            rz.setMaxAlternatives(maxResults);
            rec.startRecording();
            if (rec.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) throw new IllegalStateException("RecognitionService busy");
        } catch (Throwable e) {
            Log.e(TAG, "start failed", e);
            if (rec != null) rec.release();
            if (rz != null) rz.close();
            if (session == s) session = null;
            call.reject(String.valueOf(e.getMessage()));
            return;
        }
        call.resolve();
        state("started");

        // Vosk finishes a phrase at each pause; keep the finished phrases and add the current one.
        StringBuilder said = new StringBuilder();
        // Usually the phrase is already finished when the mic stops (Bolo waits for a pause), so the other
        // readings come with that last finished phrase, not with getFinalResult(). Keep them.
        String beforeLast = "";
        List<String> lastAlts = new ArrayList<>();
        String shown = "";
        short[] buf = new short[RATE / 10]; // 100 ms
        long t0 = SystemClock.elapsedRealtime();
        try {
            while (!s.stop) {
                int n = rec.read(buf, 0, buf.length);
                if (n < 0) break;
                if (n == 0) continue;
                for (int i = 0; i < n; i++) { s.audio.write(buf[i] & 0xff); s.audio.write(buf[i] >> 8); } // little-endian
                String now;
                if (rz.acceptWaveForm(buf, n)) {
                    List<String> a = alternatives(rz.getResult());
                    if (!a.isEmpty()) {
                        beforeLast = said.toString();
                        lastAlts = a;
                        append(said, a.get(0));
                    }
                    now = said.toString();
                } else {
                    now = join(said.toString(), partial(rz.getPartialResult()));
                }
                if (!now.equals(shown)) { shown = now; matches(listOf(now)); }
                long ms = SystemClock.elapsedRealtime() - t0;
                if ((shown.isEmpty() && ms > NO_SPEECH_MS) || ms > MAX_MS) break;
            }
            rec.stop();
            lastAudio = s.audio.toByteArray();
            // The last words, and other readings of them.
            List<String> alts = alternatives(rz.getFinalResult());
            List<String> out = new ArrayList<>();
            for (String a : alts) out.add(join(said.toString(), a));
            if (out.isEmpty()) for (String a : lastAlts) out.add(join(beforeLast, a));
            if (out.isEmpty() || out.get(0).isEmpty()) { out.clear(); out.add(shown); }
            if (!out.get(0).isEmpty()) matches(dedupe(out));
            // Counts only, never the words: the khata stays private even in debug logs.
            Log.i(TAG, "listened " + (SystemClock.elapsedRealtime() - t0) + " ms, " + (out.get(0).isEmpty() ? 0 : out.get(0).split(" ").length)
                + " words, " + out.size() + " readings" + (s.stop ? "" : " (ended by itself)"));
        } catch (Throwable e) {
            Log.e(TAG, "listening failed", e);
        } finally {
            rec.release();
            rz.close();
            if (session == s) session = null;
            state("stopped");
        }
    }

    private void state(String status) {
        JSObject d = new JSObject();
        d.put("status", status);
        notifyListeners("listeningState", d);
    }

    private void matches(List<String> list) {
        JSObject d = new JSObject();
        JSArray a = new JSArray();
        for (String m : list) a.put(m);
        d.put("matches", a);
        notifyListeners("partialResults", d);
    }

    private static String clean(String t) {
        // Vosk marks words it could not place as [unk] / <unk>.
        return t == null ? "" : t.replaceAll("\\[unk\\]|<unk>", " ").replaceAll("\\s+", " ").trim();
    }

    private static String partial(String json) {
        try { return clean(new JSONObject(json).optString("partial")); } catch (Exception e) { return ""; }
    }

    /** Result JSON is {"text": ...} or, with alternatives on, {"alternatives": [{"text": ...}, ...]}. */
    private static List<String> alternatives(String json) {
        List<String> out = new ArrayList<>();
        try {
            JSONObject o = new JSONObject(json);
            JSONArray arr = o.optJSONArray("alternatives");
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    String t = clean(arr.getJSONObject(i).optString("text"));
                    if (!t.isEmpty()) out.add(t);
                }
            } else {
                String t = clean(o.optString("text"));
                if (!t.isEmpty()) out.add(t);
            }
        } catch (Exception ignored) {
            // nothing usable
        }
        return out;
    }

    private static void append(StringBuilder sb, String t) {
        if (t.isEmpty()) return;
        if (sb.length() > 0) sb.append(' ');
        sb.append(t);
    }

    private static String join(String a, String b) {
        if (a.isEmpty()) return b;
        if (b.isEmpty()) return a;
        return a + " " + b;
    }

    private static List<String> listOf(String s) {
        List<String> l = new ArrayList<>();
        l.add(s);
        return l;
    }

    private static List<String> dedupe(List<String> l) {
        return new ArrayList<>(new LinkedHashSet<>(l));
    }
}
