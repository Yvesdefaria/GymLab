// Propósito: garantiza que el total del día suma Health Connect más los pasos del sensor posteriores a la referencia, sin contar dos veces y sin bajar dentro del día.
// Cubre: F135.3 (S3)
package com.gymlab.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// F135.3 (S3): el total del día es el de Health Connect más los pasos que el sensor
// contó después de la referencia; nunca cuenta dos veces y nunca baja dentro del día.
class LiveStepsTotalTest {
    private fun pendingOf(referenceMs: Long, samples: List<Pair<Long, Long>>, liveCounter: Long?): Long {
        // hcTotal = 0 y previousShown = null dejan el total igual a los pendientes.
        val result = LiveStepsTotal.dayTotal(0L, referenceMs, samples, liveCounter, null)
        return result.total
    }

    @Test
    fun sin_lectura_de_health_connect_es_provisional_y_no_muestra_el_sensor() {
        val samples = listOf(1000L to 100L, 2000L to 150L)
        val sinAnterior = LiveStepsTotal.dayTotal(null, 2000L, samples, 180L, null)
        assertTrue(sinAnterior.provisional)
        assertEquals(0L, sinAnterior.total)

        val conAnterior = LiveStepsTotal.dayTotal(null, 2000L, samples, 180L, 640L)
        assertTrue(conAnterior.provisional)
        assertEquals(640L, conAnterior.total)
    }

    @Test
    fun solo_suma_los_pasos_posteriores_a_la_referencia() {
        // Los pasos hasta referenceMs ya están en Health Connect: no se suman dos veces.
        val samples = listOf(1000L to 100L, 2000L to 150L, 3000L to 180L, 4000L to 210L)
        val result = LiveStepsTotal.dayTotal(1000L, 2000L, samples, 240L, null)
        assertFalse(result.provisional)
        assertEquals(1090L, result.total)
    }

    @Test
    fun servicio_arrancado_despues_de_la_referencia_usa_la_primera_muestra_como_base() {
        // No hay muestras antes de referenceMs: la primera lectura es la base, no se suma.
        val samples = listOf(2000L to 500L, 3000L to 520L, 4000L to 540L)
        val result = LiveStepsTotal.dayTotal(1000L, 1500L, samples, 560L, null)
        assertEquals(1060L, result.total)
    }

    @Test
    fun referencia_entre_dos_muestras_no_suma_pasos_anteriores_a_la_referencia() {
        // La referencia 1500 cae entre (1000,100) y (2000,130): la base es la primera
        // muestra en o después de la referencia (2000,130); no se suman pasos previos.
        val samples = listOf(1000L to 100L, 2000L to 130L, 3000L to 150L)
        val result = LiveStepsTotal.dayTotal(0L, 1500L, samples, 160L, null)
        assertEquals(30L, result.total)
    }

    @Test
    fun sin_muestra_en_o_despues_de_la_referencia_el_pendiente_es_cero() {
        // Todas las muestras quedaron antes de la referencia: se ancla en el contador
        // vivo y no se adelanta nada (Health Connect ya cubre hasta la referencia).
        val samples = listOf(1000L to 100L, 2000L to 150L)
        assertEquals(0L, pendingOf(3000L, samples, 180L))
        assertEquals(0L, pendingOf(3000L, samples, null))
    }

    @Test
    fun reinicio_a_mitad_de_dia_suma_los_pasos_desde_el_reinicio() {
        // Contador 1200 → 50: reinicio del teléfono; se suma 50 (pasos desde el reinicio).
        val samples = listOf(1000L to 1000L, 2000L to 1200L, 3000L to 50L, 4000L to 80L)
        val result = LiveStepsTotal.dayTotal(1000L, 1000L, samples, 100L, null)
        assertEquals(1300L, result.total)
    }

    @Test
    fun reinicio_en_el_contador_vivo_suma_el_valor_nuevo() {
        val samples = listOf(1000L to 1000L, 2000L to 1200L)
        val result = LiveStepsTotal.dayTotal(1000L, 1000L, samples, 20L, null)
        assertEquals(1220L, result.total)
    }

    @Test
    fun health_connect_tardio_sube_y_mueve_la_referencia_sin_doble_conteo() {
        val samples = listOf(1000L to 1000L, 2000L to 1100L, 3000L to 1200L, 4000L to 1300L)
        // Primera lectura: HC todavía no anotó los pasos del sensor posteriores a 1000.
        val antes = LiveStepsTotal.dayTotal(1000L, 1000L, samples, 1350L, null)
        assertEquals(1350L, antes.total)
        // HC anota en lote hasta 3000: sube hcTotal y mueve la referencia al fin del lote.
        val despues = LiveStepsTotal.dayTotal(1200L, 3000L, samples, 1350L, antes.total)
        assertEquals(1350L, despues.total)
        // El reloj sincroniza pasos viejos: sube hcTotal, la referencia no cambia.
        val conReloj = LiveStepsTotal.dayTotal(1700L, 3000L, samples, 1350L, despues.total)
        assertEquals(1850L, conReloj.total)
    }

