package com.gymlab.app

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

// Agenda el refresco nativo del widget (F84d-followup). 15 min es el mínimo real de
// WorkManager para trabajo periódico sin foreground service; el SO puede atrasarlo
// en Doze/App Standby. KEEP evita resetear el período en cada arranque de la app.
// F135.8 (S9): mientras corre el servicio en vivo ese refresco no aporta y se pausa;
// al parar el servicio (o con el widget en vivo apagado) se vuelve a agendar igual
// que antes (KEEP).
internal object WidgetSyncScheduler {
    private const val PERIODIC_WORK = "gymlab-widget-steps-periodic"
    private const val IMMEDIATE_WORK = "gymlab-widget-steps-immediate"
    private const val PERIOD_MINUTES = 15L

    // F135.8 (S9): decisión pura compartida por el planificador y el worker (pausa y
    // early-return con el servicio en vivo corriendo; sin servicio, todo igual que F84d).
    fun shouldSkipPeriodicSync(liveServiceRunning: Boolean): Boolean = liveServiceRunning

    // Cierre pre-push T9 (S9): el refresco de 15 min relanza el servicio en vivo solo si
    // la app está exenta de la optimización de batería, el widget está activado y el
    // servicio no corre ni tiene un arranque pendiente.
    fun shouldRelaunchLiveService(
        immediate: Boolean,
        running: Boolean,
        startPending: Boolean,
        enabled: Boolean,
        hasPermission: Boolean,
        hasSensor: Boolean,
        ignoringBatteryOptimizations: Boolean,
    ): Boolean =
        !immediate &&
            !running &&
            !startPending &&
            enabled &&
            hasPermission &&
            hasSensor &&
            ignoringBatteryOptimizations

    const val IMMEDIATE_TAG = "gymlab-widget-steps-immediate-tag"

    enum class SyncAction { FULL, RENDER_ONLY, SKIP }

    // Con el servicio en vivo solo se pausa el periódico; el inmediato (widget recién
    // colocado o tick del sistema) pinta el snapshot que el servicio mantiene al día.
    fun syncAction(liveServiceRunning: Boolean, immediate: Boolean): SyncAction = when {
        !liveServiceRunning -> SyncAction.FULL
        immediate -> SyncAction.RENDER_ONLY
        else -> SyncAction.SKIP
    }

    data class WorkerPlan(val relaunch: Boolean, val syncAction: SyncAction)

    // S12 (auditoría pre-push): plan único del worker, ejecutado tal cual. Si el
    // refresco relanza el servicio en vivo, se lo trata como corriendo para syncAction
    // (periódico → SKIP) y no se hace la lectura completa que competiría con el
    // servicio recién arrancado. Puro y testeado en JVM (LiveStepsAuditFixesTest).
    fun workerPlan(
        immediate: Boolean,
        liveRunning: Boolean,
        startPending: Boolean,
        enabled: Boolean,
        hasPermission: Boolean,
        hasSensor: Boolean,
        ignoringBatteryOptimizations: Boolean,
    ): WorkerPlan {
        val relaunch = shouldRelaunchLiveService(
            immediate = immediate,
            running = liveRunning,
            startPending = startPending,
            enabled = enabled,
            hasPermission = hasPermission,
            hasSensor = hasSensor,
            ignoringBatteryOptimizations = ignoringBatteryOptimizations,
        )
        return WorkerPlan(relaunch, syncAction(liveRunning || relaunch, immediate))
    }

    fun schedulePeriodic(context: Context) {
        val request = PeriodicWorkRequestBuilder<WidgetSyncWorker>(PERIOD_MINUTES, TimeUnit.MINUTES).build()
        WorkManager.getInstance(context)
            .enqueueUniquePeriodicWork(PERIODIC_WORK, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    // Refresco puntual: al colocar el widget y en cada tick del sistema.
    fun enqueueImmediate(context: Context) {
        val request = OneTimeWorkRequestBuilder<WidgetSyncWorker>().addTag(IMMEDIATE_TAG).build()
        WorkManager.getInstance(context)
            .enqueueUniqueWork(IMMEDIATE_WORK, ExistingWorkPolicy.KEEP, request)
    }

    // Sin widgets colocados no hay nada que refrescar.
    fun cancelIfNoWidgets(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        val hasBig = manager.getAppWidgetIds(ComponentName(context, StepsWidgetProvider::class.java)).isNotEmpty()
        val hasMini = manager.getAppWidgetIds(ComponentName(context, StepsMiniWidgetProvider::class.java)).isNotEmpty()
        if (hasBig || hasMini) return
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_WORK)
        WorkManager.getInstance(context).cancelUniqueWork(IMMEDIATE_WORK)
    }
}
