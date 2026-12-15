package com.gymlab.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// F135.8 (S9): decisiones puras de la optimización del servicio en vivo: sensores
// solo con pantalla encendida, render por eventos con throttle de 1,5 s, base de
// Health Connect solo con pasos nuevos cada 60 s, redibujo solo si la base cambia,
// canal/builder de notificación solo al cambiar el idioma y refresco periódico de
// 15 min pausado mientras corre el servicio.
class F135OptimizationTest {
    @Test
    fun sensores_solo_se_registran_con_pantalla_encendida() {
        assertTrue(LiveStepsRender.shouldRegisterSensors(true))
        assertFalse(LiveStepsRender.shouldRegisterSensors(false))
    }

    @Test
    fun render_por_eventos_se_throttlea_a_1500_ms_solo_con_pantalla_encendida() {
        assertEquals(1500L, LiveStepsRender.RENDER_INTERVAL_MS)
        // Sin render previo: el primer evento agenda al instante.
        assertEquals(0L, LiveStepsRender.sensorRenderDelayMs(true, null, 1_000L))
        // Dentro del intervalo: se agenda una sola vez el tiempo restante.
        assertEquals(1_500L, LiveStepsRender.sensorRenderDelayMs(true, 1_000L, 1_000L))
        assertEquals(1_000L, LiveStepsRender.sensorRenderDelayMs(true, 1_000L, 1_500L))
        assertEquals(1L, LiveStepsRender.sensorRenderDelayMs(true, 1_000L, 2_499L))
        // Al cumplirse el intervalo ya toca render inmediato (evento aislado).
        assertEquals(0L, LiveStepsRender.sensorRenderDelayMs(true, 1_000L, 2_500L))
        assertEquals(0L, LiveStepsRender.sensorRenderDelayMs(true, 1_000L, 9_000L))
        // Con la pantalla apagada no se agenda nada.
        assertEquals(-1L, LiveStepsRender.sensorRenderDelayMs(false, null, 1_000L))
        assertEquals(-1L, LiveStepsRender.sensorRenderDelayMs(false, 1_000L, 5_000L))
    }

    @Test
    fun base_solo_se_refresca_encendida_con_pasos_nuevos_y_60_s() {
        assertEquals(60_000L, LiveStepsRender.BASE_REFRESH_SCREEN_ON_INTERVAL_MS)
        // Pantalla encendida sin lectura previa (arranque/encendido): al instante.
        assertTrue(LiveStepsRender.shouldRefreshBase(true, null, false, 1_000L))
        assertTrue(LiveStepsRender.shouldRefreshBase(true, null, true, 1_000L))
        // En reposo (sin pasos nuevos) no hay timer aunque pase cualquier tiempo.
        assertFalse(LiveStepsRender.shouldRefreshBase(true, 1_000L, false, 1_000_000L))
        // Con pasos nuevos, recién a los 60 s de la última relectura.
        assertFalse(LiveStepsRender.shouldRefreshBase(true, 1_000L, true, 1_000L))
        assertFalse(LiveStepsRender.shouldRefreshBase(true, 1_000L, true, 60_999L))
        assertTrue(LiveStepsRender.shouldRefreshBase(true, 1_000L, true, 61_000L))
        assertTrue(LiveStepsRender.shouldRefreshBase(true, 1_000L, true, 61_001L))
        // Pantalla apagada: nunca, ni con pasos nuevos ni con el intervalo cumplido.
        assertFalse(LiveStepsRender.shouldRefreshBase(false, null, true, 1_000L))
        assertFalse(LiveStepsRender.shouldRefreshBase(false, 1_000L, true, 100_000L))
    }

    @Test
    fun redibuja_al_cambiar_la_base_pero_no_si_quedo_igual() {
        assertTrue(LiveStepsRender.shouldRenderOnBaseChange(null, LiveBase(900L, 4_000L)))
        assertFalse(LiveStepsRender.shouldRenderOnBaseChange(LiveBase(900L, 4_000L), LiveBase(900L, 4_000L)))
        assertTrue(LiveStepsRender.shouldRenderOnBaseChange(LiveBase(900L, 4_000L), LiveBase(950L, 5_000L)))
        assertTrue(LiveStepsRender.shouldRenderOnBaseChange(LiveBase(900L, 4_000L), null))
        assertFalse(LiveStepsRender.shouldRenderOnBaseChange(null, null))
    }

    @Test
    fun canal_solo_se_actualiza_si_cambia_el_idioma() {
        assertTrue(LiveStepsRender.channelNeedsUpdate(null, "es"))
        assertFalse(LiveStepsRender.channelNeedsUpdate("es", "es"))
        assertFalse(LiveStepsRender.channelNeedsUpdate("en", "en"))
        assertTrue(LiveStepsRender.channelNeedsUpdate("es", "en"))
    }

    @Test
    fun builder_de_notificacion_solo_se_rearma_si_cambia_el_idioma() {
        assertTrue(LiveStepsRender.notificationNeedsRebuild(null, "es"))
        assertFalse(LiveStepsRender.notificationNeedsRebuild("es", "es"))
        assertFalse(LiveStepsRender.notificationNeedsRebuild("en", "en"))
        assertTrue(LiveStepsRender.notificationNeedsRebuild("es", "en"))
    }

    @Test
    fun refresco_periodico_se_omite_mientras_corre_el_servicio_en_vivo() {
        assertTrue(WidgetSyncScheduler.shouldSkipPeriodicSync(true))
        assertFalse(WidgetSyncScheduler.shouldSkipPeriodicSync(false))
    }
}
