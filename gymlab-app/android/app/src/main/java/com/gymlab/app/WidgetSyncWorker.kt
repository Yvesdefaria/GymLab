package com.gymlab.app

import android.content.Context
import android.os.PowerManager
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters

// Refresco del widget con la app cerrada (F84d-followup): lee los pasos de Health
// Connect en nativo y actualiza el snapshot + ambos widgets. Sin WebView de por medio.
class WidgetSyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val context = applicationContext
        // F135.8 (S9): con el servicio en vivo corriendo el widget ya se actualiza al
        // instante; el worker periódico/inmediato no hace trabajo (cinturón y tiradores
        // además de la cancelación del planificador). Al detenerlo, vuelve a ejecutar.
        val immediate = tags.contains(WidgetSyncScheduler.IMMEDIATE_TAG)
        val liveRunning = LiveStepsService.isRunning()
        val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val ignoringBatteryOptimizations =
            power?.isIgnoringBatteryOptimizations(context.packageName) == true
        // Cierre pre-push T12 (S12, S15): el plan puro se ejecuta tal cual; si el
        // refresco relanza el servicio en vivo, se lo trata como corriendo para
        // syncAction y no se hace la lectura completa que competiría con el servicio.
        val plan = WidgetSyncScheduler.workerPlan(
            immediate = immediate,
            liveRunning = liveRunning,
            startPending = LiveStepsService.isStartPending(),
            enabled = LiveSteps.isEnabled(context),
            hasPermission = LiveSteps.hasPermission(context),
            hasSensor = LiveSteps.hasStepSensor(context),
            ignoringBatteryOptimizations = ignoringBatteryOptimizations,
        )
        if (plan.relaunch) {
            Log.i(TAG, "Relanzando el servicio en vivo desde el refresco de 15 min")
            LiveStepsService.start(context)
        }
        when (plan.syncAction) {
            WidgetSyncScheduler.SyncAction.SKIP -> return Result.success()
            WidgetSyncScheduler.SyncAction.RENDER_ONLY -> {
                // Review review-f3f15c351f386061 (R3-002/R4-002): mismo manejo de errores
                // que la sincronización completa (reintento con tope).
                return try {
                    WidgetRender.refreshAll(context)
                    Result.success()
                } catch (error: Exception) {
                    if (runAttemptCount < MAX_RETRIES) Result.retry() else Result.success()
                }
            }
            WidgetSyncScheduler.SyncAction.FULL -> Unit
        }
        return try {
            // Override de E2E (solo debug): el emulador no tiene fuente de pasos.
            val steps = WidgetRender.debugStepsOverride(context)
                ?: HealthStepsReader.readTodaySteps(context)

            // Sin datos o 0: no se toca el snapshot (un 0 no pisa un registro manual).
            if (steps == null || !WidgetRender.shouldPersistNativeSteps(steps)) {
                return Result.success()
            }

            WidgetRender.saveSteps(context, steps, WidgetRender.todayLocalDate())
            WidgetRender.refreshAll(context)
            Result.success()
        } catch (error: Exception) {
            // Fallo transitorio de Health Connect/WorkManager: reintentar con backoff,
            // con tope para no quedar en un loop de batería.
            if (runAttemptCount < MAX_RETRIES) Result.retry() else Result.success()
        }
    }

    private companion object {
        const val MAX_RETRIES = 3
        const val TAG = "WidgetSyncWorker"
    }
}
