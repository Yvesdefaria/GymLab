// Propósito: garantiza los hallazgos 1–4 de la auditoría pre-push del worker: medianoche sin pasos refresca widget y notificación, fallo de readRecords degrada o propaga según conteo propio, ventana de reloj activo cruza medianoche, y helpers fuertes del worker.
// Cubre: Cierre pre-push T12 (S12, S15 Android)
package com.gymlab.app

import java.time.LocalDateTime
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

// Cierre pre-push T12 (S12, S15 Android): hallazgos 1–4 de la auditoría pre-push y
// tests más fuertes del worker. Todo JVM: los helpers puros que el servicio, el
// lector y el worker ejecutan tal cual.
class LiveStepsAuditFixesTest {
    private val zone = ZoneId.of("Europe/Madrid")

    private fun ms(text: String): Long = LocalDateTime.parse(text).atZone(zone).toInstant().toEpochMilli()

    // Hallazgo 1: medianoche con 0 pasos refresca widget y notificación.

    @Test
    fun en_cambio_de_dia_sin_pasos_se_refrescan_widget_y_notificacion() {
        val ayer = "2026-12-18"
        val hoy = "2026-12-19"
        // Con la base reiniciada el total es provisional (0) y el render no escribe nada.
        val decision = LiveStepsRender.decideWrite(
            screenOn = true,
            liveTotal = 0L,
            provisional = true,
            snapshotSteps = null,
            snapshotIsToday = false,
            lastRendered = 0L,
        )
        assertFalse("con 0 pasos y base provisional no se escribe", decision.render)
        // Aun así el cambio de día refresca el widget y la notificación una vez.
        assertEquals(
            listOf(LiveStepsRender.DayChangeAction.REFRESH_WIDGETS, LiveStepsRender.DayChangeAction.UPDATE_NOTIFICATION),
            LiveStepsRender.dayChangeActions(ayer, hoy),
        )
    }

    @Test
    fun sin_cambio_de_dia_no_hay_acciones_de_refresco() {
        assertEquals(
            emptyList<LiveStepsRender.DayChangeAction>(),
            LiveStepsRender.dayChangeActions("2026-12-19", "2026-12-19"),
        )
    }

    // Hallazgo 2: sin conteo propio, un fallo de readRecords no descarta el aggregate.

    @Test
    fun sin_conteo_propio_un_fallo_de_registros_degrada_a_sin_reloj() {
        assertEquals(LiveStepsTotal.RecordsFailure.DEGRADE_TO_NO_WATCH, LiveStepsTotal.recordsFailure(countsOnDevice = false))
        // El aggregate se conserva y queda sin reloj activo: no se suma el sensor del teléfono.
        val resultado = LiveStepsTotal.dayTotal(
            hcTotal = 1200L,
            referenceMs = 5_000L,
            samples = listOf(4_000L to 100L, 6_000L to 130L),
            liveCounter = 140L,
            previousShown = null,
            phoneSensorCounts = !LiveStepsTotal.watchActive(null, 5_000L),
        )
        assertFalse(resultado.provisional)
        assertEquals("sin datos de reloj el aggregate sigue y suma el sensor del teléfono", 1210L, resultado.total)
    }

    @Test
    fun con_conteo_propio_un_fallo_de_registros_propaga_como_antes() {
        assertEquals(LiveStepsTotal.RecordsFailure.PROPAGATE, LiveStepsTotal.recordsFailure(countsOnDevice = true))
    }

    // Hallazgo 3: la ventana de reloj activo cruza la medianoche.

    @Test
    fun un_reloj_que_escribio_a_las_2355_sigue_activo_a_las_0005() {
        val now = ms("2026-12-19T00:05:00")
        val finReloj = ms("2026-12-18T23:55:00")
        val inicioReloj = ms("2026-12-18T23:50:00")
        val inicioHoy = ms("2026-12-19T00:00:00")
        val ends = LiveStepsTotal.foldRecordEnds(
            current = LiveStepsTotal.RecordEnds(null, null),
            originIsPhone = false,
            isWatch = true,
            startMs = inicioReloj,
            endMs = finReloj,
            count = 300L,
            startOfDayMs = inicioHoy,
            nowMs = now,
        )
        assertEquals(finReloj, ends.latestWatchEndMs)
        assertTrue("el reloj de las 23:55 está dentro de la ventana a las 00:05", LiveStepsTotal.watchActive(ends.latestWatchEndMs, now))
        // La lectura de registros arranca 30 min antes de la medianoche para verlo.
        assertEquals(inicioHoy - LiveStepsTotal.WATCH_ACTIVE_WINDOW_MS, LiveStepsTotal.recordsWindowStartMs(inicioHoy))
    }

    @Test
    fun un_reloj_fuera_de_la_ventana_no_marca_el_reloj_activo() {
        val now = ms("2026-12-19T00:05:00")
        val ends = LiveStepsTotal.foldRecordEnds(
            current = LiveStepsTotal.RecordEnds(null, null),
            originIsPhone = false,
            isWatch = true,
            startMs = ms("2026-12-18T23:20:00"),
            endMs = ms("2026-12-18T23:30:00"),
            count = 100L,
            startOfDayMs = ms("2026-12-19T00:00:00"),
            nowMs = now,
        )
        assertFalse(LiveStepsTotal.watchActive(ends.latestWatchEndMs, now))
    }

