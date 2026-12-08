package com.softynex.serveops.serveops_restaurant

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * Keeps the app running while it is not on screen, so it can go on watching for orders. It does no
 * work of its own: the app's Dart code does the watching. It therefore ends when the app is swiped
 * away from recents; after that only a push can reach the phone.
 */
class OrderWatchService : Service() {
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        OrderAlerts.createChannels(this)
        val notification = OrderAlerts.builder(this, OrderAlerts.CHANNEL_WATCHING)
            .setSmallIcon(R.drawable.ic_stat_notify)
            .setContentTitle("Watching for new orders")
            .setContentText("Settings > Order alerts to turn this off.")
            .setContentIntent(OrderAlerts.openApp(this, "", 0))
            .setOngoing(true)
            .build()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(ID, notification)
            }
        } catch (e: Exception) {
            stopSelf() // Android refused (started from the background): the next opening starts it
            return START_NOT_STICKY
        }
        // Without it the processor sleeps with the screen off and the checks stop. The limit is a
        // safety net for a forgotten phone; opening the app renews it.
        if (wakeLock == null) {
            wakeLock = (getSystemService(Context.POWER_SERVICE) as PowerManager)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "serveops:orders")
                .apply { setReferenceCounted(false) }
        }
        wakeLock?.acquire(14 * 60 * 60 * 1000L)
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null
        super.onDestroy()
    }

    companion object {
        private const val ID = 7301

        /** True from a successful request to start until a request to stop. */
        @Volatile
        var wanted = false
            private set

        fun start(context: Context) {
            val intent = Intent(context, OrderWatchService::class.java)
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
                else context.startService(intent)
                wanted = true
            } catch (e: Exception) {
                wanted = false
            }
        }

        fun stop(context: Context) {
            wanted = false
            context.stopService(Intent(context, OrderWatchService::class.java))
        }
    }
}
