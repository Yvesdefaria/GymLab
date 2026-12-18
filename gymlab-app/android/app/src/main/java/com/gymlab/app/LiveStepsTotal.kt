package com.gymlab.app

// F135.3 (S3): Health Connect es la fuente de verdad; el sensor solo adelanta los
// pasos que Health Connect todavía no anotó y el total converge a Health Connect.
// Puro: sin imports de Android, testeado en JVM.
// Cierre pre-push T8 (S8, L4): watchActive = hubo un registro del reloj reciente; con
// reloj, solo datos del reloj (el sensor del teléfono no se suma encima).
data class LiveBase(val hcTotal: Long, val referenceMs: Long, val watchActive: Boolean = false)

object LiveStepsTotal {
    private const val SDK_UPSIDE_DOWN_CAKE = 34
    private const val EXTENSION_ON_DEVICE_STEPS = 20
    private const val PHONE_PACKAGE_PREFIX = "com.android.healthconnect.phone"

    // T8 (S8): un registro del reloj que terminó hace como mucho 30 min marca el reloj
    // como activo (los relojes sincronizan con Health Connect por tandas).
    const val WATCH_ACTIVE_WINDOW_MS = 30 * 60 * 1000L

    // T8 (S8): lecturas de la base como máximo por refresco (la original + un reintento).
    const val MAX_BASE_READ_ATTEMPTS = 2

    enum class RaceDecision { ACCEPT, RETRY }

    data class Result(val total: Long, val provisional: Boolean)

    // Total del día = base de Health Connect + pasos del sensor posteriores a la
    // referencia, nunca por debajo de lo ya mostrado. La medianoche la maneja el
    // llamador: al cambiar de día reinicia previousShown a null y recalcula referenceMs.
    fun dayTotal(
        hcTotal: Long?,
        referenceMs: Long,
        samples: List<Pair<Long, Long>>,
        liveCounter: Long?,
        previousShown: Long?,
        phoneSensorCounts: Boolean = true,
    ): Result {
        val shown = previousShown ?: 0L
        if (hcTotal == null) {
            // Sin lectura de Health Connect todavía: conteo provisional, nunca se presenta
            // el delta del sensor como total diario.
            return Result(total = shown, provisional = true)
        }
        // T8 (S8, L4): con reloj activo no se suman los pasos del sensor del teléfono.
        val pending = if (phoneSensorCounts) pendingAfter(referenceMs, samples, liveCounter) else 0L
        // Monótono dentro del día: si Health Connect baja en una relectura o se descarta
        // un exceso del detector, lo mostrado no retrocede.
        return Result(total = maxOf(shown, hcTotal + pending), provisional = false)
    }

    // Pasos que el sensor contó después de referenceMs. samples son (hora, contador),
    // contador = pasos desde el reinicio (un valor menor que el anterior es un reinicio).
    private fun pendingAfter(referenceMs: Long, samples: List<Pair<Long, Long>>, liveCounter: Long?): Long {
        if (samples.isEmpty()) return 0L
        val ordered = samples.sortedBy { it.first }
        // Base: la primera muestra en o después de la referencia. Health Connect ya
        // incluye hasta referenceMs; usar una muestra anterior sumaría dos veces esos
        // pasos, así que ante la duda se subcuenta (Health Connect los completa después
        // y el guardián monótono evita cualquier bajada visible). Si no hay muestra en o
        // después de la referencia, se ancla en el contador vivo y no hay pendientes.
        val anchor = ordered.indexOfFirst { it.first >= referenceMs }
        if (anchor < 0) return 0L
        var last = ordered[anchor].second
        var pending = 0L
        for (i in anchor + 1 until ordered.size) {
            val counter = ordered[i].second
            pending += delta(last, counter)
            last = counter
        }
        if (liveCounter != null) {
            pending += delta(last, liveCounter)
        }
        return pending
    }

    private fun delta(from: Long, to: Long): Long = when {
        to > from -> to - from
        // Reinicio del teléfono: el contador vuelve a cero y suma los pasos desde el reinicio.
        to < from -> to
        else -> 0L
    }

