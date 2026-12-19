package com.backroom.game;

import android.app.Activity;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.HapticFeedbackConstants;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    // The game is served from GitHub Pages. Pushing to GitHub updates the app; the
    // service worker caches it, so it also works offline after the first launch.
    private static final String URL = "https://wh173-0u7.github.io/Drug/";
    private static final String NOTIFY_PERMISSION = "android.permission.POST_NOTIFICATIONS";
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
        web.addJavascriptInterface(new Notify(), "BurnerNotify");   // game notifications
        if (b == null) web.loadUrl(URL); else web.restoreState(b);
    }

    // Phone haptics for the menu dial: a light tick per notch, a firmer click when it locks in.
    // Uses the vibration motor's built-in click effects where the phone has them (Android 10+),
    // otherwise the system's haptic feedback.
    private class Haptics {
        @JavascriptInterface public void tick() { buzz(true); }
        @JavascriptInterface public void select() { buzz(false); }
        private void buzz(final boolean light) {
            web.post(() -> {
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (Build.VERSION.SDK_INT >= 29 && v != null && v.hasVibrator()) {
                    v.vibrate(VibrationEffect.createPredefined(light ? VibrationEffect.EFFECT_TICK : VibrationEffect.EFFECT_CLICK));
                } else {
                    web.performHapticFeedback(light ? HapticFeedbackConstants.CLOCK_TICK : HapticFeedbackConstants.VIRTUAL_KEY);
                }
            });
        }
    }

    // Notifications: permission, a one-off now, and ones scheduled for while the app is closed (see Alarms).
    private class Notify {
        @JavascriptInterface public int version() { return 2; } // 2 = can schedule
        @JavascriptInterface public boolean allowed() { return Alarms.allowed(MainActivity.this); }
        @JavascriptInterface public void ask() {
            if (Build.VERSION.SDK_INT >= 33 && !allowed()) runOnUiThread(() -> requestPermissions(new String[] { NOTIFY_PERMISSION }, 1));
        }
        @JavascriptInterface public void show(int id, String title, String text) { Alarms.show(MainActivity.this, id, title, text); }
        @JavascriptInterface public void schedule(int id, double delayMs, String title, String text) { Alarms.schedule(MainActivity.this, id, (long) delayMs, title, text); }
        @JavascriptInterface public void clear() { Alarms.clear(MainActivity.this); }
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }

    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
