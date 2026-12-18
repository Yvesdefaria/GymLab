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
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

// F135.1 (S4 actualizada 2026-12-15): servicio en primer plano de tipo health. Corre
// siempre mientras el widget en vivo está activado (como el podómetro del usuario);
// su notificación es la de S5.
// F135.2: registra el contador y el detector de pasos (S3/S8), guarda las lecturas
// (hora, contador) para 135.3 y expone el valor en vivo.
// F135.4/135.8 (S3, S5, S6, S8, S9): render por eventos con throttle de 1–2 s solo con
// la pantalla encendida; sensores solo encendidos (latencia 0); base de Health Connect
// sin timer (al encender y con pasos nuevos cada >= 60 s); una escritura por render;
// canal y builder de notificación cacheados; muestras en memoria (lectura única del
// disco, volcado cada 30 s y al apagar/destruir); refresco de 15 min pausado mientras
// corre el servicio.
class LiveStepsService : Service(), SensorEventListener {
    private var sensorManager: SensorManager? = null
    private var counterRegistered = false
    private var detectorRegistered = false

    private val mainHandler = Handler(Looper.getMainLooper())
    private val baseScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val sampleExecutor = Executors.newSingleThreadExecutor()

    private var screenOn = true
    private var screenReceiverRegistered = false
    private var destroyed = false
    // F135.4 (S3): base efectiva (Health Connect o snapshot de hoy), muestras
    // persistidas cargadas una sola vez fuera del hilo principal y estado de render.
    private var base: LiveBase? = null
    private var persistedSamples: List<LiveStepsSample> = emptyList()
    private var samplesLoad: Deferred<List<LiveStepsSample>>? = null
    private var samplesLoaded = false
    private var previousShown: Long? = null
    private var lastRendered: Long? = null
    private var lastDate: String? = null
    private var lastSamplePersistMs: Long? = null
    private var lastBaseRefreshAtMs: Long? = null
    private var newSensorStepsSinceBaseRefresh = false
    private var baseRefreshing = false
    private var baseRefreshPending = false
    // F135.8 (S9): render por eventos (sin loop de polling) y builder de notificación
    // cacheado; el canal se crea una vez por arranque y solo se actualiza por idioma.
    private var lastRenderAtMs: Long? = null
    private var renderScheduled = false
    private var channelLang: String? = null
    private var notificationBuilder: NotificationCompat.Builder? = null
    private var notificationLang: String? = null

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
            renderScheduled = false
            if (!running || !screenOn) return
            renderTick()
        }
    }

    // T8 (S8): con la pantalla encendida y sin pasos, el cambio de día se aplica a
    // medianoche: el render inmediato pasa por el control de lastDate de renderTick.
    private val midnightRunnable = Runnable {
        if (!running || !screenOn) return@Runnable
        requestRender(immediate = true)
        armMidnight()
    }

    private fun armMidnight() {
        mainHandler.removeCallbacks(midnightRunnable)
        val delay = LiveStepsRender.msUntilNextLocalMidnight(System.currentTimeMillis(), java.time.ZoneId.systemDefault())
        mainHandler.postDelayed(midnightRunnable, delay)
    }

    private fun cancelMidnight() {
        mainHandler.removeCallbacks(midnightRunnable)
    }

    override fun onCreate() {
        super.onCreate()
        instance = this
        sensorState = LiveStepsSensorState()
        screenOn = isInteractive()
        ensureChannelOnce(LiveSteps.language(this))
        // F135.8 (S9): las muestras se leen del disco una única vez al arrancar el
        // servicio, siempre en IO (nunca en el hilo principal).
        val load = baseScope.async {
            try {
                LiveStepsSamples.load(applicationContext)
            } catch (error: Exception) {
                Log.w(TAG, "No se pudieron leer las muestras", error)
                emptyList()
            }
        }
        samplesLoad = load
        baseScope.launch {
            val loaded = load.await()
            mainHandler.post {
                if (!destroyed && !samplesLoaded) {
                    persistedSamples = loaded
                    samplesLoaded = true
                }
            }
        }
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
            val notification = currentNotification()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (error: Exception) {
            Log.w(TAG, "No se pudo pasar a primer plano", error)
            lifecycle.onServiceDestroyed()
            stopSelf()
            return START_NOT_STICKY
        }
        // F135.9 (S10): startForeground() ya se llamó; si había una parada pendiente
        // de un arranque anterior, se detiene ahora (nunca stopService antes de esto).
        val command = lifecycle.onForegrounded()
        val stopRequested = command == LiveStepsLifecycle.StartCommandAction.FOREGROUND_STOP
        // Un reinicio del sistema (intent null), un arranque tardío, una parada
        // pendiente o un permiso revocado no deben dejar el servicio corriendo una vez
        // que ya está en primer plano.
        if (stopRequested || !LiveSteps.isEnabled(this) || !LiveSteps.hasPermission(this)) {
            stopForegroundAndSelf()
            return START_NOT_STICKY
        }
        val wasRunning = running
        val wasScreenOn = screenOn
        running = true
        screenOn = isInteractive()
        if (!LiveSteps.hasStepSensor(this)) {
            // Sin TYPE_STEP_COUNTER no hay podómetro (el plugin ya impide activarlo
            // sin sensor): el servicio se apaga y queda el refresco best-effort.
            stopForegroundAndSelf()
            return START_NOT_STICKY
        }
        if (wasRunning) {
            // Arranque repetido con el servicio ya corriendo: solo ajusta si la
            // pantalla cambió y el receptor no lo vio (el resto sigue igual).
            if (LiveStepsScreenCycle.repeatedStartChangesScreen(wasScreenOn, screenOn)) onScreenChanged(screenOn)
            return START_STICKY
        }
        lastDate = WidgetRender.todayLocalDate()
        previousShown = WidgetRender.liveStepsToday(this)?.toLong()
        lastRendered = null
        base = null
        lastSamplePersistMs = null
        lastRenderAtMs = null
        lastBaseRefreshAtMs = null
        newSensorStepsSinceBaseRefresh = false
        baseRefreshPending = false
        // F135.8 (S9): mientras corre el servicio en vivo no hace falta el refresco
        // periódico de 15 min; se re-agenda (KEEP) al destruir el servicio.
        // Review review-14b37e68d1c0b9f9 (R4-001): el refresco de 15 min queda siempre
        // agendado (el worker no hace nada mientras el servicio vive); si Android mata el
        // proceso sin onDestroy, el widget sigue teniendo su respaldo.
        resumePeriodicSync()
        if (LiveStepsRender.shouldRegisterSensors(screenOn)) {
            if (!registerSensorsWithRetryOrStop()) return START_NOT_STICKY
            // F135.4/135.8 (S8): render inmediato al arrancar/encender y lectura de la
            // base de Health Connect al instante, sin timer.
            requestRender(immediate = true)
            refreshBase()
            armMidnight()
        }
        return START_STICKY
    }

    private fun stopForegroundAndSelf() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    // F135.2: contador y detector con SENSOR_DELAY_NORMAL; el detector es opcional
    // (sin él se sigue solo con el contador). F135.8 (S9): solo con la pantalla
    // encendida se registran los sensores, sin lote (latencyUs = 0).
    private fun registerSensors(): Boolean {
        val manager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return false
        val counter = manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) ?: return false
        stopSensors()
        if (!manager.registerListener(this, counter, SensorManager.SENSOR_DELAY_NORMAL, 0)) return false
        sensorManager = manager
        counterRegistered = true
        val detector = manager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR)
        if (detector != null) {
            detectorRegistered = manager.registerListener(this, detector, SensorManager.SENSOR_DELAY_NORMAL, 0)
        }
        return true
    }

    // F135.4 (S8): si el registro por cambio de pantalla falla, se reintenta una vez;
    // si tampoco se puede, el servicio se apaga (queda el best-effort).
    private fun registerSensorsWithRetryOrStop(): Boolean {
        if (registerSensors()) return true
        Log.w(TAG, "No se pudieron registrar los sensores; reintento")
        if (registerSensors()) return true
        Log.w(TAG, "No se pudieron registrar los sensores; se detiene el servicio")
        stopForegroundAndSelf()
        return false
    }

    private fun isInteractive(): Boolean {
        val power = getSystemService(Context.POWER_SERVICE) as? PowerManager
        return power?.isInteractive ?: true
    }

    // F135.4/135.8 (S8, S9): la pantalla manda sobre los sensores, el render y la base
    // de Health Connect. Apagada se desregistran ambos sensores y se vuelcan las
    // muestras una vez, sin timers ni lecturas; encendida se registran con latencia 0,
    // se refresca la base al instante y se redibuja al instante.
    // Cierre pre-push T1 (S1): la decisión vive en LiveStepsScreenCycle (testeada en
    // JVM); acá solo se ejecutan los efectos de Android en el orden devuelto.
    private fun onScreenChanged(on: Boolean) {
        screenOn = on
        for (action in LiveStepsScreenCycle.onScreenChanged(running, on)) {
            when (action) {
                LiveStepsScreenCycle.Action.CLEAR_NEW_STEPS -> newSensorStepsSinceBaseRefresh = false
                // Si el registro falla, el servicio ya se detuvo: no sigue el ciclo.
                LiveStepsScreenCycle.Action.REGISTER_SENSORS -> if (!registerSensorsWithRetryOrStop()) return
                LiveStepsScreenCycle.Action.RENDER_NOW -> requestRender(immediate = true)
                LiveStepsScreenCycle.Action.REFRESH_BASE -> refreshBase()
                LiveStepsScreenCycle.Action.STOP_RENDER -> stopRenderLoop()
                LiveStepsScreenCycle.Action.STOP_SENSORS -> stopSensors()
                LiveStepsScreenCycle.Action.RESET_BASE_TIMERS -> {
                    lastBaseRefreshAtMs = null
                    newSensorStepsSinceBaseRefresh = false
                    baseRefreshPending = false
                }
                // F135.8 (S9): un único volcado al apagar la pantalla; después no corre
                // ningún timer ni sensor hasta encenderla.
                LiveStepsScreenCycle.Action.PERSIST_SAMPLES -> persistSamplesNow()
                LiveStepsScreenCycle.Action.ARM_MIDNIGHT -> armMidnight()
                LiveStepsScreenCycle.Action.CANCEL_MIDNIGHT -> cancelMidnight()
            }
        }
    }

    // F135.8 (S9): un evento de sensor agenda como mucho un render cada 1500 ms; el
    // encendido de pantalla y una base nueva piden render inmediato (una sola vez).
    private fun requestRender(immediate: Boolean) {
        if (!running || !screenOn) return
        if (immediate) {
            mainHandler.removeCallbacks(renderRunnable)
            renderScheduled = false
        } else if (renderScheduled) {
            return
        }
        val delay = if (immediate) {
            0L
        } else {
            val computed = LiveStepsRender.sensorRenderDelayMs(screenOn, lastRenderAtMs, System.currentTimeMillis())
            if (computed < 0L) return
            computed
        }
        renderScheduled = true
        mainHandler.postDelayed(renderRunnable, delay)
    }

    private fun stopRenderLoop() {
        mainHandler.removeCallbacks(renderRunnable)
        renderScheduled = false
    }

    // F135.4 (S3): la base se lee siempre en IO (nunca en el hilo principal); si
    // Health Connect no responde, se usa el snapshot de hoy y su updatedAt.
    // F135.8 (S9): sin timer; si llega un pedido mientras hay una lectura en curso,
    // se relanza una nueva al terminar (por ejemplo al encender la pantalla).
    private fun refreshBase() {
        if (!running) return
        if (baseRefreshing) {
            baseRefreshPending = true
            return
        }
        baseRefreshing = true
        baseRefreshPending = false
        val now = System.currentTimeMillis()
        lastBaseRefreshAtMs = now
        newSensorStepsSinceBaseRefresh = false
        val requestedDay = WidgetRender.localDateOf(Date(now))
        baseScope.launch {
            val app = applicationContext
            // La lectura única del disco ya está lanzada al arrancar: se espera acá
            // para aplicar muestras y base juntas cuando el servicio recién arranca.
            val loadedFromDisk = samplesLoad?.await()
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
                if (!samplesLoaded && loadedFromDisk != null) {
                    persistedSamples = loadedFromDisk
                    samplesLoaded = true
                }
                val previousBase = base
                base = resolved
                baseRefreshing = false
                // F135.8 (S9): solo se redibuja si la base nueva cambió el valor; el
                // gate de decideWrite evita escrituras repetidas.
                if (LiveStepsRender.shouldRenderOnBaseChange(previousBase, resolved)) {
                    requestRender(immediate = true)
                }
                if (baseRefreshPending && screenOn) {
                    baseRefreshPending = false
                    refreshBase()
                } else {
                    baseRefreshPending = false
                }
            }
        }
    }

    // F135.4/135.7 (S3, S8): un render como máximo escribe el widget y actualiza la
    // notificación; nada con pantalla apagada, nada provisional ni en 0.
    private fun renderTick() {
        if (!running) return
        val interactive = isInteractive()
        if (!interactive) {
            if (LiveStepsScreenCycle.missedScreenOff(screenOn, interactive)) onScreenChanged(false)
            return
        }
        val now = System.currentTimeMillis()
        lastRenderAtMs = now
        val today = WidgetRender.todayLocalDate()
        // Cierre pre-push T12 (S12): el cambio de día reinicia el estado del día y, aunque
        // no haya nada que escribir (0 pasos, base provisional), refresca una vez el
        // widget y la notificación para no dejar los pasos de ayer; las acciones puras se
        // ejecutan tal cual.
        val dayChangeActions = LiveStepsRender.dayChangeActions(lastDate, today)
        if (dayChangeActions.isNotEmpty()) {
            // Cruce de medianoche local: previousShown y base se reinician; el total de
            // ayer no se arrastra al día nuevo.
            lastDate = today
            previousShown = null
            lastRendered = null
            base = null
            newSensorStepsSinceBaseRefresh = false
            refreshBase()
            for (action in dayChangeActions) {
                when (action) {
                    LiveStepsRender.DayChangeAction.REFRESH_WIDGETS -> WidgetRender.refreshAll(this)
                    LiveStepsRender.DayChangeAction.UPDATE_NOTIFICATION -> notifyCurrentNotification()
                }
            }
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
        // F135.8 (S9): una sola edición/apply de SharedPreferences por render (total en
        // vivo + snapshot con guarda de día, meta y zancada intactas).
        WidgetRender.recordLiveRender(this, writtenSteps, today)
        WidgetRender.refreshAll(this)
        val written = writtenSteps.toLong()
        previousShown = written
        lastRendered = written
        notifyCurrentNotification()
    }

    // F135.2: el detector adelanta un paso (S8) y el contador lo confirma; las
    // muestras viven en memoria y se vuelcan a disco como mucho cada 30 s (F135.4).
    // F135.8 (S9): además de agendar el render por evento, cada paso nuevo puede
    // disparar la relectura de la base si pasaron >= 60 s (sin timer).
    override fun onSensorChanged(event: SensorEvent?) {
        val sensor = event?.sensor ?: return
        if (!running || !LiveStepsRender.shouldRegisterSensors(screenOn)) return
        val now = System.currentTimeMillis()
        var newStep = false
        when (sensor.type) {
            Sensor.TYPE_STEP_COUNTER -> {
                val value = event.values[0].toLong()
                val state = sensorState ?: return
                if (state.onCounter(now, value)) {
                    maybePersistSamples(now)
                    newStep = true
                }
            }
            Sensor.TYPE_STEP_DETECTOR -> {
                val state = sensorState ?: return
                state.onDetector(now)
                newStep = true
            }
        }
        if (!newStep) return
        newSensorStepsSinceBaseRefresh = true
        if (LiveStepsRender.shouldRefreshBase(screenOn, lastBaseRefreshAtMs, newSensorStepsSinceBaseRefresh, now)) {
            refreshBase()
        }
        requestRender(immediate = false)
    }

    private fun maybePersistSamples(nowMs: Long) {
        if (!LiveStepsRender.shouldPersistSamples(lastSamplePersistMs, nowMs)) return
        persistSamplesNow(nowMs)
    }

    // F135.8 (S3, S9): las muestras se guardan desde memoria (sin releer/parsear el
    // archivo en cada volcado) y siempre fuera del hilo principal.
    private fun persistSamplesNow(nowMs: Long = System.currentTimeMillis()) {
        val session = sensorState?.samples.orEmpty()
        if (session.isEmpty()) return
        val app = applicationContext
        val loaded = samplesLoaded
        val all = if (loaded) persistedSamples + session else session
        try {
            sampleExecutor.execute {
                try {
                    if (loaded) {
                        LiveStepsSamples.savePrepared(app, all, nowMs)
                    } else {
                        LiveStepsSamples.record(app, session, nowMs)
                    }
                } catch (error: Exception) {
                    Log.w(TAG, "No se pudieron guardar las muestras", error)
                }
            }
        } catch (error: Exception) {
            Log.w(TAG, "No se pudo encolar el guardado de muestras", error)
        }
        lastSamplePersistMs = nowMs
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

    // F135.8 (S9): canal creado una vez por arranque del servicio (y actualizado solo
    // cuando cambia el idioma, vía refreshLanguage/onLanguageChanged).
    private fun ensureChannelOnce(lang: String) {
        if (!LiveStepsRender.channelNeedsUpdate(channelLang, lang)) return
        ensureChannel(this, lang)
        channelLang = lang
    }

    // F135.8 (S9): builder cacheado; solo se rearma si cambió el idioma. El texto con
    // pasos/meta se actualiza en cada render sin recrear el builder ni el canal.
    private fun currentNotification(): Notification {
        val lang = LiveSteps.language(this)
        var builder = notificationBuilder
        if (builder == null || LiveStepsRender.notificationNeedsRebuild(notificationLang, lang)) {
            builder = NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_steps)
                .setContentTitle(LiveStepsText.title(lang))
                .setContentIntent(WidgetRender.openAppIntent(this))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setShowWhen(false)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            notificationBuilder = builder
            notificationLang = lang
        }
        val values = WidgetRender.currentValues(this)
        builder.setContentText(LiveStepsText.body(lang, values.steps, values.goal))
        return builder.build()
    }

    private fun notifyCurrentNotification() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        manager.notify(NOTIFICATION_ID, currentNotification())
    }

    private fun onLanguageChanged(lang: String) {
        ensureChannelOnce(lang)
        notificationBuilder = null
        notificationLang = null
        if (!running) return
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        manager.notify(NOTIFICATION_ID, currentNotification())
    }

    private fun resumePeriodicSync() {
        try {
            WidgetSyncScheduler.schedulePeriodic(applicationContext)
        } catch (error: Exception) {
            Log.w(TAG, "No se pudo re-agendar el refresco periódico", error)
        }
    }

    override fun onDestroy() {
        destroyed = true
        running = false
        lifecycle.onServiceDestroyed()
        // F135.8 (S9): al parar el servicio (o desactivar el widget en vivo) vuelve el
        // refresco de 15 min de F84d, con la misma política KEEP que antes.
        resumePeriodicSync()
        stopRenderLoop()
        baseScope.cancel()
        if (instance === this) instance = null
        if (screenReceiverRegistered) {
            try {
                unregisterReceiver(screenReceiver)
            } catch (error: Exception) {
                Log.w(TAG, "No se pudo quitar el receptor de pantalla", error)
            }
            screenReceiverRegistered = false
        }
        cancelMidnight()
        stopSensors()
        val discardSamples = discardSamplesOnDestroy
        discardSamplesOnDestroy = false
        val samples = sensorState?.samples.orEmpty()
        val loaded = samplesLoaded
        val all = if (loaded) persistedSamples + samples else null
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
                            if (all != null) {
                                LiveStepsSamples.savePrepared(app, all, System.currentTimeMillis())
                            } else {
                                LiveStepsSamples.record(app, samples, System.currentTimeMillis())
                            }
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
        private var instance: LiveStepsService? = null

        @Volatile
        private var sensorState: LiveStepsSensorState? = null

        @Volatile
        private var discardSamplesOnDestroy = false

        // F135.9 (S10): estado de arranque/parada compartido entre start(), stop() y
        // onStartCommand(); ver LiveStepsLifecycle.
        private val lifecycle = LiveStepsLifecycle()

        // F135.4 (S3): el plugin/web consulta si el servicio sigue corriendo para la
        // convivencia con el push del snapshot.
        @JvmStatic
        fun isRunning(): Boolean = running

        // Cierre pre-push T9 (S9): arranque pedido pero aún no corriendo; evita relanzar.
        fun isStartPending(): Boolean = lifecycle.isActive && !running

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
            lifecycle.onStartRequested()
            try {
                ContextCompat.startForegroundService(context, Intent(context, LiveStepsService::class.java))
            } catch (error: Exception) {
                // Android puede negar el arranque desde segundo plano: el widget sigue con
                // el refresco best-effort de siempre.
                lifecycle.onStartFailed()
                Log.w(TAG, "Arranque negado", error)
            }
        }

        // F135.9 (S10): con un startForegroundService() pendiente no se llama
        // stopService() (destruiría el servicio antes de startForeground() y Android
        // 12+ mataría el proceso); se marca la parada para que onStartCommand pase a
        // primer plano y se detenga enseguida.
        fun stop(context: Context) {
            when (lifecycle.onStopRequested()) {
                LiveStepsLifecycle.StopAction.NONE -> Unit
                LiveStepsLifecycle.StopAction.MARK_STOP -> Unit
                LiveStepsLifecycle.StopAction.STOP_SERVICE ->
                    context.stopService(Intent(context, LiveStepsService::class.java))
            }
        }

        // F135.5 (S7): el reset de fábrica detiene el servicio y descarta las muestras
        // que onDestroy volcaría después de limpiar las preferencias.
        fun stopForClear(context: Context) {
            discardSamplesOnDestroy = running || lifecycle.isActive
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

        // F135.4/135.8 (S5, S9): el idioma cambió en la app; se actualiza el canal una
        // vez y, si el servicio está corriendo, su notificación (mismo id/canal,
        // onlyAlertOnce). Sin servicio, el canal queda listo para el próximo arranque.
        fun refreshLanguage(context: Context) {
            val app = context.applicationContext
            val lang = LiveSteps.language(app)
            val service = instance
            if (service != null) {
                service.onLanguageChanged(lang)
                return
            }
            ensureChannel(app, lang)
        }
    }
}
