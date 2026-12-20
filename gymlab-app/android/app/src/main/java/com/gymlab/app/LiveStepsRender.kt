package com.gymlab.app

import java.time.Instant
import java.time.ZoneId

// F135.4/135.8 (S3, S5, S6, S8, S9): decisiones puras del render en vivo del widget y
// de la notificación. Sin imports de Android, testeadas en JVM (LiveStepsRenderTest,
// LiveStepsRenderCadenceTest).
object LiveStepsRender {
    // F135.8 (S8): render por eventos con throttle de 1500 ms; la cadencia visible
    // sigue siendo de 1–2 s mientras se camina (sin polling cuando no llegan pasos).
    const val RENDER_INTERVAL_MS = 1500L
    // Las muestras (hora, contador) se vuelcan a disco como mucho cada 30 s.
    const val SAMPLE_PERSIST_INTERVAL_MS = 30_000L
    // F135 (S4 siempre encendido) + F135.8: la base de Health Connect se relee al
    // encender la pantalla y luego solo con pasos nuevos y >= 60 s; apagada o en
    // reposo no hay timer.
    const val BASE_REFRESH_SCREEN_ON_INTERVAL_MS = 60 * 1000L
    // T8 (S8): la alarma de medianoche cae 1 s después del cambio de día local.
    const val MIDNIGHT_MARGIN_MS = 1000L

    // T8 (S8): con la pantalla encendida y sin pasos, el cambio de día se aplica igual:
    // ms hasta la próxima medianoche local (respeta el cambio de hora) + margen.
    fun msUntilNextLocalMidnight(nowMs: Long, zone: ZoneId): Long {
        val today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        val next = today.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
        return (next - nowMs).coerceAtLeast(0L) + MIDNIGHT_MARGIN_MS
    }

    data class RenderTotal(val total: Long, val provisional: Boolean)

    // S3: valor que se escribe (con el piso del snapshot de hoy) y si toca renderizar.
    data class RenderWrite(val written: Long, val render: Boolean)

    // F135.8 (S9): con la pantalla apagada no se registra ningún sensor (ni lote);
    // Health Connect sigue contando y al encender se relee la base.
    fun shouldRegisterSensors(screenOn: Boolean): Boolean = screenOn

    // F135.8 (S9): demora hasta el próximo render por evento: -1 = no agendar (pantalla
    // apagada), 0 = ya toca, >0 = ms restantes para respetar el throttle de 1500 ms.
    fun sensorRenderDelayMs(screenOn: Boolean, lastRenderAtMs: Long?, nowMs: Long): Long {
        if (!screenOn) return -1L
        if (lastRenderAtMs == null) return 0L
        val elapsed = (nowMs - lastRenderAtMs).coerceAtLeast(0L)
        return if (elapsed >= RENDER_INTERVAL_MS) 0L else RENDER_INTERVAL_MS - elapsed
    }

    fun shouldPersistSamples(lastPersistMs: Long?, nowMs: Long): Boolean =
        lastPersistMs == null || nowMs - lastPersistMs >= SAMPLE_PERSIST_INTERVAL_MS

    // F135.8 (S9): sin timer de base; al encender (lastRefreshMs = null) se lee al
    // instante y después solo si llegaron pasos nuevos desde la última lectura y
    // pasaron >= 60 s. En reposo no se despierta el teléfono.
    fun shouldRefreshBase(
        screenOn: Boolean,
        lastRefreshMs: Long?,
        newStepsSinceRefresh: Boolean,
        nowMs: Long,
    ): Boolean {
        if (!screenOn) return false
        if (lastRefreshMs == null) return true
        if (!newStepsSinceRefresh) return false
        return nowMs - lastRefreshMs >= BASE_REFRESH_SCREEN_ON_INTERVAL_MS
    }

    // F135.8 (S9): una relectura de base solo pide redibujar si la base cambió; el
    // gate final de escritura sigue en decideWrite.
    fun shouldRenderOnBaseChange(previous: LiveBase?, current: LiveBase?): Boolean =
        previous != current

    // F135.8 (S9): el canal se crea una vez por arranque del servicio y solo se
    // actualiza si cambió el idioma.
    fun channelNeedsUpdate(createdForLang: String?, lang: String): Boolean =
        createdForLang != lang

    // F135.8 (S9): el builder cacheado de la notificación solo se rearma si cambió el
    // idioma; el texto (pasos/meta) se actualiza en cada render.
    fun notificationNeedsRebuild(cachedLang: String?, lang: String): Boolean =
        cachedLang != lang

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

    // Fase 160 T3 (S3): sin idioma guardado rige el default del producto (inglés),
    // igual que la app; con un valor guardado se conserva la normalización histórica.
    const val DEFAULT_LANGUAGE = "en"

    fun resolveLanguage(stored: String?): String =
        normalizeLanguage(stored ?: DEFAULT_LANGUAGE)

    // S8: un render solo escribe con pantalla encendida, total no provisional, distinto
    // de 0 y distinto del último valor renderizado (un solo refresh por render).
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

    // S12 (auditoría pre-push): en un cambio de día el render reinicia el estado del día
    // y, aunque no haya nada que escribir (0 pasos, base provisional), refresca una vez
    // el widget y la notificación para no dejar los pasos de ayer a la vista. El widget
    // muestra 0 con el snapshot de ayer (resolveValues con fresh=false) sin escribirlo.
    enum class DayChangeAction { REFRESH_WIDGETS, UPDATE_NOTIFICATION }

    fun dayChangeActions(lastDate: String?, today: String): List<DayChangeAction> =
        if (lastDate == today) {
            emptyList()
        } else {
            listOf(DayChangeAction.REFRESH_WIDGETS, DayChangeAction.UPDATE_NOTIFICATION)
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
    // la base efectiva; mantiene el resultado tal cual para que decideWrite decida.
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
            phoneSensorCounts = base?.watchActive != true,
        )
        return RenderTotal(result.total, result.provisional)
    }
}
