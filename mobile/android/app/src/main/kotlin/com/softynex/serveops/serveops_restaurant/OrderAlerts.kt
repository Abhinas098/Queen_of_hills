package com.softynex.serveops.serveops_restaurant

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/**
 * Notifications and vibration for waiting orders (Dart side: lib/core/alerts).
 *
 * The app's own alerts vibrate through the Vibrator, so their strength can follow the setting; their
 * channels therefore have no vibration of their own. The `orders_*` channels are for pushes that
 * arrive while the app is closed, where only the channel decides how the phone rings.
 */
object OrderAlerts {
    const val EXTRA_ROUTE = "serveops.alertRoute"
    private const val CHANNEL_SOUND = "waiter_alerts"
    private const val CHANNEL_SILENT = "waiter_alerts_silent"
    const val CHANNEL_WATCHING = "watching_orders"

    // On / off milliseconds, starting with a pause.
    private val STRONG = longArrayOf(0, 900, 150, 900, 150, 900, 150, 1200)
    private val STRONG_SHORT = longArrayOf(0, 600, 120, 600)
    private val NORMAL = longArrayOf(0, 350, 200, 350)

    fun createChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val ringtone = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
        val ringAttributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        fun channel(id: String, name: String, importance: Int, setUp: NotificationChannel.() -> Unit) =
            manager.createNotificationChannel(NotificationChannel(id, name, importance).apply(setUp))

        channel(CHANNEL_SOUND, "Order alerts while you are working", NotificationManager.IMPORTANCE_HIGH) {
            enableVibration(false)
        }
        channel(CHANNEL_SILENT, "Order alerts without sound", NotificationManager.IMPORTANCE_HIGH) {
            enableVibration(false)
            setSound(null, null)
        }
        channel(CHANNEL_WATCHING, "Watching for orders", NotificationManager.IMPORTANCE_LOW) {
            description = "Shown while ServeOps watches for new orders in the background."
            setShowBadge(false)
        }
        channel("orders_urgent", "New orders - strong vibration", NotificationManager.IMPORTANCE_HIGH) {
            description = "Rings and vibrates hard for a new order or a table call when the app is closed."
            enableVibration(true)
            vibrationPattern = STRONG
            setSound(ringtone, ringAttributes)
        }
        channel("orders_no_vibrate", "New orders - sound only", NotificationManager.IMPORTANCE_HIGH) {
            enableVibration(false)
            setSound(ringtone, ringAttributes)
        }
    }

    private fun vibrator(context: Context): Vibrator? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            context.getSystemService(VibratorManager::class.java)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }

    fun vibrate(context: Context, strong: Boolean, short: Boolean) {
        val vibrator = vibrator(context) ?: return
        if (!vibrator.hasVibrator()) return
        val pattern = if (!strong) NORMAL else if (short) STRONG_SHORT else STRONG
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            @Suppress("DEPRECATION")
            vibrator.vibrate(pattern, -1)
            return
        }
        // Full power for "strong"; the pauses (even positions) are zero.
        val power = if (strong) 255 else 140
        val amplitudes = IntArray(pattern.size) { if (it % 2 == 1) power else 0 }
        val effect = VibrationEffect.createWaveform(pattern, amplitudes, -1)
        // "Alarm" use: Android drops other vibrations from an app that is not on screen.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        } else {
            @Suppress("DEPRECATION")
            vibrator.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
        }
    }

    fun stopVibrating(context: Context) {
        vibrator(context)?.cancel()
    }

    fun openApp(context: Context, route: String, requestCode: Int): PendingIntent {
        val intent = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra(EXTRA_ROUTE, route)
        return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    @Suppress("DEPRECATION")
    fun builder(context: Context, channel: String): Notification.Builder =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, channel) else Notification.Builder(context)

    // Tag + id 0 is how Firebase posts a tagged push, so a push and this replace each other.
    fun show(context: Context, tag: String, title: String, body: String, route: String, sound: Boolean) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val notification = builder(context, if (sound) CHANNEL_SOUND else CHANNEL_SILENT)
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setColor(context.getColor(R.color.notification_accent))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(Notification.BigTextStyle().bigText(body))
            .setContentIntent(openApp(context, route, tag.hashCode()))
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_CALL)
            .apply {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                    @Suppress("DEPRECATION")
                    setPriority(Notification.PRIORITY_HIGH)
                    @Suppress("DEPRECATION")
                    if (sound) setDefaults(Notification.DEFAULT_SOUND)
                }
            }
            .build()
        manager.notify(tag, 0, notification)
    }

    fun cancel(context: Context, tag: String) {
        context.getSystemService(NotificationManager::class.java)?.cancel(tag, 0)
    }

    /** Only this app's order alerts; the "watching" notice belongs to the service. */
    fun cancelAll(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        manager.activeNotifications.filter { it.tag != null }.forEach { manager.cancel(it.tag, it.id) }
    }
}
