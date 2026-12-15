package com.gymlab.app

// F135.4 (S3, S5, S6, S8): decisiones puras del render en vivo del widget y de la
// notificación. Sin imports de Android, testeadas en JVM (LiveStepsRenderTest).
object LiveStepsRender {
    // S8: con la pantalla encendida se redibuja cada 1–2 s (1500 ms); apagada, nada.
    const val RENDER_INTERVAL_MS = 1500L
    // Pantalla apagada: lote de hardware de ~10 s para no despertar al teléfono.
    const val SCREEN_OFF_BATCH_LATENCY_US = 10_000_000L
    // Las muestras (hora, contador) se vuelcan a disco como mucho cada 30 s.
    const val SAMPLE_PERSIST_INTERVAL_MS = 30_000L
    // La base de Health Connect se relee cada 5 min con la pantalla apagada; con la
    // pantalla encendida, cada 60 s (Health Connect suma pasos de otros orígenes y
    // escribe como mucho una vez por minuto).
    const val BASE_REFRESH_INTERVAL_MS = 5 * 60 * 1000L
    const val BASE_REFRESH_SCREEN_ON_INTERVAL_MS = 60 * 1000L

    data class RenderTotal(val total: Long, val provisional: Boolean)

    // S3: valor que se escribe (con el piso del snapshot de hoy) y si toca renderizar.
    data class RenderWrite(val written: Long, val render: Boolean)

    fun renderIntervalMs(screenOn: Boolean): Long =
        if (screenOn) RENDER_INTERVAL_MS else 0L

    fun sensorBatchLatencyUs(screenOn: Boolean): Long =
        if (screenOn) 0L else SCREEN_OFF_BATCH_LATENCY_US

    fun shouldPersistSamples(lastPersistMs: Long?, nowMs: Long): Boolean =
        lastPersistMs == null || nowMs - lastPersistMs >= SAMPLE_PERSIST_INTERVAL_MS

    fun baseRefreshIntervalMs(screenOn: Boolean): Long =
        if (screenOn) BASE_REFRESH_SCREEN_ON_INTERVAL_MS else BASE_REFRESH_INTERVAL_MS

    fun shouldRefreshBase(lastRefreshMs: Long?, nowMs: Long): Boolean =
        shouldRefreshBase(lastRefreshMs, nowMs, screenOn = false)

    fun shouldRefreshBase(lastRefreshMs: Long?, nowMs: Long, screenOn: Boolean): Boolean =
        lastRefreshMs == null || nowMs - lastRefreshMs >= baseRefreshIntervalMs(screenOn)

    // S3: una lectura de base iniciada antes de medianoche no se aplica al día nuevo;
    // el servicio la descarta y relanza la lectura.
    fun shouldApplyBase(requestedDay: String, currentDay: String): Boolean =
        requestedDay == currentDay

    // S3: el total escrito nunca baja los pasos manuales del snapshot de hoy; sin
    // snapshot de hoy (o de otro día) se escribe el total en vivo.
    fun stepsToWrite(liveTotal: Long, snapshotSteps: Int?, snapshotIsToday: Boolean): Long {
        val live = liveTotal.coerceAtLeast(0L)
        val snapshot = if (snapshotIsToday && snapshotSteps != null) {
            snapshotSteps.coerceAtLeast(0).toLong()
        } else {
            0L
        }
        return maxOf(live, snapshot)
    }

    // S5: el idioma de la notificación es el elegido en la app; cualquier otro valor
    // (incluido null) queda en español.
    fun normalizeLanguage(raw: String?): String = if (raw == "en") "en" else "es"

    // S8: un tick solo escribe con pantalla encendida, total no provisional, distinto
    // de 0 y distinto del último valor renderizado (un solo refresh por tick).
    fun shouldRender(
        screenOn: Boolean,
        total: Long,
        provisional: Boolean,
        lastWritten: Long?,
    ): Boolean = screenOn && !provisional && total > 0 && total != lastWritten

    // S3: la decisión se toma sobre el valor que se escribe: si el total crudo no
    // cambia pero el snapshot de hoy sube (push de la app), se redibuja con el
    // snapshot y luego no se repite hasta que el valor escrito cambie otra vez.
    fun decideWrite(
        screenOn: Boolean,
        liveTotal: Long,
        provisional: Boolean,
        snapshotSteps: Int?,
        snapshotIsToday: Boolean,
        lastRendered: Long?,
    ): RenderWrite {
        val written = stepsToWrite(liveTotal, snapshotSteps, snapshotIsToday)
        return RenderWrite(written, shouldRender(screenOn, written, provisional, lastRendered))
    }

    // S3: base de Health Connect o, si no hay lectura en segundo plano, el snapshot de
    // hoy como total y su updatedAt como referencia; sin snapshot de hoy => null
    // (provisional, no se escribe).
    fun resolveBase(
        healthBase: LiveBase?,
        snapshotSteps: Int?,
        snapshotUpdatedAtMs: Long?,
    ): LiveBase? {
        if (healthBase != null) return healthBase
        if (snapshotSteps == null || snapshotUpdatedAtMs == null) return null
        return LiveBase(snapshotSteps.toLong(), snapshotUpdatedAtMs)
    }

    // S3: delega en LiveStepsTotal.dayTotal con las muestras en memoria/persistidas y
    // la base efectiva; mantiene el resultado tal cual para que shouldRender decida.
    fun computeTotal(
        base: LiveBase?,
        samples: List<LiveStepsSample>,
        liveCounter: Long?,
        previousShown: Long?,
    ): RenderTotal {
        val result = LiveStepsTotal.dayTotal(
            hcTotal = base?.hcTotal,
            referenceMs = base?.referenceMs ?: 0L,
            samples = samples.map { it.timeMs to it.counter },
            liveCounter = liveCounter,
            previousShown = previousShown,
        )
        return RenderTotal(result.total, result.provisional)
    }
}
