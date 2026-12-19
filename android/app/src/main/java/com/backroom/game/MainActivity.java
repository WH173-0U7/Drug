package com.backroom.game;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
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
    private static final String CHANNEL = "burner";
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
        web.addJavascriptInterface(new Notify(), "BurnerNotify");   // for game notifications (later)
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

    // Notifications, ready for the game to use: it asks for permission only when it first needs it.
    private class Notify {
        @JavascriptInterface public boolean allowed() {
            return Build.VERSION.SDK_INT < 33 || checkSelfPermission(NOTIFY_PERMISSION) == PackageManager.PERMISSION_GRANTED;
        }
        @JavascriptInterface public void ask() {
            if (Build.VERSION.SDK_INT >= 33 && !allowed()) runOnUiThread(() -> requestPermissions(new String[] { NOTIFY_PERMISSION }, 1));
        }
        @JavascriptInterface public void show(int id, String title, String text) {
            if (!allowed()) return;
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null)
                nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Burner", NotificationManager.IMPORTANCE_DEFAULT));
            Intent open = new Intent(MainActivity.this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent tap = PendingIntent.getActivity(MainActivity.this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification.Builder n = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(MainActivity.this, CHANNEL) : new Notification.Builder(MainActivity.this);
            n.setSmallIcon(R.mipmap.ic_launcher).setContentTitle(title).setContentText(text).setContentIntent(tap).setAutoCancel(true);
            nm.notify(id, n.build());
        }
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }

    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
