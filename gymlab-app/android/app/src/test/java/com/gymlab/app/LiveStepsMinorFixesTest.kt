// Propósito: garantiza los menores del widget en vivo: alarma de medianoche tras cambio de día local con soporte de cambio de hora, solo datos del reloj cuando el reloj está activo, y reintento ante carrera entre aggregate y readRecords.
// Cubre: Cierre pre-push T8 (S8)
package com.gymlab.app

import java.time.LocalDateTime
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// Cierre pre-push T8 (S8): menores conocidos del widget en vivo.
// (a) el cambio de día se aplica a medianoche aunque no lleguen pasos;
// (b) con reloj, solo datos del reloj (L4): no se suma el sensor del teléfono;
// (c) carrera entre aggregate y readRecords: se relee y, si cambió, se reintenta.
class LiveStepsMinorFixesTest {
    private val zone = ZoneId.of("Europe/Madrid")

    private fun ms(text: String): Long = LocalDateTime.parse(text).atZone(zone).toInstant().toEpochMilli()

    // (a) medianoche

    @Test
    fun la_alarma_de_medianoche_cae_justo_despues_del_cambio_de_dia_local() {
        val now = ms("2026-12-18T23:59:00")
        val delay = LiveStepsRender.msUntilNextLocalMidnight(now, zone)
        assertEquals(60_000L + LiveStepsRender.MIDNIGHT_MARGIN_MS, delay)
    }

    @Test
    fun la_alarma_de_medianoche_respeta_el_cambio_de_hora() {
        // 2026-10-25 en Madrid dura 25 h (se atrasa una hora a las 03:00).
        val now = ms("2026-10-25T00:00:00")
        val delay = LiveStepsRender.msUntilNextLocalMidnight(now, zone)
        assertEquals(25 * 3_600_000L + LiveStepsRender.MIDNIGHT_MARGIN_MS, delay)
    }

    @Test
    fun el_ciclo_de_pantalla_arma_la_alarma_al_encender_y_la_cancela_al_apagar() {
        val on = LiveStepsScreenCycle.onScreenChanged(running = true, on = true)
        val off = LiveStepsScreenCycle.onScreenChanged(running = true, on = false)
        assertTrue(LiveStepsScreenCycle.Action.ARM_MIDNIGHT in on)
        assertFalse(LiveStepsScreenCycle.Action.CANCEL_MIDNIGHT in on)
        assertTrue(LiveStepsScreenCycle.Action.CANCEL_MIDNIGHT in off)
        assertFalse(LiveStepsScreenCycle.Action.ARM_MIDNIGHT in off)
    }

    // (b) con reloj, solo datos del reloj

    @Test
    fun un_registro_del_reloj_reciente_marca_el_reloj_activo() {
        val now = ms("2026-12-18T12:00:00")
        val window = LiveStepsTotal.WATCH_ACTIVE_WINDOW_MS
        assertFalse("sin registros del reloj", LiveStepsTotal.watchActive(null, now))
        assertTrue(LiveStepsTotal.watchActive(now - 60_000L, now))
        assertTrue("en el borde de la ventana", LiveStepsTotal.watchActive(now - window, now))
        assertFalse("fuera de la ventana", LiveStepsTotal.watchActive(now - window - 1, now))
    }

    @Test
    fun con_reloj_activo_el_total_es_solo_health_connect_sin_el_sensor_del_telefono() {
        val samples = listOf(1_000L to 100L, 2_000L to 150L)
        val conReloj = LiveStepsRender.computeTotal(LiveBase(900L, 1_000L, watchActive = true), samples.toSampleList(), 180L, null)
        assertEquals(900L, conReloj.total)
        assertFalse(conReloj.provisional)

        val sinReloj = LiveStepsRender.computeTotal(LiveBase(900L, 1_000L), samples.toSampleList(), 180L, null)
        assertEquals("sin reloj sigue sumando el sensor", 980L, sinReloj.total)
    }

    @Test
    fun con_reloj_activo_lo_ya_mostrado_no_baja() {
        val samples = listOf(1_000L to 100L)
        val total = LiveStepsRender.computeTotal(LiveBase(900L, 1_000L, watchActive = true), samples.toSampleList(), 180L, 1_000L)
        assertEquals(1_000L, total.total)
    }

    @Test
    fun una_base_que_solo_cambia_el_reloj_activo_pide_redibujar() {
        assertTrue(LiveStepsRender.shouldRenderOnBaseChange(LiveBase(900L, 1_000L), LiveBase(900L, 1_000L, watchActive = true)))
    }

    // (c) carrera aggregate/readRecords

    @Test
    fun la_lectura_es_consistente_si_los_registros_no_cambiaron_alrededor_del_aggregate() {
        assertEquals(LiveStepsTotal.RaceDecision.ACCEPT, LiveStepsTotal.raceDecision(5_000L, 5_000L, attempt = 1))
        assertEquals(LiveStepsTotal.RaceDecision.ACCEPT, LiveStepsTotal.raceDecision(null, null, attempt = 1))
    }

    @Test
    fun si_un_registro_del_telefono_llego_durante_el_aggregate_se_reintenta_una_vez() {
        assertEquals(LiveStepsTotal.RaceDecision.RETRY, LiveStepsTotal.raceDecision(5_000L, 6_000L, attempt = 1))
        assertEquals(LiveStepsTotal.RaceDecision.RETRY, LiveStepsTotal.raceDecision(null, 6_000L, attempt = 1))
    }

    @Test
    fun si_sigue_cambiando_se_acepta_la_lectura_posterior_que_subcuenta() {
        assertEquals(
            LiveStepsTotal.RaceDecision.ACCEPT,
            LiveStepsTotal.raceDecision(5_000L, 6_000L, attempt = LiveStepsTotal.MAX_BASE_READ_ATTEMPTS),
        )
    }

    private fun List<Pair<Long, Long>>.toSampleList(): List<LiveStepsSample> = map { LiveStepsSample(it.first, it.second) }
}