    @Test
    fun los_registros_del_telefono_de_ayer_nunca_son_la_referencia_de_hoy() {
        val inicioHoy = ms("2026-12-19T00:00:00")
        val now = ms("2026-12-19T00:05:00")
        val ayer = LiveStepsTotal.foldRecordEnds(
            current = LiveStepsTotal.RecordEnds(null, null),
            originIsPhone = true,
            isWatch = false,
            startMs = ms("2026-12-18T23:45:00"),
            endMs = ms("2026-12-18T23:55:00"),
            count = 50L,
            startOfDayMs = inicioHoy,
            nowMs = now,
        )
        assertNull("un registro del teléfono de ayer no es la referencia de hoy", ayer.latestPhoneEndMs)
        val hoy = LiveStepsTotal.foldRecordEnds(
            current = ayer,
            originIsPhone = true,
            isWatch = false,
            startMs = ms("2026-12-19T00:01:00"),
            endMs = ms("2026-12-19T00:02:00"),
            count = 20L,
            startOfDayMs = inicioHoy,
            nowMs = now,
        )
        assertEquals(ms("2026-12-19T00:02:00"), hoy.latestPhoneEndMs)
    }

    @Test
    fun los_registros_en_cero_o_de_otros_origenes_se_ignoran() {
        val inicioHoy = ms("2026-12-19T00:00:00")
        val now = ms("2026-12-19T00:05:00")
        val base = LiveStepsTotal.RecordEnds(null, null)
        val cero = LiveStepsTotal.foldRecordEnds(
            base, originIsPhone = true, isWatch = true,
            startMs = inicioHoy, endMs = now, count = 0L,
            startOfDayMs = inicioHoy, nowMs = now,
        )
        assertEquals(base, cero)
        val otro = LiveStepsTotal.foldRecordEnds(
            base, originIsPhone = false, isWatch = false,
            startMs = inicioHoy, endMs = now, count = 90L,
            startOfDayMs = inicioHoy, nowMs = now,
        )
        assertEquals(base, otro)
    }

    // Hallazgo 4: si el worker relanza el servicio, no hace la lectura completa.

    @Test
    fun el_worker_que_relanza_el_servicio_periodico_no_hace_la_lectura_completa() {
        assertEquals(
            WidgetSyncScheduler.WorkerPlan(
                relaunch = true,
                syncAction = WidgetSyncScheduler.SyncAction.SKIP,
            ),
            WidgetSyncScheduler.workerPlan(
                immediate = false,
                liveRunning = false,
                startPending = false,
                enabled = true,
                hasPermission = true,
                hasSensor = true,
                ignoringBatteryOptimizations = true,
            ),
        )
    }

    @Test
    fun el_worker_que_no_relanza_sin_servicio_hace_la_lectura_completa() {
        assertEquals(
            WidgetSyncScheduler.WorkerPlan(
                relaunch = false,
                syncAction = WidgetSyncScheduler.SyncAction.FULL,
            ),
            WidgetSyncScheduler.workerPlan(
                immediate = false,
                liveRunning = false,
                startPending = false,
                enabled = true,
                hasPermission = true,
                hasSensor = true,
                ignoringBatteryOptimizations = false,
            ),
        )
    }

    @Test
    fun el_worker_inmediato_nunca_relanza_y_lee_completo_si_el_servicio_no_corre() {
        assertEquals(
            WidgetSyncScheduler.WorkerPlan(
                relaunch = false,
                syncAction = WidgetSyncScheduler.SyncAction.FULL,
            ),
            WidgetSyncScheduler.workerPlan(
                immediate = true,
                liveRunning = false,
                startPending = false,
                enabled = true,
                hasPermission = true,
                hasSensor = true,
                ignoringBatteryOptimizations = true,
            ),
        )
    }

    @Test
    fun con_el_servicio_corriendo_el_worker_no_relanza_y_solo_pinta_o_se_omite() {
        assertEquals(
            WidgetSyncScheduler.WorkerPlan(
                relaunch = false,
                syncAction = WidgetSyncScheduler.SyncAction.SKIP,
            ),
            WidgetSyncScheduler.workerPlan(
                immediate = false,
                liveRunning = true,
                startPending = false,
                enabled = true,
                hasPermission = true,
                hasSensor = true,
                ignoringBatteryOptimizations = true,
            ),
        )
        assertEquals(
            WidgetSyncScheduler.WorkerPlan(
                relaunch = false,
                syncAction = WidgetSyncScheduler.SyncAction.RENDER_ONLY,
            ),
            WidgetSyncScheduler.workerPlan(
                immediate = true,
                liveRunning = true,
                startPending = false,
                enabled = true,
                hasPermission = true,
                hasSensor = true,
                ignoringBatteryOptimizations = true,
            ),
        )
    }
}
