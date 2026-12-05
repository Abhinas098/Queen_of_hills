package com.softynex.serveops.serveops_restaurant

import android.app.NotificationChannel
import android.app.NotificationManager
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createNotificationChannels()
    }

    // Android 8+ plays a notification's sound and vibration from its channel, and a channel's sound cannot be
    // changed after it is first created, so these are created here with the final settings.
    //  online_orders - a new Zomato / Swiggy order: ringtone sound and a long vibration, so it is noticed.
    //  alerts        - kitchen, stock and reservation alerts: the normal notification sound.
    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return

        val orders = NotificationChannel("online_orders", "New online orders", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Rings when a new Zomato or Swiggy order arrives."
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 800, 400, 800, 400, 800)
            setSound(
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
        }
        val alerts = NotificationChannel("alerts", "Alerts", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Kitchen tickets, low stock and table reservations."
        }
        manager.createNotificationChannel(orders)
        manager.createNotificationChannel(alerts)
    }
}
