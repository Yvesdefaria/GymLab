package com.gymlab.app

import com.gymlab.app.LiveStepsPolicy.Action
import com.gymlab.app.LiveStepsPolicy.Transition
import org.junit.Assert.assertEquals
import org.junit.Test

// F135.1 (S4): el servicio del widget en vivo corre solo mientras el usuario camina.
// Las transiciones de actividad deciden si arranca, si se detiene o si no cambia nada.
class LiveStepsPolicyTest {
    private val walkIn = Transition(LiveStepsPolicy.WALKING, LiveStepsPolicy.ENTER)
    private val walkOut = Transition(LiveStepsPolicy.WALKING, LiveStepsPolicy.EXIT)
    private val runIn = Transition(LiveStepsPolicy.RUNNING, LiveStepsPolicy.ENTER)
    private val stillIn = Transition(LiveStepsPolicy.STILL, LiveStepsPolicy.ENTER)
    private val carIn = Transition(LiveStepsPolicy.IN_VEHICLE, LiveStepsPolicy.ENTER)
    private val bikeIn = Transition(LiveStepsPolicy.ON_BICYCLE, LiveStepsPolicy.ENTER)

    @Test
    fun empezar_a_caminar_o_correr_arranca() {
        assertEquals(Action.START, LiveStepsPolicy.decide(true, listOf(walkIn)))
        assertEquals(Action.START, LiveStepsPolicy.decide(true, listOf(runIn)))
    }

    @Test
    fun quedarse_quieto_o_subir_a_un_vehiculo_detiene() {
        assertEquals(Action.STOP, LiveStepsPolicy.decide(true, listOf(stillIn)))
        assertEquals(Action.STOP, LiveStepsPolicy.decide(true, listOf(carIn)))
        assertEquals(Action.STOP, LiveStepsPolicy.decide(true, listOf(bikeIn)))
    }

    @Test
    fun dejar_de_caminar_sin_otra_actividad_no_decide() {
        assertEquals(Action.NONE, LiveStepsPolicy.decide(true, listOf(walkOut)))
        assertEquals(Action.NONE, LiveStepsPolicy.decide(true, emptyList()))
    }

    @Test
    fun manda_la_ultima_transicion_decisiva_del_lote() {
        assertEquals(Action.START, LiveStepsPolicy.decide(true, listOf(stillIn, walkIn, walkOut)))
        assertEquals(Action.STOP, LiveStepsPolicy.decide(true, listOf(walkIn, walkOut, stillIn)))
    }

    @Test
    fun apagado_en_ajustes_siempre_detiene() {
        assertEquals(Action.STOP, LiveStepsPolicy.decide(false, listOf(walkIn)))
        assertEquals(Action.STOP, LiveStepsPolicy.decide(false, emptyList()))
    }

    @Test
    fun las_constantes_coinciden_con_play_services() {
        // DetectedActivity y ActivityTransition de Google Play services.
        assertEquals(0, LiveStepsPolicy.IN_VEHICLE)
        assertEquals(1, LiveStepsPolicy.ON_BICYCLE)
        assertEquals(3, LiveStepsPolicy.STILL)
        assertEquals(7, LiveStepsPolicy.WALKING)
        assertEquals(8, LiveStepsPolicy.RUNNING)
        assertEquals(0, LiveStepsPolicy.ENTER)
        assertEquals(1, LiveStepsPolicy.EXIT)
    }
}
