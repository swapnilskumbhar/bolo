package io.github.swapnilskumbhar.bolo.app;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.SystemClock;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig;
import java.io.File;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import kotlin.jvm.functions.Function1;

/**
 * Text to speech on the phone: sherpa-onnx running a Piper Hindi voice bundled in the APK.
 * No internet, and no need for the phone to have a Hindi voice installed.
 *
 * speak({ text, rate }) resolves when the sentence has finished playing (or was stopped).
 * stop() cuts off whatever is playing. Text should be in Devanagari: the voice reads Roman
 * letters as English (speech.js converts Bolo's Hinglish before calling this).
 */
@CapacitorPlugin(name = "BoloVoice")
public class BoloVoicePlugin extends Plugin {
    private static final String TAG = "BoloVoice";
    private static final String VOICE_FILE = "hi_IN-priyamvada-medium.onnx";

    private final CountDownLatch loaded = new CountDownLatch(1);
    private final ExecutorService speaker = Executors.newSingleThreadExecutor();
    private final AtomicInteger turn = new AtomicInteger(); // each speak() and stop() moves it on
    private volatile OfflineTts tts;
    private volatile String loadError = null;
    private volatile AudioTrack track;

    @Override
    public void load() {
        Thread t = new Thread(() -> {
            long t0 = SystemClock.elapsedRealtime();
            try {
                File dir = ModelFiles.unpack(getContext(), "models/piper-hi");
                OfflineTtsVitsModelConfig vits = new OfflineTtsVitsModelConfig();
                vits.setModel(new File(dir, VOICE_FILE).getAbsolutePath());
                vits.setTokens(new File(dir, "tokens.txt").getAbsolutePath());
                vits.setDataDir(new File(dir, "espeak-ng-data").getAbsolutePath());
                OfflineTtsModelConfig mc = new OfflineTtsModelConfig();
                mc.setVits(vits);
                mc.setNumThreads(Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)));
                mc.setProvider("cpu");
                mc.setDebug(false);
                OfflineTtsConfig cfg = new OfflineTtsConfig();
                cfg.setModel(mc);
                cfg.setMaxNumSentences(1); // hand each sentence to the speaker as soon as it is ready
                tts = new OfflineTts(null, cfg);
                Log.i(TAG, "voice ready in " + (SystemClock.elapsedRealtime() - t0) + " ms, " + tts.sampleRate() + " Hz");
            } catch (Throwable e) {
                loadError = String.valueOf(e.getMessage());
                Log.e(TAG, "voice failed", e);
            } finally {
                loaded.countDown();
            }
        }, "bolo-tts-load");
        t.start();
    }

    @PluginMethod
    public void available(PluginCall call) {
        JSObject r = new JSObject();
        r.put("available", loadError == null);
        r.put("ready", tts != null);
        call.resolve(r);
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        float rate = call.getFloat("rate", 1.0f);
        int my = turn.incrementAndGet();
        halt();
        if (text == null || text.trim().isEmpty()) { call.resolve(); return; }
        speaker.execute(() -> {
            try {
                if (my != turn.get()) { call.resolve(); return; }
                loaded.await(60, TimeUnit.SECONDS);
                if (tts == null) { call.reject("voice: " + loadError); return; }
                play(text, rate, my);
                call.resolve();
            } catch (Throwable e) {
                Log.e(TAG, "speak failed", e);
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        turn.incrementAndGet();
        halt();
        call.resolve();
    }

    private void halt() {
        AudioTrack t = track;
        if (t == null) return;
        try { t.pause(); t.flush(); } catch (Throwable ignored) { /* already released */ }
    }

    private void play(String text, float rate, int my) throws InterruptedException {
        int sr = tts.sampleRate();
        int min = AudioTrack.getMinBufferSize(sr, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioTrack t = new AudioTrack(
            new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build(),
            new AudioFormat.Builder().setSampleRate(sr).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build(),
            // Bytes, a whole number of 16-bit samples: about half a second.
            (Math.max(min, sr) / 2) * 2, AudioTrack.MODE_STREAM, AudioManager.AUDIO_SESSION_ID_GENERATE);
        track = t;
        final long[] written = { 0 };
        final long t0 = SystemClock.elapsedRealtime();
        final long[] firstSound = { -1 };
        try {
            t.play();
            float speed = Math.max(0.5f, Math.min(2.0f, rate));
            tts.generateWithCallback(text, 0, speed, new Function1<float[], Integer>() {
                @Override
                public Integer invoke(float[] samples) {
                    if (my != turn.get()) return 0; // stopped: generate no more
                    if (firstSound[0] < 0) firstSound[0] = SystemClock.elapsedRealtime() - t0;
                    short[] pcm = new short[samples.length];
                    for (int i = 0; i < samples.length; i++) {
                        float v = Math.max(-1f, Math.min(1f, samples[i]));
                        pcm[i] = (short) (v * 32767);
                    }
                    int off = 0;
                    while (off < pcm.length && my == turn.get()) {
                        int n = t.write(pcm, off, pcm.length - off);
                        if (n <= 0) break;
                        off += n;
                    }
                    written[0] += off;
                    return my == turn.get() ? 1 : 0;
                }
            });
            if (written[0] == 0) throw new IllegalStateException("the voice made no sound for: " + text);
            Log.i(TAG, "first sound after " + firstSound[0] + " ms, " + (written[0] * 1000L / sr) + " ms of speech");
            // Wait for the last samples to come out of the speaker.
            long deadline = SystemClock.elapsedRealtime() + (written[0] * 1000L) / sr + 1500;
            while (my == turn.get() && t.getPlaybackHeadPosition() < written[0] && SystemClock.elapsedRealtime() < deadline) {
                Thread.sleep(20);
            }
        } finally {
            if (track == t) track = null;
            try { t.stop(); } catch (Throwable ignored) { /* not playing */ }
            t.release();
        }
    }

    @Override
    protected void handleOnDestroy() {
        turn.incrementAndGet();
        halt();
        // The voice itself is not released here: a sentence may still be generating on the speaker
        // thread, and the process is going away anyway.
        speaker.shutdownNow();
    }
}
