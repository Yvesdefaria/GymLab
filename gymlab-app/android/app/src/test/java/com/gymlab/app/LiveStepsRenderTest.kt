package com.gymlab.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

// F135.4 (S3, S5, S6, S8): decisiones puras del render en vivo: cadencia de 1–2 s con
// pantalla encendida, lote de hardware con pantalla apagada, escritura solo cuando el
// total cambia y no es provisional/cero, base con fallback al snapshot de hoy y
// persistencia de muestras cada 30 s.
class LiveStepsRenderTest {
    @Test
    fun cadencia_de_render_es_1500_ms_solo_con_pantalla_encendida() {
        assertEquals(1500L, LiveStepsRender.renderIntervalMs(true))
        assertEquals(0L, LiveStepsRender.renderIntervalMs(false))
    }

    @Test
    fun lote_de_hardware_es_cero_con_pantalla_encendida_y_10_s_apagada() {
        assertEquals(0L, LiveStepsRender.sensorBatchLatencyUs(true))
        assertEquals(10_000_000L, LiveStepsRender.sensorBatchLatencyUs(false))
    }

    @Test
    fun muestras_se_persisten_como_mucho_cada_30_s() {
        assertTrue(LiveStepsRender.shouldPersistSamples(null, 1_000L))
        assertFalse(LiveStepsRender.shouldPersistSamples(1_000L, 1_000L))
        assertFalse(LiveStepsRender.shouldPersistSamples(1_000L, 30_999L))
        assertTrue(LiveStepsRender.shouldPersistSamples(1_000L, 31_000L))
        assertTrue(LiveStepsRender.shouldPersistSamples(1_000L, 31_001L))
    }

    @Test
    fun base_se_refresca_cada_5_minutos() {
        assertTrue(LiveStepsRender.shouldRefreshBase(null, 1_000L))
        assertFalse(LiveStepsRender.shouldRefreshBase(1_000L, 300_999L))
        assertTrue(LiveStepsRender.shouldRefreshBase(1_000L, 301_000L))
    }

    @Test
    fun idioma_se_normaliza_a_es_o_en() {
        assertEquals("en", LiveStepsRender.normalizeLanguage("en"))
        assertEquals("es", LiveStepsRender.normalizeLanguage("es"))
        assertEquals("es", LiveStepsRender.normalizeLanguage(null))
        assertEquals("es", LiveStepsRender.normalizeLanguage(""))
        assertEquals("es", LiveStepsRender.normalizeLanguage("fr"))
        assertEquals("es", LiveStepsRender.normalizeLanguage("EN"))
    }

    @Test
    fun solo_escribe_con_pantalla_encendida_total_no_provisional_no_cero_y_cambiado() {
        assertFalse(LiveStepsRender.shouldRender(false, 500L, false, null))
        assertFalse(LiveStepsRender.shouldRender(true, 500L, true, null))
        assertFalse(LiveStepsRender.shouldRender(true, 0L, false, null))
        assertFalse(LiveStepsRender.shouldRender(true, -5L, false, null))
        assertFalse(LiveStepsRender.shouldRender(true, 500L, false, 500L))
        assertTrue(LiveStepsRender.shouldRender(true, 501L, false, 500L))
        assertTrue(LiveStepsRender.shouldRender(true, 500L, false, null))
    }

    // F135.5 (S3): una lectura de base que arrancó antes de medianoche no se aplica
    // al día nuevo; se descarta y se relanza la lectura.
    @Test
    fun base_solo_se_aplica_si_la_lectura_es_del_dia_actual() {
        assertTrue(LiveStepsRender.shouldApplyBase("2026-12-14", "2026-12-14"))
        assertFalse(LiveStepsRender.shouldApplyBase("2026-12-13", "2026-12-14"))
        assertFalse(LiveStepsRender.shouldApplyBase("2026-12-14", "2026-12-15"))
    }

    // F135.5 (S3): el total escrito nunca baja los pasos manuales del snapshot de hoy.
    @Test
    fun total_escrito_es_el_mayor_entre_lo_en_vivo_y_el_snapshot_de_hoy() {
        assertEquals(700L, LiveStepsRender.stepsToWrite(700L, null, false))
        assertEquals(700L, LiveStepsRender.stepsToWrite(700L, null, true))
        assertEquals(900L, LiveStepsRender.stepsToWrite(700L, 900, true))
        assertEquals(700L, LiveStepsRender.stepsToWrite(700L, 400, true))
        assertEquals(300L, LiveStepsRender.stepsToWrite(300L, 900, false))
        assertEquals(0L, LiveStepsRender.stepsToWrite(-5L, -9, true))
    }

    @Test
    fun base_prefiere_health_connect_y_si_falta_usa_el_snapshot_de_hoy() {
        val health = LiveBase(1_200L, 5_000L)
        assertEquals(health, LiveStepsRender.resolveBase(health, 900, 4_000L))
        assertEquals(LiveBase(900L, 4_000L), LiveStepsRender.resolveBase(null, 900, 4_000L))
        assertEquals(LiveBase(0L, 4_000L), LiveStepsRender.resolveBase(null, 0, 4_000L))
        assertNull(LiveStepsRender.resolveBase(null, null, null))
        assertNull(LiveStepsRender.resolveBase(null, 900, null))
    }

    @Test
    fun total_usa_la_base_con_fallback_y_nunca_baja_del_anterior() {
        val samples = listOf(
            LiveStepsSample(4_000L, 100L),
            LiveStepsSample(5_000L, 130L),
        )
        // Base del snapshot (900 pasos a las 4000) + 30 del sensor + 20 vivos = 950.
        val fallback = LiveStepsRender.computeTotal(LiveBase(900L, 4_000L), samples, 150L, null)
        assertFalse(fallback.provisional)
        assertEquals(950L, fallback.total)
        // previousShown manda cuando la base nueva queda por debajo.
        val monotono = LiveStepsRender.computeTotal(LiveBase(900L, 4_000L), samples, 150L, 1_500L)
        assertEquals(1_500L, monotono.total)
        // Sin base ni snapshot => provisional y nunca se presenta como total.
        val provisional = LiveStepsRender.computeTotal(null, samples, 150L, 1_500L)
        assertTrue(provisional.provisional)
        assertEquals(1_500L, provisional.total)
    }
}
