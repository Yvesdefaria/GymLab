// Propósito: garantiza que el refresco de 15 min relanza el servicio en vivo solo si es periódico, la app está exenta de optimización de batería, el widget está activado, hay permiso y sensor, y el servicio no corre ni tiene arranque pendiente.
// Cubre: Cierre pre-push T9 (S9)
package com.gymlab.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// Cierre pre-push T9 (S9): el refresco de 15 min relanza el servicio en vivo solo si
// es periódico, la app está exenta de la optimización de batería, el widget está
// activado, hay permiso y sensor, y el servicio no corre ni tiene un arranque pendiente.
class LiveStepsRelaunchTest {
    private fun should(
        immediate: Boolean = false,
        running: Boolean = false,
        startPending: Boolean = false,
        enabled: Boolean = true,
        hasPermission: Boolean = true,
        hasSensor: Boolean = true,
        ignoring: Boolean = true,
    ): Boolean = WidgetSyncScheduler.shouldRelaunchLiveService(
        immediate = immediate,
        running = running,
        startPending = startPending,
        enabled = enabled,
        hasPermission = hasPermission,
        hasSensor = hasSensor,
        ignoringBatteryOptimizations = ignoring,
    )

    @Test
    fun relanza_con_el_refresco_periodico_exento_activado_y_sin_correr() {
        assertTrue(should())
    }

    @Test
    fun no_relanza_en_el_refresco_inmediato() {
        assertFalse(should(immediate = true))
    }

    @Test
    fun no_relanza_si_el_servicio_ya_corre() {
        assertFalse(should(running = true))
    }

    @Test
    fun no_relanza_si_hay_un_arranque_pendiente() {
        assertFalse(should(startPending = true))
    }

    @Test
    fun no_relanza_si_el_widget_en_vivo_esta_apagado() {
        assertFalse(should(enabled = false))
    }

    @Test
    fun no_relanza_sin_permiso_de_actividad_fisica() {
        assertFalse(should(hasPermission = false))
    }

    @Test
    fun no_relanza_sin_sensor_de_pasos() {
        assertFalse(should(hasSensor = false))
    }

    @Test
    fun no_relanza_sin_exencion_de_bateria() {
        assertFalse(should(ignoring = false))
    }
}
