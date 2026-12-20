// Propósito: garantiza las decisiones puras de cadencia del render en vivo (sensores solo con pantalla encendida, render por eventos con throttle de 1,5 s, base de Health Connect cada 60 s con pasos nuevos, redibujo solo si la base cambia, canal y notificación solo al cambiar idioma, refresco periódico pausado mientras corre el servicio) y de la acción de sincronización del widget con el servicio corriendo.
// Cubre: F135.8 (S9); Review R3-001/R4-002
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
class LiveStepsRenderCadenceTest {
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

// Review nativo review-14b37e68d1c0b9f9 (R3-001/R4-002): con el servicio en vivo
// corriendo solo se pausa el refresco periódico; el trabajo inmediato (widget recién
// colocado o tick del sistema) sigue pintando el snapshot actual.
class WidgetSyncActionTest {
    @Test fun sin_servicio_todo_igual_que_antes() {
        assertEquals(WidgetSyncScheduler.SyncAction.FULL, WidgetSyncScheduler.syncAction(false, immediate = false))
        assertEquals(WidgetSyncScheduler.SyncAction.FULL, WidgetSyncScheduler.syncAction(false, immediate = true))
    }

    @Test fun con_servicio_el_periodico_no_hace_nada() {
        assertEquals(WidgetSyncScheduler.SyncAction.SKIP, WidgetSyncScheduler.syncAction(true, immediate = false))
    }

    @Test fun con_servicio_el_inmediato_pinta_el_snapshot() {
        assertEquals(WidgetSyncScheduler.SyncAction.RENDER_ONLY, WidgetSyncScheduler.syncAction(true, immediate = true))
    }
}
