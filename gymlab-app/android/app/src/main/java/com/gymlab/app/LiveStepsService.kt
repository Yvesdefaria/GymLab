package com.gymlab.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.util.Date
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

// F135.1 (S4 actualizada 2026-12-15): servicio en primer plano de tipo health. Corre
// siempre mientras el widget en vivo está activado (como el podómetro del usuario);
// su notificación es la de S5.
// F135.2: registra el contador y el detector de pasos (S3/S8), guarda las lecturas
// (hora, contador) para 135.3 y expone el valor en vivo.
// F135.4 (S3, S5, S6, S8): render del widget y de la notificación solo con la pantalla
// encendida (instantáneo al encenderla y cada 1500 ms), base de Health Connect con
// respaldo en el snapshot de hoy, y muestras volcadas cada 30 s / al destruir.
class LiveStepsService : Service(), SensorEventListener {
    private var sensorManager: SensorManager? = null
    private var counterRegistered = false
    private var detectorRegistered = false

    private val mainHandler = Handler(Looper.getMainLooper())
    private val baseScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val sampleExecutor = Executors.newSingleThreadExecutor()

    private var screenOn = true
    private var screenReceiverRegistered = false
    // F135.4 (S3): base efectiva (Health Connect o snapshot de hoy), muestras
    // persistidas cargadas fuera del hilo principal y estado de render por día local.
    private var base: LiveBase? = null
    private var persistedSamples: List<LiveStepsSample> = emptyList()
    private var previousShown: Long? = null
    private var lastRendered: Long? = null
    private var lastDate: String? = null
    private var lastSamplePersistMs: Long? = null
    private var lastBaseRefreshAtMs: Long? = null
    private var baseRefreshing = false

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_ON -> onScreenChanged(true)
                Intent.ACTION_SCREEN_OFF -> onScreenChanged(false)
            }
        }
    }

    private val renderRunnable = object : Runnable {
        override fun run() {
            if (!running || !screenOn) return
            renderTick()
            if (running && screenOn) {
                mainHandler.postDelayed(this, LiveStepsRender.renderIntervalMs(true))
            }
        }
    }

    private val baseRefreshRunnable = object : Runnable {
        override fun run() {
            if (!running) return
            val now = System.currentTimeMillis()
            if (LiveStepsRender.shouldRefreshBase(lastBaseRefreshAtMs, now, screenOn)) {
                refreshBase()
            }
            scheduleNextBaseRefresh()
        }
    }

    override fun onCreate() {
        super.onCreate()
        sensorState = LiveStepsSensorState()
        screenOn = isInteractive()
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_SCREEN_OFF)
        }
        ContextCompat.registerReceiver(this, screenReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
        screenReceiverRegistered = true
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // F135.7 (S4): startForeground() va primero, siempre: Android 12+ mata el
        // proceso con ForegroundServiceDidNotStartInTimeException si un servicio
        // arrancado con startForegroundService() no llama a startForeground() a
        // tiempo (por ejemplo si llega stopService() antes de este callback).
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
        // Un reinicio del sistema (intent null), un arranque tardío o un permiso
        // revocado no deben dejar el servicio corriendo una vez que ya está en
        // primer plano.
        if (!LiveSteps.isEnabled(this) || !LiveSteps.hasPermission(this)) {
            stopForegroundAndSelf()
            return START_NOT_STICKY
        }
        val wasRunning = running
        val wasScreenOn = screenOn
        running = true
        screenOn = isInteractive()
        if (!startSensors()) {
            // Sin TYPE_STEP_COUNTER no hay podómetro (el plugin ya impide activarlo
            // sin sensor): el servicio se apaga y queda el refresco best-effort.
            stopForegroundAndSelf()
            return START_NOT_STICKY
        }
        if (wasRunning) {
            if (wasScreenOn != screenOn) reregisterSensors()
        } else {
            lastDate = WidgetRender.todayLocalDate()
            previousShown = WidgetRender.liveStepsToday(this)?.toLong()
            lastRendered = null
            base = null
            lastSamplePersistMs = null
            // F135 (S4): la base de Health Connect solo se refresca con pantalla
            // encendida; apagada no hay timer ni lectura.
            if (screenOn) {
                refreshBase()
                scheduleNextBaseRefresh()
                startRenderLoop()
            }
        }
        return START_STICKY
    }

    private fun stopForegroundAndSelf() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    // F135.2: contador y detector con SENSOR_DELAY_NORMAL; el detector es opcional
    // (sin él se sigue solo con el contador). F135.4 (S8): con pantalla apagada se
    // re-registra con lote de hardware (~10 s) y con 0 cuando está encendida.
    private fun startSensors(): Boolean {
        if (counterRegistered) return true
        return registerSensors()
    }

    private fun registerSensors(latencyUsOverride: Int? = null): Boolean {
        val manager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return false
        val counter = manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) ?: return false
        stopSensors()
        val latencyUs = latencyUsOverride ?: LiveStepsRender.sensorBatchLatencyUs(screenOn).toInt()
        if (!manager.registerListener(this, counter, SensorManager.SENSOR_DELAY_NORMAL, latencyUs)) return false
        sensorManager = manager
        counterRegistered = true
        val detector = manager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR)
        if (detector != null) {
            detectorRegistered = manager.registerListener(this, detector, SensorManager.SENSOR_DELAY_NORMAL, latencyUs)
        }
        return true
    }

    // F135.4 (S8): si el re-registro por cambio de pantalla falla, se reintenta una vez
    // sin lote; si tampoco se puede, el servicio se apaga (queda el best-effort).
    private fun reregisterSensors() {
        if (!counterRegistered && !detectorRegistered) return
        if (registerSensors()) return
        Log.w(TAG, "No se pudieron re-registrar los sensores; reintento sin lote")
        if (registerSensors(latencyUsOverride = 0)) return
        Log.w(TAG, "No se pudieron re-registrar los sensores; se detiene el servicio")
        stopForegroundAndSelf()
    }

    private fun isInteractive(): Boolean {
        val power = getSystemService(Context.POWER_SERVICE) as? PowerManager
        return power?.isInteractive ?: true
    }

    // F135.4 (S8): la pantalla manda sobre el render, el lote del sensor y la base
    // de Health Connect (solo se refresca encendida).
    private fun onScreenChanged(on: Boolean) {
        screenOn = on
        if (!running) return
        if (on) {
            reregisterSensors()
            refreshBase()
            scheduleNextBaseRefresh()
            startRenderLoop()
        } else {
            stopRenderLoop()
            scheduleNextBaseRefresh()
            reregisterSensors()
        }
    }

    private fun startRenderLoop() {
        mainHandler.removeCallbacks(renderRunnable)
        if (!running || !screenOn) return
        mainHandler.post(renderRunnable)
    }

    private fun stopRenderLoop() {
        mainHandler.removeCallbacks(renderRunnable)
    }

    // F135 (S4): sin pantalla encendida no se agenda ningún timer de base; al
    // encenderla se refresca al instante y luego cada 60 s.
    private fun scheduleNextBaseRefresh() {
        mainHandler.removeCallbacks(baseRefreshRunnable)
        val interval = LiveStepsRender.baseRefreshIntervalMs(screenOn)
        if (interval <= 0L) return
        val now = System.currentTimeMillis()
        val last = lastBaseRefreshAtMs
        val delay = if (last == null) {
            0L
        } else {
            (last + interval - now).coerceAtLeast(0L)
        }
        mainHandler.postDelayed(baseRefreshRunnable, delay)
    }

    // F135.4 (S3): la base se lee siempre en IO (nunca en el hilo principal); si
    // Health Connect no responde, se usa el snapshot de hoy y su updatedAt.
    private fun refreshBase() {
        val now = System.currentTimeMillis()
        lastBaseRefreshAtMs = now
        if (baseRefreshing) return
        baseRefreshing = true
        val requestedDay = WidgetRender.localDateOf(Date(now))
        baseScope.launch {
            val app = applicationContext
            val persisted: List<LiveStepsSample> = try {
                LiveStepsSamples.load(app)
            } catch (error: Exception) {
                Log.w(TAG, "No se pudieron leer las muestras", error)
                emptyList()
            }
            val healthBase = try {
                HealthStepsReader.readTodayLiveBase(app, now)
            } catch (error: Exception) {
                Log.w(TAG, "No se pudo leer Health Connect", error)
                null
            }
            val snapshot = try {
                WidgetRender.snapshotForToday(app)
            } catch (error: Exception) {
                null
            }
            val resolved = LiveStepsRender.resolveBase(healthBase, snapshot?.steps, snapshot?.updatedAt)
            mainHandler.post {
                if (!running) {
                    baseRefreshing = false
                    return@post
                }
                if (!LiveStepsRender.shouldApplyBase(requestedDay, WidgetRender.todayLocalDate())) {
                    // La lectura arrancó antes de medianoche: se descarta y se relanza
                    // para el día nuevo en vez de instalar la base de ayer.
                    baseRefreshing = false
                    refreshBase()
                    return@post
                }
                persistedSamples = persisted
                base = resolved
                baseRefreshing = false
            }
        }
    }

    // F135.4 (S3, S8): un tick como máximo escribe el widget y actualiza la
    // notificación; nada con pantalla apagada, nada provisional ni en 0.
    private fun renderTick() {
        if (!running) return
        if (!isInteractive()) {
            if (screenOn) onScreenChanged(false)
            return
        }
        val today = WidgetRender.todayLocalDate()
        if (lastDate != today) {
            // Cruce de medianoche local: previousShown y base se reinician; el total de
            // ayer no se arrastra al día nuevo.
            lastDate = today
            previousShown = null
            lastRendered = null
            base = null
            refreshBase()
            scheduleNextBaseRefresh()
        }
        val state = sensorState ?: return
        val samples = persistedSamples + state.samples
        val result = LiveStepsRender.computeTotal(base, samples, state.liveCounter(), previousShown)
        val snapshot = WidgetRender.snapshotForToday(this)
        val decision = LiveStepsRender.decideWrite(
            screenOn,
            result.total,
            result.provisional,
            snapshot?.steps,
            snapshot != null,
            lastRendered,
        )
        if (!decision.render) return
        val writtenSteps = decision.written.coerceIn(0L, Int.MAX_VALUE.toLong()).toInt()
        WidgetRender.recordLiveTotal(this, writtenSteps, today)
        WidgetRender.saveSteps(this, writtenSteps, today)
        WidgetRender.refreshAll(this)
        val written = writtenSteps.toLong()
        previousShown = written
        lastRendered = written
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        manager?.notify(NOTIFICATION_ID, buildNotification(this))
    }

    // F135.2: el detector adelanta un paso (S8) y el contador lo confirma; las
    // muestras viven en memoria y se vuelcan a disco como mucho cada 30 s (F135.4).
    override fun onSensorChanged(event: SensorEvent?) {
        val sensor = event?.sensor ?: return
        val now = System.currentTimeMillis()
        when (sensor.type) {
            Sensor.TYPE_STEP_COUNTER -> {
                val value = event.values[0].toLong()
                val state = sensorState ?: return
                if (state.onCounter(now, value)) {
                    maybePersistSamples(now)
                }
            }
            Sensor.TYPE_STEP_DETECTOR -> {
                sensorState?.onDetector(now)
            }
        }
    }

    private fun maybePersistSamples(nowMs: Long) {
        if (!LiveStepsRender.shouldPersistSamples(lastSamplePersistMs, nowMs)) return
        lastSamplePersistMs = nowMs
        persistSamplesAsync()
    }

    // F135.4 (S3): parsear y guardar SharedPreferences fuera del hilo principal.
    private fun persistSamplesAsync() {
        val samples = sensorState?.samples.orEmpty()
        if (samples.isEmpty()) return
        val app = applicationContext
        val now = System.currentTimeMillis()
        try {
            sampleExecutor.execute {
                try {
                    LiveStepsSamples.record(app, samples, now)
                } catch (error: Exception) {
                    Log.w(TAG, "No se pudieron guardar las muestras", error)
                }
            }
        } catch (error: Exception) {
            Log.w(TAG, "No se pudo encolar el guardado de muestras", error)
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
        mainHandler.removeCallbacks(renderRunnable)
        mainHandler.removeCallbacks(baseRefreshRunnable)
        baseScope.cancel()
        if (screenReceiverRegistered) {
            try {
                unregisterReceiver(screenReceiver)
            } catch (error: Exception) {
                Log.w(TAG, "No se pudo quitar el receptor de pantalla", error)
            }
            screenReceiverRegistered = false
        }
        stopSensors()
        val discardSamples = discardSamplesOnDestroy
        discardSamplesOnDestroy = false
        val samples = sensorState?.samples.orEmpty()
        sensorState = null
        if (discardSamples) {
            try {
                sampleExecutor.shutdownNow()
                sampleExecutor.awaitTermination(1, TimeUnit.SECONDS)
            } catch (error: InterruptedException) {
                Thread.currentThread().interrupt()
                Log.w(TAG, "Limpieza de muestras interrumpida", error)
            }
            try {
                LiveStepsSamples.clear(applicationContext)
            } catch (error: Exception) {
                Log.w(TAG, "No se pudieron limpiar las muestras", error)
            }
        } else {
            if (samples.isNotEmpty()) {
                try {
                    val app = applicationContext
                    val future = sampleExecutor.submit {
                        try {
                            LiveStepsSamples.record(app, samples, System.currentTimeMillis())
                        } catch (error: Exception) {
                            Log.w(TAG, "No se pudieron volcar las muestras", error)
                        }
                    }
                    future.get(1, TimeUnit.SECONDS)
                } catch (error: InterruptedException) {
                    Thread.currentThread().interrupt()
                    Log.w(TAG, "Volcado de muestras interrumpido", error)
                } catch (error: Exception) {
                    Log.w(TAG, "No se pudo esperar el volcado de muestras", error)
                }
            }
            sampleExecutor.shutdown()
        }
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

        @Volatile
        private var discardSamplesOnDestroy = false

        // F135.4 (S3): el plugin/web consulta si el servicio sigue corriendo para la
        // convivencia con el push del snapshot.
        @JvmStatic
        fun isRunning(): Boolean = running

        // F135.2 (para 135.4): último contador confirmado más los pasos detectados aún
        // no confirmados; null si el servicio todavía no recibió el contador.
        fun currentLiveCounter(): Long? = sensorState?.liveCounter()

        // F135.2 (para 135.4): lecturas (hora, contador) de esta sesión del servicio.
        fun currentSamples(): List<LiveStepsSample> = sensorState?.samples ?: emptyList()

        fun start(context: Context) {
            // F135.7 (S4): no se arranca si el usuario lo apagó, no hay permiso o el
            // teléfono no tiene sensor de pasos; así nunca queda un
            // startForegroundService() sin su startForeground().
            if (!LiveSteps.isEnabled(context) ||
                !LiveSteps.hasPermission(context) ||
                !LiveSteps.hasStepSensor(context)
            ) {
                Log.i(TAG, "Arranque omitido: apagado, sin permiso o sin sensor de pasos")
                return
            }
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

        // F135.5 (S7): el reset de fábrica detiene el servicio y descarta las muestras
        // que onDestroy volcaría después de limpiar las preferencias.
        fun stopForClear(context: Context) {
            discardSamplesOnDestroy = running
            running = false
            stop(context)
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

        // F135.4 (S5): el idioma cambió en la app; se actualiza el canal y, si el
        // servicio está corriendo, su notificación (mismo id/canal, onlyAlertOnce).
        fun refreshLanguage(context: Context) {
            val app = context.applicationContext
            val lang = LiveSteps.language(app)
            ensureChannel(app, lang)
            if (!running) return
            val manager = app.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            manager.notify(NOTIFICATION_ID, buildNotification(app))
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