    @Test
    fun nunca_baja_dentro_del_dia_si_health_connect_baja_o_se_descarta_un_exceso() {
        val samples = listOf(1000L to 1000L, 2000L to 1100L)
        // HC bajó (relectura conservadora) y el resultado crudo queda debajo de lo mostrado.
        val baja = LiveStepsTotal.dayTotal(800L, 1000L, samples, 1100L, 1500L)
        assertEquals(1500L, baja.total)
        // Se descarta un exceso del detector: crudo 1000 + 0 < 1400 mostrado.
        val exceso = LiveStepsTotal.dayTotal(1000L, 2000L, samples, 1100L, 1400L)
        assertEquals(1400L, exceso.total)
    }

    @Test
    fun sin_muestras_no_hay_pendientes_aunque_haya_contador_vivo() {
        assertEquals(0L, pendingOf(1000L, emptyList(), 500L))
        val result = LiveStepsTotal.dayTotal(1000L, 1000L, emptyList(), 500L, null)
        assertFalse(result.provisional)
        assertEquals(1000L, result.total)
    }

    @Test
    fun las_muestras_de_ayer_antes_de_la_referencia_se_ignoran() {
        // La referencia es el inicio de hoy; la primera muestra en o después es la base,
        // así que no se suman los pasos de ayer ni los previos a esa muestra.
        val inicioHoy = 86_400_000L
        val samples = listOf(
            1000L to 100L,
            2000L to 300L,
            inicioHoy + 500L to 400L,
        )
        val result = LiveStepsTotal.dayTotal(2000L, inicioHoy, samples, 430L, null)
        assertEquals(2030L, result.total)
    }

    @Test
    fun la_medianoche_la_maneja_el_llamador_que_reinicia_previous_shown() {
        // Al cambiar el día el llamador pasa previousShown = null y la nueva referencia;
        // así el total de hoy no arrastra el máximo de ayer. Queda documentado en dayTotal.
        val inicioHoy = 86_400_000L
        val ayer = LiveStepsTotal.dayTotal(5000L, 0L, listOf(0L to 0L, 1000L to 500L), 500L, null)
        assertEquals(5500L, ayer.total)
        val hoy = LiveStepsTotal.dayTotal(10L, inicioHoy, listOf(inicioHoy to 10L), 25L, null)
        assertEquals(25L, hoy.total)
    }

    @Test
    fun el_origen_del_conteo_propio_de_health_connect_es_el_del_telefono() {
        assertTrue(LiveStepsTotal.isStepCounterOrigin("android"))
        assertTrue(LiveStepsTotal.isStepCounterOrigin("com.android.healthconnect.phone.abc123"))
        assertTrue(LiveStepsTotal.isStepCounterOrigin("com.android.healthconnect.phone"))
        assertFalse(LiveStepsTotal.isStepCounterOrigin("com.google.android.apps.fitness"))
        assertFalse(LiveStepsTotal.isStepCounterOrigin("com.android.healthconnect"))
        assertFalse(LiveStepsTotal.isStepCounterOrigin(null))
    }

    @Test
    fun la_referencia_elige_el_fin_del_ultimo_registro_del_telefono_o_inicio_del_dia() {
        val inicio = 1000L
        val ahora = 5000L
        // HC cuenta pasos del teléfono: fin del último registro propio de hoy.
        assertEquals(4000L, LiveStepsTotal.referenceMs(true, inicio, ahora, 4000L))
        // HC cuenta pasos del teléfono pero todavía no anotó ninguno hoy: inicio del día.
        assertEquals(inicio, LiveStepsTotal.referenceMs(true, inicio, ahora, null))
        // Sin conteo propio de HC: la base es la hora de lectura.
        assertEquals(ahora, LiveStepsTotal.referenceMs(false, inicio, ahora, 4000L))
        assertEquals(ahora, LiveStepsTotal.referenceMs(false, inicio, ahora, null))
    }

    // F135.8 (S9): con la pantalla apagada no se registran sensores (hay un hueco de
    // muestras); al encender, la primera muestra posterior al hueco es >= la nueva
    // referencia, así que el ancla no cuenta dos veces los pasos del hueco.
    @Test
    fun hueco_de_muestras_con_pantalla_apagada_no_cuenta_dos_veces() {
        // Antes de apagar (1000, 100); se camina con la pantalla apagada y al encender
        // llega (4500, 180). Health Connect ya anotó hasta 3000.
        val samples = listOf(1000L to 100L, 4500L to 180L)
        // El ancla es la muestra posterior a la referencia (180): solo suma lo contado
        // después de encender (5), nunca el salto 100->180 del hueco.
        assertEquals(1005L, LiveStepsTotal.dayTotal(1000L, 3000L, samples, 185L, null).total)
        // Referencia entre la muestra vieja y la posterior al hueco: tampoco suma los
        // pasos previos a la referencia.
        assertEquals(1010L, LiveStepsTotal.dayTotal(1000L, 2000L, samples, 190L, null).total)
        // Si la referencia de Health Connect quedó después de la primera muestra post
        // hueco, no hay ancla todavía: pendiente 0 (se subcuenta, nunca se duplica).
        assertEquals(1200L, LiveStepsTotal.dayTotal(1200L, 6000L, samples, 190L, null).total)
    }

    @Test
    fun solo_android_14_con_extension_20_o_mas_cuenta_pasos_del_telefono() {
        assertFalse(LiveStepsTotal.countsOnDeviceSteps(33, 30))
        assertFalse(LiveStepsTotal.countsOnDeviceSteps(34, 19))
        assertTrue(LiveStepsTotal.countsOnDeviceSteps(34, 20))
        assertTrue(LiveStepsTotal.countsOnDeviceSteps(37, 22))
    }
}