    // En Android 14+ (SDK 34) con SDK Extension >= 20, Health Connect cuenta él mismo
    // los pasos del teléfono desde TYPE_STEP_COUNTER.
    fun countsOnDeviceSteps(sdkInt: Int, extensionVersion: Int): Boolean =
        sdkInt >= SDK_UPSIDE_DOWN_CAKE && extensionVersion >= EXTENSION_ON_DEVICE_STEPS

    // Paquete de los registros que Health Connect escribe con el contador del teléfono:
    // "android" (hasta junio 2026) o el paquete sintético por dispositivo.
    fun isStepCounterOrigin(packageName: String?): Boolean =
        packageName == "android" || packageName?.startsWith(PHONE_PACKAGE_PREFIX) == true

    // Referencia temporal para los pendientes del sensor. Con conteo propio de Health
    // Connect es el fin del último registro del teléfono de hoy (o el inicio del día si
    // todavía no hay ninguno); sin ese conteo, la hora de la lectura.
    fun watchActive(latestWatchEndMs: Long?, nowMs: Long): Boolean =
        latestWatchEndMs != null && nowMs - latestWatchEndMs <= WATCH_ACTIVE_WINDOW_MS

    // T8 (S8): aggregate y readRecords no son atómicos. Si el fin del último registro del
    // teléfono cambió entre la lectura previa y la posterior al aggregate, se reintenta;
    // en el último intento se acepta la lectura posterior (ante la duda se subcuenta).
    fun raceDecision(phoneEndBefore: Long?, phoneEndAfter: Long?, attempt: Int): RaceDecision = when {
        phoneEndBefore == phoneEndAfter -> RaceDecision.ACCEPT
        attempt >= MAX_BASE_READ_ATTEMPTS -> RaceDecision.ACCEPT
        else -> RaceDecision.RETRY
    }

    // S12 (auditoría pre-push): leer los registros es imprescindible solo cuando Health
    // Connect cuenta los pasos del teléfono (de ahí salen la referencia y la carrera).
    // Sin conteo propio, un fallo de readRecords degrada a «sin reloj» y conserva el
    // aggregate ya leído; con conteo propio el fallo propaga como antes.
    enum class RecordsFailure { PROPAGATE, DEGRADE_TO_NO_WATCH }

    fun recordsFailure(countsOnDevice: Boolean): RecordsFailure =
        if (countsOnDevice) RecordsFailure.PROPAGATE else RecordsFailure.DEGRADE_TO_NO_WATCH

    // S12: fines de los últimos registros del teléfono (hoy) y del reloj (ventana activa).
    data class RecordEnds(val latestPhoneEndMs: Long?, val latestWatchEndMs: Long?)

    // S12: reduce un registro de pasos al estado de fines. Los registros del teléfono
    // solo cuentan para la referencia si empezaron hoy (uno de ayer que cruza la
    // medianoche no es la referencia de hoy); los del reloj cuentan por su fin si caen
    // dentro de la ventana activa, así un reloj que escribió a las 23:55 sigue activo a
    // las 00:05. Puro y testeado en JVM (LiveStepsAuditFixesTest).
    fun foldRecordEnds(
        current: RecordEnds,
        originIsPhone: Boolean,
        isWatch: Boolean,
        startMs: Long,
        endMs: Long,
        count: Long,
        startOfDayMs: Long,
        nowMs: Long,
    ): RecordEnds {
        if (count <= 0) return current
        if (originIsPhone) {
            if (startMs < startOfDayMs) return current
            val latest = current.latestPhoneEndMs
            return if (latest == null || endMs > latest) current.copy(latestPhoneEndMs = endMs) else current
        }
        if (!isWatch || !watchActive(endMs, nowMs)) return current
        val latest = current.latestWatchEndMs
        return if (latest == null || endMs > latest) current.copy(latestWatchEndMs = endMs) else current
    }

    // S12: la lectura de registros arranca la ventana activa antes de la medianoche para
    // ver un reloj que escribió a las 23:55 cuando ya es 00:05.
    fun recordsWindowStartMs(startOfDayMs: Long): Long = startOfDayMs - WATCH_ACTIVE_WINDOW_MS

    fun referenceMs(
        countsOnDevice: Boolean,
        startOfDayMs: Long,
        nowMs: Long,
        latestDeviceRecordEndMs: Long?,
    ): Long = when {
        !countsOnDevice -> nowMs
        else -> latestDeviceRecordEndMs ?: startOfDayMs
    }
}
