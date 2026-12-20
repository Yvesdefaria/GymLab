// Propósito: garantiza la decisión pura de arranque/parada del servicio en vivo: parar con startForegroundService() pendiente no llama stopService(), sino que entra en primer plano y enseguida se detiene.
// Cubre: F135.9 (S10)
package com.gymlab.app

import org.junit.Assert.assertEquals
import org.junit.Test

// F135.9 (S10): decisión pura de arranque/parada del servicio en vivo. Parar con un
// startForegroundService() pendiente no debe llamar stopService(): se marca la parada
// y onStartCommand hace startForeground() primero y enseguida se detiene.
class LiveStepsStopPendingTest {
    @Test
    fun stop_con_arranque_pendiente_pasa_por_primer_plano_y_luego_se_detiene() {
        val lifecycle = LiveStepsLifecycle()
        lifecycle.onStartRequested()
        assertEquals(LiveStepsLifecycle.State.STARTING, lifecycle.state)

        assertEquals(LiveStepsLifecycle.StopAction.MARK_STOP, lifecycle.onStopRequested())
        assertEquals(
            "el servicio debe entrar en primer plano antes de detenerse",
            LiveStepsLifecycle.StartCommandAction.FOREGROUND_STOP,
            lifecycle.onForegrounded(),
        )
        assertEquals(LiveStepsLifecycle.State.STOPPED, lifecycle.state)
    }

    @Test
    fun stop_cuando_no_corre_no_arranca_ni_pide_stop_service() {
        val lifecycle = LiveStepsLifecycle()

        assertEquals(LiveStepsLifecycle.StopAction.NONE, lifecycle.onStopRequested())
        assertEquals(LiveStepsLifecycle.State.STOPPED, lifecycle.state)
        assertEquals(LiveStepsLifecycle.StopAction.NONE, lifecycle.onStopRequested())
    }

    @Test
    fun start_stop_start_con_arranque_pendiente_termina_corriendo() {
        val lifecycle = LiveStepsLifecycle()
        lifecycle.onStartRequested()
        assertEquals(LiveStepsLifecycle.StopAction.MARK_STOP, lifecycle.onStopRequested())

        lifecycle.onStartRequested()

        assertEquals(
            LiveStepsLifecycle.StartCommandAction.FOREGROUND_RUN,
            lifecycle.onForegrounded(),
        )
        assertEquals(LiveStepsLifecycle.State.RUNNING, lifecycle.state)
    }

    @Test
    fun start_stop_start_tras_parada_procesada_termina_corriendo() {
        val lifecycle = LiveStepsLifecycle()
        lifecycle.onStartRequested()
        assertEquals(LiveStepsLifecycle.StopAction.MARK_STOP, lifecycle.onStopRequested())
        assertEquals(
            LiveStepsLifecycle.StartCommandAction.FOREGROUND_STOP,
            lifecycle.onForegrounded(),
        )

        lifecycle.onStartRequested()

        assertEquals(
            LiveStepsLifecycle.StartCommandAction.FOREGROUND_RUN,
            lifecycle.onForegrounded(),
        )
        assertEquals(LiveStepsLifecycle.State.RUNNING, lifecycle.state)
    }

    @Test
    fun paradas_repetidas_son_inofensivas() {
        val starting = LiveStepsLifecycle()
        starting.onStartRequested()
        assertEquals(LiveStepsLifecycle.StopAction.MARK_STOP, starting.onStopRequested())
        assertEquals(LiveStepsLifecycle.StopAction.MARK_STOP, starting.onStopRequested())
        assertEquals(LiveStepsLifecycle.StopAction.MARK_STOP, starting.onStopRequested())
        assertEquals(
            LiveStepsLifecycle.StartCommandAction.FOREGROUND_STOP,
            starting.onForegrounded(),
        )

        val running = LiveStepsLifecycle()
        running.onStartRequested()
        assertEquals(
            LiveStepsLifecycle.StartCommandAction.FOREGROUND_RUN,
            running.onForegrounded(),
        )
        assertEquals(LiveStepsLifecycle.StopAction.STOP_SERVICE, running.onStopRequested())
        assertEquals(LiveStepsLifecycle.StopAction.NONE, running.onStopRequested())
        assertEquals(LiveStepsLifecycle.StopAction.NONE, running.onStopRequested())
        assertEquals(LiveStepsLifecycle.State.STOPPED, running.state)
    }

    @Test
    fun stop_con_servicio_corriendo_usa_stop_service() {
        val lifecycle = LiveStepsLifecycle()
        lifecycle.onStartRequested()
        assertEquals(
            LiveStepsLifecycle.StartCommandAction.FOREGROUND_RUN,
            lifecycle.onForegrounded(),
        )

        assertEquals(LiveStepsLifecycle.StopAction.STOP_SERVICE, lifecycle.onStopRequested())
        assertEquals(LiveStepsLifecycle.State.STOPPED, lifecycle.state)
    }

    @Test
    fun arranque_fallido_no_deja_estado_pendiente() {
        val lifecycle = LiveStepsLifecycle()
        lifecycle.onStartRequested()

        lifecycle.onStartFailed()

        assertEquals(LiveStepsLifecycle.State.STOPPED, lifecycle.state)
        assertEquals(LiveStepsLifecycle.StopAction.NONE, lifecycle.onStopRequested())
    }

    @Test
    fun parada_pendiente_sigue_parando_intentos_ya_encolados_hasta_el_siguiente_start() {
        val lifecycle = LiveStepsLifecycle()
        lifecycle.onStartRequested()
        lifecycle.onStartRequested()
        assertEquals(LiveStepsLifecycle.StopAction.MARK_STOP, lifecycle.onStopRequested())

        assertEquals(
            LiveStepsLifecycle.StartCommandAction.FOREGROUND_STOP,
            lifecycle.onForegrounded(),
        )
        // Un segundo intent de arranque ya encolado no debe dejar el servicio corriendo.
        assertEquals(
            LiveStepsLifecycle.StartCommandAction.FOREGROUND_STOP,
            lifecycle.onForegrounded(),
        )
        assertEquals(LiveStepsLifecycle.State.STOPPED, lifecycle.state)

        lifecycle.onStartRequested()
        assertEquals(
            LiveStepsLifecycle.StartCommandAction.FOREGROUND_RUN,
            lifecycle.onForegrounded(),
        )
        assertEquals(LiveStepsLifecycle.State.RUNNING, lifecycle.state)
    }
}
