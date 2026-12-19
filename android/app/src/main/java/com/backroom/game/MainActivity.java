package com.backroom.game;

import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.view.HapticFeedbackConstants;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    // The game is served from GitHub Pages. Pushing to GitHub updates the app; the
    // service worker caches it, so it also works offline after the first launch.
    private static final String URL = "https://wh173-0u7.github.io/Drug/";
    private WebView web;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setBackgroundColor(0xFF0D0F14);
        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Haptics(), "BurnerHaptics"); // the dial's clicks
        if (b == null) web.loadUrl(URL); else web.restoreState(b);
    }

    // Phone haptics for the menu dial: a light tick per notch, a firmer click when it locks in.
    // Uses the system's own haptic feedback, so it needs no permission and follows the phone's settings.
    private class Haptics {
        @JavascriptInterface public void tick() { buzz(HapticFeedbackConstants.CLOCK_TICK); }
        @JavascriptInterface public void select() {
            buzz(Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.VIRTUAL_KEY);
        }
        private void buzz(final int kind) { web.post(() -> web.performHapticFeedback(kind)); }
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }

    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
