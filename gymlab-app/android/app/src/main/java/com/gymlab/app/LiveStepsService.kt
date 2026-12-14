package com.gymlab.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

// F135.1: servicio en primer plano de tipo health. Corre solo mientras el usuario
// camina (S4); su notificación es la de S5. Los sensores (135.2) y el render en vivo
// (135.4) se suman en las tareas siguientes.
class LiveStepsService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Un reinicio del sistema (intent null) o un arranque tardío no deben correr si
        // el usuario lo apagó o quitó el permiso.
        if (!LiveSteps.isEnabled(this) || !LiveSteps.hasPermission(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        try {
            val notification = buildNotification(this)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (error: Exception) {
            Log.w(TAG, "No se pudo pasar a primer plano", error)
            stopSelf()
            return START_NOT_STICKY
        }
        running = true
        return START_STICKY
    }

    override fun onDestroy() {
        running = false
        super.onDestroy()
    }

    companion object {
        private const val TAG = "LiveSteps"
        const val CHANNEL_ID = "gymlab_live_steps"
        const val NOTIFICATION_ID = 1350

        @Volatile
        var running = false
            private set

        fun start(context: Context) {
            try {
                ContextCompat.startForegroundService(context, Intent(context, LiveStepsService::class.java))
            } catch (error: Exception) {
                // Android puede negar el arranque desde segundo plano: el widget sigue con
                // el refresco best-effort de siempre.
                Log.w(TAG, "Arranque negado", error)
            }
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, LiveStepsService::class.java))
        }

        private fun ensureChannel(context: Context, lang: String) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val channel = NotificationChannel(
                CHANNEL_ID,
                LiveStepsText.channelName(lang),
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = LiveStepsText.channelDescription(lang)
                setShowBadge(false)
            }
            context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
        }

        fun buildNotification(context: Context): Notification {
            val lang = LiveSteps.language(context)
            ensureChannel(context, lang)
            val values = WidgetRender.currentValues(context)
            return NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_steps)
                .setContentTitle(LiveStepsText.title(lang))
                .setContentText(LiveStepsText.body(lang, values.steps, values.goal))
                .setContentIntent(WidgetRender.openAppIntent(context))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setShowWhen(false)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .build()
        }
    }
}
