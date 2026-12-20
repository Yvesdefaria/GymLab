// Propósito: garantiza las decisiones puras del ciclo de pantalla del servicio en vivo (acciones al encender y apagar, arranque repetido y apagado perdido) que el servicio ejecuta en orden.
// Cubre: Cierre pre-push T1 (S1)
package com.gymlab.app

import com.gymlab.app.LiveStepsScreenCycle.Action
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// Cierre pre-push T1 (S1): el ciclo de pantalla del servicio en vivo es una decisión
// pura. El servicio solo ejecuta, en orden, las acciones que devuelve.
class LiveStepsScreenCycleTest {
    @Test
    fun encender_con_el_servicio_corriendo_registra_sensores_dibuja_y_refresca_la_base() {
        assertEquals(
            listOf(Action.CLEAR_NEW_STEPS, Action.REGISTER_SENSORS, Action.RENDER_NOW, Action.REFRESH_BASE, Action.ARM_MIDNIGHT),
            LiveStepsScreenCycle.onScreenChanged(running = true, on = true),
        )
    }

    @Test
    fun apagar_con_el_servicio_corriendo_corta_render_y_sensores_y_vuelca_las_muestras_una_vez() {
        val actions = LiveStepsScreenCycle.onScreenChanged(running = true, on = false)
        assertEquals(
            listOf(Action.STOP_RENDER, Action.CANCEL_MIDNIGHT, Action.STOP_SENSORS, Action.RESET_BASE_TIMERS, Action.PERSIST_SAMPLES),
            actions,
        )
        assertEquals("un único volcado al apagar", 1, actions.count { it == Action.PERSIST_SAMPLES })
        assertFalse("apagada no se lee Health Connect", Action.REFRESH_BASE in actions)
        assertFalse("apagada no se registran sensores", Action.REGISTER_SENSORS in actions)
    }

    @Test
    fun sin_servicio_corriendo_el_cambio_de_pantalla_no_hace_nada() {
        assertEquals(emptyList<Action>(), LiveStepsScreenCycle.onScreenChanged(running = false, on = true))
        assertEquals(emptyList<Action>(), LiveStepsScreenCycle.onScreenChanged(running = false, on = false))
    }

    @Test
    fun arranque_repetido_solo_ajusta_si_la_pantalla_cambio_sin_que_el_receptor_lo_viera() {
        assertTrue(LiveStepsScreenCycle.repeatedStartChangesScreen(wasScreenOn = true, screenOn = false))
        assertTrue(LiveStepsScreenCycle.repeatedStartChangesScreen(wasScreenOn = false, screenOn = true))
        assertFalse(LiveStepsScreenCycle.repeatedStartChangesScreen(wasScreenOn = true, screenOn = true))
        assertFalse(LiveStepsScreenCycle.repeatedStartChangesScreen(wasScreenOn = false, screenOn = false))
    }

    @Test
    fun el_render_detecta_un_apagado_que_el_receptor_perdio() {
        assertTrue(LiveStepsScreenCycle.missedScreenOff(screenOn = true, interactive = false))
        assertFalse(LiveStepsScreenCycle.missedScreenOff(screenOn = true, interactive = true))
        assertFalse("ya apagada: no se repite el apagado", LiveStepsScreenCycle.missedScreenOff(screenOn = false, interactive = false))
    }
}
