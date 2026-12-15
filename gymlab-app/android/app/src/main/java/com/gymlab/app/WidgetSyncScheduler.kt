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

    fun schedulePeriodic(context: Context) {
        if (shouldSkipPeriodicSync(LiveStepsService.isRunning())) return
        val request = PeriodicWorkRequestBuilder<WidgetSyncWorker>(PERIOD_MINUTES, TimeUnit.MINUTES).build()
        WorkManager.getInstance(context)
            .enqueueUniquePeriodicWork(PERIODIC_WORK, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    // F135.8 (S9): pausa el refresco de 15 min mientras el servicio en vivo escribe el
    // widget; se re-agenda con schedulePeriodic (KEEP) al detenerlo o desactivarlo.
    fun pausePeriodic(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_WORK)
    }

    // Refresco puntual: al colocar el widget y en cada tick del sistema.
    fun enqueueImmediate(context: Context) {
        val request = OneTimeWorkRequestBuilder<WidgetSyncWorker>().build()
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
