// Propósito: fija el parseo de la característica 0x2A37 (8/16 bits, contacto, energía, RR, payload vacío o truncado), el filtro de rango/contacto y el búfer acotado con seq creciente.
// Cubre: Fase 161 T8b (S3, S10, S11)
package com.gymlab.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveHeartRateMeasurementTest {
    private fun bytes(vararg values: Int): ByteArray = ByteArray(values.size) { values[it].toByte() }

    @Test
    fun payload_vacio_o_nulo_no_produce_muestra() {
        assertNull(HeartRateMeasurementParser.parse(null))
        assertNull(HeartRateMeasurementParser.parse(ByteArray(0)))
    }

    @Test
    fun valor_de_8_bits_sin_campos_extra() {
        val parsed = HeartRateMeasurementParser.parse(bytes(0x00, 72))
        assertEquals(72, parsed?.bpm)
        assertEquals(HeartRateContact.UNSUPPORTED, parsed?.contact)
        assertNull(parsed?.energyExpended)
        assertEquals(emptyList<Double>(), parsed?.rrIntervalsMs)
    }

    @Test
    fun valor_de_16_bits_little_endian() {
        val parsed = HeartRateMeasurementParser.parse(bytes(0x01, 0x48, 0x00))
        assertEquals(72, parsed?.bpm)
    }

    @Test
    fun bits_de_contacto_diferencian_soportado_no_detectado_y_detectado() {
        // Bits 1-2 = 01 (0x02): contacto no soportado en la conexión actual.
        assertEquals(
            HeartRateContact.UNSUPPORTED,
            HeartRateMeasurementParser.parse(bytes(0x02, 70))?.contact,
        )
        // Bits 1-2 = 10 (0x04): soportado, pero sin contacto.
        assertEquals(
            HeartRateContact.NOT_DETECTED,
            HeartRateMeasurementParser.parse(bytes(0x04, 70))?.contact,
        )
        // Bits 1-2 = 11 (0x06): soportado y con contacto.
        assertEquals(
            HeartRateContact.DETECTED,
            HeartRateMeasurementParser.parse(bytes(0x06, 70))?.contact,
        )
    }

    @Test
    fun energia_y_rr_se_leen_cuando_los_flags_los_declaran() {
        // 8 bits + contacto detectado + energía + RR: flags = 0x06 | 0x08 | 0x10 = 0x1E.
        // bpm 75, energía 0x1234 = 4660, RR 1024/1024 s = 1000 ms y 512/1024 s = 500 ms.
        val parsed = HeartRateMeasurementParser.parse(
            bytes(0x1E, 75, 0x34, 0x12, 0x00, 0x04, 0x00, 0x02),
        )
        assertEquals(75, parsed?.bpm)
        assertEquals(HeartRateContact.DETECTED, parsed?.contact)
        assertEquals(4660, parsed?.energyExpended)
        assertEquals(listOf(1000.0, 500.0), parsed?.rrIntervalsMs)
    }

    @Test
    fun payload_corto_para_bpm_se_rechaza() {
        // Solo flags, sin byte de valor.
        assertNull(HeartRateMeasurementParser.parse(bytes(0x00)))
        // Formato de 16 bits con un solo byte de valor.
        assertNull(HeartRateMeasurementParser.parse(bytes(0x01, 0x48)))
        // Energía declarada sin sus dos bytes.
        assertNull(HeartRateMeasurementParser.parse(bytes(0x08, 70, 0x01)))
    }

    @Test
    fun bpm_valido_sobrevive_a_rr_ausente_o_parcial() {
        // RR declarado sin ningún intervalo: el bpm vale igual.
        val noRr = HeartRateMeasurementParser.parse(bytes(0x10, 70))
        assertEquals(70, noRr?.bpm)
        assertEquals(emptyList<Double>(), noRr?.rrIntervalsMs)
        // RR con un byte impar: se ignora el byte incompleto.
        val oneByteRr = HeartRateMeasurementParser.parse(bytes(0x10, 70, 0x00))
        assertEquals(70, oneByteRr?.bpm)
        assertEquals(emptyList<Double>(), oneByteRr?.rrIntervalsMs)
        // RR con tres bytes: se conserva el intervalo completo y se ignora el sobrante.
        val partialRr = HeartRateMeasurementParser.parse(bytes(0x10, 70, 0x00, 0x04, 0x00))
        assertEquals(70, partialRr?.bpm)
        assertEquals(listOf(1000.0), partialRr?.rrIntervalsMs)
    }

    @Test
    fun bits_reservados_no_rompen_el_parseo() {
        val parsed = HeartRateMeasurementParser.parse(bytes(0xE0, 68))
        assertEquals(68, parsed?.bpm)
    }

    @Test
    fun filtro_de_rango_acepta_25_a_250_y_descarta_cero_y_extremos() {
        assertFalse(LiveHeartRateFilter.acceptsBpm(0))
        assertFalse(LiveHeartRateFilter.acceptsBpm(24))
        assertTrue(LiveHeartRateFilter.acceptsBpm(25))
        assertTrue(LiveHeartRateFilter.acceptsBpm(72))
        assertTrue(LiveHeartRateFilter.acceptsBpm(250))
        assertFalse(LiveHeartRateFilter.acceptsBpm(251))
        assertFalse(LiveHeartRateFilter.acceptsBpm(300))
    }

    @Test
    fun filtro_descarta_contacto_ausente_pero_acepta_no_soportado_y_detectado() {
        val base = HeartRateMeasurement(bpm = 72, contact = HeartRateContact.UNSUPPORTED, energyExpended = null, rrIntervalsMs = emptyList())
        assertTrue(LiveHeartRateFilter.accepts(base))
        assertTrue(LiveHeartRateFilter.accepts(base.copy(contact = HeartRateContact.DETECTED)))
        assertFalse(LiveHeartRateFilter.accepts(base.copy(contact = HeartRateContact.NOT_DETECTED)))
        assertFalse(LiveHeartRateFilter.accepts(base.copy(bpm = 0)))
        assertFalse(LiveHeartRateFilter.accepts(base.copy(bpm = 251)))
    }

    @Test
    fun buffer_acotado_conserva_seq_creciente_y_lee_solo_lo_posterior() {
        val buffer = HeartRateRingBuffer(capacity = 3)
        assertEquals(LiveHeartRateSample(1, 1000, 70), buffer.add(1000, 70))
        assertEquals(LiveHeartRateSample(2, 2000, 71), buffer.add(2000, 71))
        assertEquals(LiveHeartRateSample(3, 3000, 72), buffer.add(3000, 72))
        assertEquals(listOf(1L, 2L, 3L), buffer.read(0).map { it.seq })
        assertEquals(listOf(2L, 3L), buffer.read(1).map { it.seq })
        assertEquals(emptyList<Long>(), buffer.read(3).map { it.seq })

        buffer.add(4000, 73)
        buffer.add(5000, 74)
        assertEquals(3, buffer.size)
        assertEquals(listOf(3L, 4L, 5L), buffer.read(0).map { it.seq })
        assertEquals(listOf(4L, 5L), buffer.read(3).map { it.seq })
    }

    @Test
    fun clear_vacia_muestras_pero_el_seq_sigue_creciendo_en_el_proceso() {
        val buffer = HeartRateRingBuffer(capacity = 4)
        buffer.add(1000, 70)
        buffer.add(2000, 71)
        buffer.add(3000, 72)
        buffer.clear()
        assertEquals(0, buffer.size)
        assertEquals(emptyList<Long>(), buffer.read(0).map { it.seq })
        assertEquals(LiveHeartRateSample(4, 4000, 73), buffer.add(4000, 73))
        assertEquals(listOf(4L), buffer.read(3).map { it.seq })
        assertEquals(emptyList<Long>(), buffer.read(4).map { it.seq })
    }

    @Test
    fun capacidad_por_defecto_es_acotada() {
        assertTrue(HeartRateRingBuffer.DEFAULT_CAPACITY in 1..10_000)
    }
}
