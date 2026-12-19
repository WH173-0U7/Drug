package com.backroom.game;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.util.HashSet;
import java.util.Set;

// Game notifications that fire while the app is closed: the game hands over what's coming up
// (harvests, deliveries, the end of a shift) when you leave, and clears them when you come back.
public class Alarms extends BroadcastReceiver {
    static final String CHANNEL = "burner";
    private static final String PREFS = "alarms";

    @Override public void onReceive(Context c, Intent i) {
        show(c, i.getIntExtra("id", 0), i.getStringExtra("title"), i.getStringExtra("text"));
    }

    static boolean allowed(Context c) {
        return Build.VERSION.SDK_INT < 33 || c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == android.content.pm.PackageManager.PERMISSION_GRANTED;
    }

    static void show(Context c, int id, String title, String text) {
        if (!allowed(c)) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null)
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Burner", NotificationManager.IMPORTANCE_DEFAULT));
        Intent open = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder n = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        n.setSmallIcon(R.mipmap.ic_launcher).setContentTitle(title).setContentText(text).setContentIntent(tap).setAutoCancel(true);
        nm.notify(id, n.build());
    }

    private static PendingIntent pending(Context c, int id, String title, String text) {
        Intent i = new Intent(c, Alarms.class).putExtra("id", id).putExtra("title", title).putExtra("text", text);
        return PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static void schedule(Context c, int id, long delayMs, String title, String text) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        // Inexact on purpose: no special permission needed; the phone may hold it a few minutes to save battery.
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + Math.max(1000, delayMs), pending(c, id, title, text));
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Set<String> ids = new HashSet<>(p.getStringSet("ids", new HashSet<>()));
        ids.add(String.valueOf(id));
        p.edit().putStringSet("ids", ids).apply();
    }

    static void clear(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        for (String s : p.getStringSet("ids", new HashSet<>())) am.cancel(pending(c, Integer.parseInt(s), null, null));
        p.edit().remove("ids").apply();
    }
}
