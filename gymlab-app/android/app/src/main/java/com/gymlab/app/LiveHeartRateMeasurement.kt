package com.gymlab.app

// F161 T8b (S3, S10, S11): lógica pura del pulso en vivo por Bluetooth (0x180D/0x2A37).
// Sin Android runtime para poder probarla en JVM y sin depender de marca ni de app.

enum class HeartRateContact { UNSUPPORTED, NOT_DETECTED, DETECTED }

data class HeartRateMeasurement(
    val bpm: Int,
    val contact: HeartRateContact,
    val energyExpended: Int?,
    val rrIntervalsMs: List<Double>,
)

object HeartRateMeasurementParser {
    // Heart Rate Measurement (0x2A37): flags + valor 8/16 bits little-endian
    // + energía opcional (uint16) + intervalos RR opcionales (uint16 en 1/1024 s).
    // Un payload vacío o truncado no produce muestra.
    fun parse(payload: ByteArray?): HeartRateMeasurement? {
        if (payload == null || payload.isEmpty()) return null
        val flags = payload[0].toInt() and 0xFF
        val sixteenBit = (flags and 0x01) != 0
        var offset = 1

        if (sixteenBit) {
            if (payload.size < offset + 2) return null
        } else {
            if (payload.size < offset + 1) return null
        }
        val bpm = if (sixteenBit) {
            val value = (payload[offset].toInt() and 0xFF) or
                ((payload[offset + 1].toInt() and 0xFF) shl 8)
            offset += 2
            value
        } else {
            val value = payload[offset].toInt() and 0xFF
            offset += 1
            value
        }

        // Bits 1-2: 00 y 01 = contacto no soportado; 10 = soportado sin contacto;
        // 11 = soportado con contacto.
        val contact = when ((flags shr 1) and 0x03) {
            2 -> HeartRateContact.NOT_DETECTED
            3 -> HeartRateContact.DETECTED
            else -> HeartRateContact.UNSUPPORTED
        }

        var energyExpended: Int? = null
        if ((flags and 0x08) != 0) {
            if (payload.size < offset + 2) return null
            energyExpended = (payload[offset].toInt() and 0xFF) or
                ((payload[offset + 1].toInt() and 0xFF) shl 8)
            offset += 2
        }

        val rrIntervals = ArrayList<Double>()
        if ((flags and 0x10) != 0) {
            val remaining = payload.size - offset
            // El bit RR declara uno o más intervalos: sin bytes o con bytes impares
            // el payload está truncado.
            if (remaining < 2 || remaining % 2 != 0) return null
            while (offset + 1 < payload.size) {
                val raw = (payload[offset].toInt() and 0xFF) or
                    ((payload[offset + 1].toInt() and 0xFF) shl 8)
                rrIntervals.add(raw * 1000.0 / 1024.0)
                offset += 2
            }
        }

        return HeartRateMeasurement(
            bpm = bpm,
            contact = contact,
            energyExpended = energyExpended,
            rrIntervalsMs = rrIntervals,
        )
    }
}

object LiveHeartRateFilter {
    const val MIN_BPM = 25
    const val MAX_BPM = 250

    fun acceptsBpm(bpm: Int): Boolean = bpm in MIN_BPM..MAX_BPM

    // Descarta 0 lpm, valores fuera de 25-250 y contacto detectado como ausente.
    fun accepts(measurement: HeartRateMeasurement): Boolean =
        measurement.contact != HeartRateContact.NOT_DETECTED && acceptsBpm(measurement.bpm)
}

data class LiveHeartRateSample(val seq: Long, val t: Long, val bpm: Int)

// Búfer acotado de las muestras del proceso actual. `seq` es creciente durante todo
// el proceso (también tras clear) para que la web pueda pedir solo lo posterior.
class HeartRateRingBuffer(val capacity: Int = DEFAULT_CAPACITY) {
    companion object {
        const val DEFAULT_CAPACITY = 600
    }

    private val items = ArrayDeque<LiveHeartRateSample>()
    private var nextSeq = 1L

    init {
        require(capacity > 0) { "capacity debe ser mayor que 0" }
    }

    val size: Int get() = items.size

    fun add(t: Long, bpm: Int): LiveHeartRateSample {
        val sample = LiveHeartRateSample(seq = nextSeq++, t = t, bpm = bpm)
        items.addLast(sample)
        while (items.size > capacity) items.removeFirst()
        return sample
    }

    fun read(afterSeq: Long): List<LiveHeartRateSample> =
        items.filter { it.seq > afterSeq }

    fun clear() {
        items.clear()
    }
}
