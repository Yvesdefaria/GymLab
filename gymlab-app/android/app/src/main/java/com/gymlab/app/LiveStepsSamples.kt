package com.gymlab.app

import android.content.Context
import java.time.Instant
import java.time.ZoneId

// F135.2 (S3): lecturas (hora, contador) del sensor persistidas en SharedPreferences
// (archivo propio `gymlab_live_steps_samples`). Se guardan solo las de hoy (fecha
// local) más la última de antes de medianoche, adelgazadas a una cada 30 s y con tope
// de ~3000 entradas. Los helpers puros (prune/thin/serialize/parse) se testean en
// JVM; datos corruptos devuelven lista vacía y nunca rompen.
object LiveStepsSamples {
    private const val PREFS = "gymlab_live_steps_samples"
    private const val KEY_SAMPLES = "samples"

    const val MIN_INTERVAL_MS = 30_000L
    const val MAX_ENTRIES = 3000

    fun load(context: Context): List<LiveStepsSample> =
        parse(
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getString(KEY_SAMPLES, null),
        )

    fun save(context: Context, samples: List<LiveStepsSample>) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SAMPLES, serialize(samples))
            .apply()
    }

    // F135.5 (S7): reset de fábrica; borra el contenido de las muestras persistidas.
    fun clear(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
    }

    // Agrega una lectura del contador y persiste lo que necesita la fórmula de 135.3.
    fun record(
        context: Context,
        sample: LiveStepsSample,
        nowMs: Long = sample.timeMs,
        zone: ZoneId = ZoneId.systemDefault(),
    ): List<LiveStepsSample> = record(context, listOf(sample), nowMs, zone)

    // F135.4 (S3): volcado en lote de las muestras que viven en memoria (cada 30 s y al
    // destruir el servicio); mantiene el mismo prune/thin que una lectura suelta.
    fun record(
        context: Context,
        samples: List<LiveStepsSample>,
        nowMs: Long,
        zone: ZoneId = ZoneId.systemDefault(),
    ): List<LiveStepsSample> {
        val prepared = prepare(load(context) + samples, nowMs, zone)
        save(context, prepared)
        return prepared
    }

    // F135.8 (S3, S9): las muestras viven en memoria en el servicio (se leen del disco
    // una sola vez al arrancar); cada volcado prepara y guarda sin volver a leer ni
    // parsear el archivo.
    fun savePrepared(
        context: Context,
        samples: List<LiveStepsSample>,
        nowMs: Long,
        zone: ZoneId = ZoneId.systemDefault(),
    ): List<LiveStepsSample> {
        val prepared = prepare(samples, nowMs, zone)
        save(context, prepared)
        return prepared
    }

    fun prepare(
        samples: List<LiveStepsSample>,
        nowMs: Long,
        zone: ZoneId = ZoneId.systemDefault(),
    ): List<LiveStepsSample> = thin(prune(samples, nowMs, zone))

    // Deja las muestras de hoy (fecha local) y, si existe, la última anterior a la
    // medianoche local como ancla para la fórmula del día.
    fun prune(
        samples: List<LiveStepsSample>,
        nowMs: Long,
        zone: ZoneId = ZoneId.systemDefault(),
    ): List<LiveStepsSample> {
        if (samples.isEmpty()) return emptyList()
        val startOfToday = Instant.ofEpochMilli(nowMs)
            .atZone(zone)
            .toLocalDate()
            .atStartOfDay(zone)
            .toInstant()
            .toEpochMilli()
        val sorted = samples.sortedBy { it.timeMs }
        val beforeMidnight = sorted.lastOrNull { it.timeMs < startOfToday }
        val today = sorted.filter { it.timeMs >= startOfToday }
        return if (beforeMidnight == null) today else listOf(beforeMidnight) + today
    }

    // Conserva como máximo una muestra cada 30 s (y la más reciente, para que la
    // lectura actual nunca se pierda) y limita el total a ~3000 entradas, quedándose
    // con las más recientes.
    fun thin(
        samples: List<LiveStepsSample>,
        minIntervalMs: Long = MIN_INTERVAL_MS,
        maxEntries: Int = MAX_ENTRIES,
    ): List<LiveStepsSample> {
        if (samples.isEmpty()) return emptyList()
        val sorted = samples.sortedBy { it.timeMs }
        val kept = mutableListOf<LiveStepsSample>()
        for (sample in sorted) {
            if (kept.isEmpty() || sample.timeMs - kept.last().timeMs >= minIntervalMs) {
                kept.add(sample)
            }
        }
        val last = sorted.last()
        if (kept.last() != last) kept.add(last)
        if (maxEntries <= 0) return emptyList()
        return if (kept.size <= maxEntries) kept else kept.takeLast(maxEntries)
    }

    // Formato compacto `hora:contador;hora:contador`.
    fun serialize(samples: List<LiveStepsSample>): String =
        samples.joinToString(";") { "${it.timeMs}:${it.counter}" }

    // Cualquier dato corrupto devuelve lista vacía (nunca lanza excepción).
    fun parse(raw: String?): List<LiveStepsSample> {
        if (raw.isNullOrBlank()) return emptyList()
        val result = mutableListOf<LiveStepsSample>()
        for (part in raw.split(';')) {
            val fields = part.split(':')
            if (fields.size != 2) return emptyList()
            val timeMs = fields[0].trim().toLongOrNull() ?: return emptyList()
            val counter = fields[1].trim().toLongOrNull() ?: return emptyList()
            if (timeMs < 0 || counter < 0) return emptyList()
            result.add(LiveStepsSample(timeMs, counter))
        }
        return result
    }
}
