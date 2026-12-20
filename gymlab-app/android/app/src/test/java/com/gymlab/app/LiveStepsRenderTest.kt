// Propósito: garantiza las decisiones puras del render en vivo: cadencia de 1–2 s con pantalla encendida, lote de hardware con pantalla apagada, escritura solo cuando el total cambia y no es provisional/cero, base con fallback al snapshot de hoy y persistencia de muestras cada 30 s.
// Cubre: F135.4 (S3, S5, S6, S8)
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
        assertEquals(1500L, LiveStepsRender.RENDER_INTERVAL_MS)
        assertEquals(0L, LiveStepsRender.sensorRenderDelayMs(true, null, 1_000L))
        assertEquals(1_500L, LiveStepsRender.sensorRenderDelayMs(true, 0L, 0L))
        assertEquals(-1L, LiveStepsRender.sensorRenderDelayMs(false, null, 1_000L))
    }

    @Test
    fun sensores_solo_se_registran_con_pantalla_encendida() {
        assertTrue(LiveStepsRender.shouldRegisterSensors(true))
        assertFalse(LiveStepsRender.shouldRegisterSensors(false))
    }

    @Test
    fun muestras_se_persisten_como_mucho_cada_30_s() {
        assertTrue(LiveStepsRender.shouldPersistSamples(null, 1_000L))
        assertFalse(LiveStepsRender.shouldPersistSamples(1_000L, 1_000L))
        assertFalse(LiveStepsRender.shouldPersistSamples(1_000L, 30_999L))
        assertTrue(LiveStepsRender.shouldPersistSamples(1_000L, 31_000L))
        assertTrue(LiveStepsRender.shouldPersistSamples(1_000L, 31_001L))
    }

    // F135 (S4 siempre encendido) + F135.8 (S9): la base de Health Connect se relee
    // solo con la pantalla encendida (al instante y luego solo con pasos nuevos y
    // >= 60 s); apagada o en reposo no hay timer.
    @Test
    fun base_se_refresca_solo_con_pantalla_encendida_cada_60_s() {
        assertEquals(60_000L, LiveStepsRender.BASE_REFRESH_SCREEN_ON_INTERVAL_MS)
        assertTrue(LiveStepsRender.shouldRefreshBase(true, null, false, 1_000L))
        assertFalse(LiveStepsRender.shouldRefreshBase(true, 1_000L, false, 1_000_000L))
        assertFalse(LiveStepsRender.shouldRefreshBase(true, 1_000L, true, 60_999L))
        assertTrue(LiveStepsRender.shouldRefreshBase(true, 1_000L, true, 61_000L))
        assertFalse(LiveStepsRender.shouldRefreshBase(false, null, true, 1_000L))
        assertFalse(LiveStepsRender.shouldRefreshBase(false, 1_000L, true, 61_000L))
        assertFalse(LiveStepsRender.shouldRefreshBase(false, 1_000L, false, 1_000_000L))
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

    // F135.7 (S3): el render se decide sobre el valor que se escribe, con el piso del
    // snapshot de hoy ya aplicado: el total crudo en vivo no cambia (650) pero el
    // snapshot de hoy sube (696) => se redibuja una vez con 696 y no se repite.
    @Test
    fun render_decide_sobre_el_valor_escrito_y_redibuja_una_vez_si_el_snapshot_sube() {
        val first = LiveStepsRender.decideWrite(
            screenOn = true,
            liveTotal = 650L,
            provisional = false,
            snapshotSteps = 696,
            snapshotIsToday = true,
            lastRendered = 650L,
        )
        assertEquals(696L, first.written)
        assertTrue(first.render)
        val again = LiveStepsRender.decideWrite(
            screenOn = true,
            liveTotal = 650L,
            provisional = false,
            snapshotSteps = 696,
            snapshotIsToday = true,
            lastRendered = 696L,
        )
        assertEquals(696L, again.written)
        assertFalse(again.render)
        // El total crudo por encima del snapshot sí cambia el valor escrito.
        val walked = LiveStepsRender.decideWrite(
            screenOn = true,
            liveTotal = 700L,
            provisional = false,
            snapshotSteps = 696,
            snapshotIsToday = true,
            lastRendered = 696L,
        )
        assertEquals(700L, walked.written)
        assertTrue(walked.render)
    }

    @Test
    fun render_nunca_es_provisional_aunque_el_snapshot_sea_mayor() {
        val decision = LiveStepsRender.decideWrite(
            screenOn = true,
            liveTotal = 650L,
            provisional = true,
            snapshotSteps = 696,
            snapshotIsToday = true,
            lastRendered = null,
        )
        assertFalse(decision.render)
    }

    @Test
    fun render_nunca_con_pantalla_apagada_aunque_el_snapshot_suba() {
        val decision = LiveStepsRender.decideWrite(
            screenOn = false,
            liveTotal = 650L,
            provisional = false,
            snapshotSteps = 696,
            snapshotIsToday = true,
            lastRendered = 650L,
        )
        assertFalse(decision.render)
    }

    @Test
    fun render_ignora_el_snapshot_de_otro_dia() {
        val decision = LiveStepsRender.decideWrite(
            screenOn = true,
            liveTotal = 650L,
            provisional = false,
            snapshotSteps = 696,
            snapshotIsToday = false,
            lastRendered = 650L,
        )
        assertEquals(650L, decision.written)
        assertFalse(decision.render)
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
