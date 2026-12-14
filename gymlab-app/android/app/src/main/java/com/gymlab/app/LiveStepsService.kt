package com.gymlab.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

// F135.1: servicio en primer plano de tipo health. Corre solo mientras el usuario
// camina (S4); su notificación es la de S5.
// F135.2: registra el contador y el detector de pasos (S3/S8), guarda las lecturas
// (hora, contador) para 135.3 y expone el valor en vivo para 135.4; el render en vivo
// se suma en 135.4.
class LiveStepsService : Service(), SensorEventListener {
    private var sensorManager: SensorManager? = null
    private var counterRegistered = false
    private var detectorRegistered = false

    override fun onCreate() {
        super.onCreate()
        sensorState = LiveStepsSensorState()
    }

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
        if (!startSensors()) {
            // Sin TYPE_STEP_COUNTER no hay podómetro (el plugin ya impide activarlo
            // sin sensor): el servicio se apaga y queda el refresco best-effort.
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    // F135.2: contador y detector con SENSOR_DELAY_NORMAL; el detector es opcional
    // (sin él se sigue solo con el contador). No se registra dos veces si el servicio
    // recibe otro onStartCommand.
    private fun startSensors(): Boolean {
        if (counterRegistered) return true
        val manager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return false
        val counter = manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) ?: return false
        if (!manager.registerListener(this, counter, SensorManager.SENSOR_DELAY_NORMAL)) return false
        sensorManager = manager
        counterRegistered = true
        val detector = manager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR)
        if (detector != null) {
            detectorRegistered = manager.registerListener(this, detector, SensorManager.SENSOR_DELAY_NORMAL)
        }
        return true
    }

    // F135.2: el detector adelanta un paso (S8) y el contador lo confirma; cada
    // lectura aceptada del contador se persiste para la fórmula de 135.3.
    override fun onSensorChanged(event: SensorEvent?) {
        val sensor = event?.sensor ?: return
        val now = System.currentTimeMillis()
        when (sensor.type) {
            Sensor.TYPE_STEP_COUNTER -> {
                val value = event.values[0].toLong()
                val state = sensorState ?: return
                if (state.onCounter(now, value)) {
                    LiveStepsSamples.record(this, LiveStepsSample(now, value))
                }
            }
            Sensor.TYPE_STEP_DETECTOR -> {
                sensorState?.onDetector(now)
            }
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

    private fun stopSensors() {
        val manager = sensorManager
        if (manager != null && (counterRegistered || detectorRegistered)) {
            manager.unregisterListener(this)
        }
        sensorManager = null
        counterRegistered = false
        detectorRegistered = false
    }

    override fun onDestroy() {
        running = false
        stopSensors()
        sensorState = null
        super.onDestroy()
    }

    companion object {
        private const val TAG = "LiveSteps"
        const val CHANNEL_ID = "gymlab_live_steps"
        const val NOTIFICATION_ID = 1350

        @Volatile
        var running = false
            private set

        @Volatile
        private var sensorState: LiveStepsSensorState? = null

        // F135.2 (para 135.4): último contador confirmado más los pasos detectados aún
        // no confirmados; null si el servicio todavía no recibió el contador.
        fun currentLiveCounter(): Long? = sensorState?.liveCounter()

        // F135.2 (para 135.4): lecturas (hora, contador) de esta sesión del servicio.
        fun currentSamples(): List<LiveStepsSample> = sensorState?.samples ?: emptyList()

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
