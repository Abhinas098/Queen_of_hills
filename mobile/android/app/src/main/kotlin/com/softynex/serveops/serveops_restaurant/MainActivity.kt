package com.softynex.serveops.serveops_restaurant

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var alerts: MethodChannel? = null
    private var tappedRoute: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createNotificationChannels()
        OrderAlerts.createChannels(this)
        tappedRoute = intent?.getStringExtra(OrderAlerts.EXTRA_ROUTE)
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        alerts = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "serveops/order_alerts").apply {
            setMethodCallHandler { call, result ->
                val context = applicationContext
                when (call.method) {
                    "startWatching" -> OrderWatchService.start(context)
                    "stopWatching" -> OrderWatchService.stop(context)
                    "vibrate" -> OrderAlerts.vibrate(context, call.argument<String>("strength") == "strong", call.argument<Boolean>("short") == true)
                    "stopVibrating" -> OrderAlerts.stopVibrating(context)
                    "show" -> OrderAlerts.show(
                        context,
                        call.argument<String>("tag") ?: "serveops",
                        call.argument<String>("title") ?: "",
                        call.argument<String>("body") ?: "",
                        call.argument<String>("route") ?: "",
                        call.argument<Boolean>("sound") != false
                    )
                    "cancel" -> OrderAlerts.cancel(context, call.argument<String>("tag") ?: "")
                    "cancelAll" -> OrderAlerts.cancelAll(context)
                    "notificationsAllowed" -> {
                        result.success(getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() != false)
                        return@setMethodCallHandler
                    }
                    "requestNotifications" -> requestNotifications()
                    "openNotificationSettings" -> openNotificationSettings()
                    "takeTappedRoute" -> {
                        result.success(tappedRoute)
                        tappedRoute = null
                        return@setMethodCallHandler
                    }
                    else -> {
                        result.notImplemented()
                        return@setMethodCallHandler
                    }
                }
                result.success(null)
            }
        }
    }

    private fun requestNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 7302)
        }
    }

    private fun openNotificationSettings() {
        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
        } else {
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
        }
        startActivity(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.getStringExtra(OrderAlerts.EXTRA_ROUTE)?.takeIf { it.isNotEmpty() }?.let { alerts?.invokeMethod("tapped", it) }
    }

    // Back from the first screen would close the app and end the watching with it: put it aside instead.
    override fun popSystemNavigator(): Boolean {
        if (!OrderWatchService.wanted) return false
        moveTaskToBack(true)
        return true
    }

    override fun onDestroy() {
        // The Dart code goes with this screen, so nothing would be watching any more.
        if (isFinishing) OrderWatchService.stop(applicationContext)
        super.onDestroy()
    }

    // Android 8+ plays a notification's sound and vibration from its channel, and a channel's sound cannot be
    // changed after it is first created, so these are created here with the final settings.
    //  online_orders - a new Zomato / Swiggy order: ringtone sound and a long vibration, so it is noticed.
    //  alerts        - kitchen, stock and reservation alerts: the normal notification sound.
    //  handled       - "someone else took it": silently replaces the notification that rang.
    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return

        val orders = NotificationChannel("online_orders", "New orders and table calls", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Rings for a new Zomato, Swiggy or table QR order, and when a table calls."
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
        val handled = NotificationChannel("handled", "Taken by someone else", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Quietly replaces an order alert once a colleague has taken it."
        }
        manager.createNotificationChannel(handled)
        manager.createNotificationChannel(orders)
        manager.createNotificationChannel(alerts)
    }
}
