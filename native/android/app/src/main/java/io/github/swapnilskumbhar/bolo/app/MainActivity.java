package io.github.swapnilskumbhar.bolo.app;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Bolo's own plugins: on-device hearing, on-device voice, SQLite storage, sharing files, picking a contact.
        registerPlugin(BoloSpeechPlugin.class);
        registerPlugin(BoloVoicePlugin.class);
        registerPlugin(BoloDbPlugin.class);
        registerPlugin(BoloSharePlugin.class);
        registerPlugin(BoloContactsPlugin.class);
        super.onCreate(savedInstanceState);

        // Back button: the page closes an open sheet or goes back to the 🎙️ Bolo screen
        // (window.boloBack in app.js). If it has nothing to close, the usual Android behaviour.
        OnBackPressedCallback back = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                if (wv == null) { systemBack(this); return; }
                wv.evaluateJavascript("(window.boloBack && window.boloBack()) ? 1 : 0", (handled) -> {
                    if (!"1".equals(handled)) systemBack(this);
                });
            }
        };
        getOnBackPressedDispatcher().addCallback(this, back);
    }

    private void systemBack(OnBackPressedCallback cb) {
        cb.setEnabled(false);
        getOnBackPressedDispatcher().onBackPressed();
        cb.setEnabled(true);
    }
}
