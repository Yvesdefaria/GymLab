// Propósito: garantiza que el detector adelanta un paso con la pantalla encendida y el contador lo confirma, con el valor en vivo convergiendo al contador sin superar los pasos aún no confirmados.
// Cubre: F135.2 (S3, S8)
package com.gymlab.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

// F135.2 (S3, S8): el detector adelanta un paso con la pantalla encendida y el
// contador lo confirma; el valor en vivo converge al contador sin superar los pasos
// aún no confirmados.
class LiveStepsSensorStateTest {
    @Test
    fun sin_contador_todavia_no_hay_valor_en_vivo() {
        val state = LiveStepsSensorState()
        assertNull(state.liveCounter())
        state.onDetector(1_000)
        state.onDetector(2_000)
        // Los pasos detectados antes de la primera lectura del contador no inventan base.
        assertNull(state.liveCounter())
        assertTrue(state.samples.isEmpty())
    }

    @Test
    fun el_detector_suma_pasos_sobre_el_ultimo_contador() {
        val state = LiveStepsSensorState()
        state.onCounter(1_000, 100)
        assertEquals(100L, state.liveCounter())
        state.onDetector(1_500)
        assertEquals(101L, state.liveCounter())
        state.onDetector(2_000)
        state.onDetector(2_500)
        assertEquals(103L, state.liveCounter())
        assertEquals(listOf(LiveStepsSample(1_000, 100)), state.samples)
    }

    @Test
    fun el_contador_descarta_los_pendientes_y_el_valor_converge() {
        val state = LiveStepsSensorState()
        state.onCounter(1_000, 100)
        state.onDetector(1_500)
        state.onDetector(2_000)
        state.onDetector(2_500)
        assertEquals(103L, state.liveCounter())
        // El contador confirma solo 102 pasos: los 3 pendientes se descartan y el
        // valor en vivo baja hasta el contador confirmado. La guarda monótona del
        // total del día vive en 135.3 (T3).
        state.onCounter(5_000, 102)
        assertEquals(102L, state.liveCounter())
        assertEquals(listOf(LiveStepsSample(1_000, 100), LiveStepsSample(5_000, 102)), state.samples)
        state.onDetector(5_500)
        assertEquals(103L, state.liveCounter())
    }

    @Test
    fun un_contador_igual_al_ultimo_se_ignora() {
        val state = LiveStepsSensorState()
        state.onCounter(1_000, 100)
        state.onDetector(1_500)
        // Un evento repetido del contador no agrega muestra ni borra el paso pendiente.
        state.onCounter(2_000, 100)
        assertEquals(101L, state.liveCounter())
        assertEquals(listOf(LiveStepsSample(1_000, 100)), state.samples)
    }

    @Test
    fun un_contador_menor_es_un_reinicio_y_se_guarda_como_nueva_base() {
        val state = LiveStepsSensorState()
        state.onCounter(1_000, 5_000)
        state.onDetector(1_500)
        // El teléfono se reinició: el contador de hardware vuelve a empezar.
        state.onCounter(2_000, 12)
        assertEquals(12L, state.liveCounter())
        assertEquals(listOf(LiveStepsSample(1_000, 5_000), LiveStepsSample(2_000, 12)), state.samples)
        state.onDetector(2_500)
        assertEquals(13L, state.liveCounter())
    }
}
