// Propósito: fija la máquina de estados de la conexión en vivo: idle/connecting/connected/lost, reintento con espera creciente, pausa/reanudación, stop durante connecting, callbacks tardíos de un GATT viejo ignorados, servicio ausente y permiso revocado.
// Cubre: Fase 161 T8b (S3, S10, S11)
package com.gymlab.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveHeartRateConnectionTest {
    private fun LiveConnectionMachine.firstAttempt(): Long {
        val effects = start(hasDevice = true, canConnect = true)
        return (effects.single() as LiveConnectionEffect.Connect).attempt
    }

    @Test
    fun estado_inicial_es_idle_y_sin_dispositivo_no_intenta_conectar() {
        val machine = LiveConnectionMachine()
        assertEquals(LiveConnectionState.IDLE, machine.state)
        assertEquals("idle", machine.state.wire)
        assertEquals(emptyList<LiveConnectionEffect>(), machine.start(hasDevice = false, canConnect = true))
        assertEquals(LiveConnectionState.IDLE, machine.state)
        assertTrue(machine.started)
        assertFalse(machine.retryScheduled)
    }

    @Test
    fun start_con_dispositivo_pasa_a_connecting_y_start_repetido_es_idempotente() {
        val machine = LiveConnectionMachine()
        val effects = machine.start(hasDevice = true, canConnect = true)
        assertEquals(listOf(LiveConnectionEffect.Connect(1)), effects)
        assertEquals(LiveConnectionState.CONNECTING, machine.state)
        assertEquals(1L, machine.currentAttempt)

        assertEquals(emptyList<LiveConnectionEffect>(), machine.start(hasDevice = true, canConnect = true))
        assertEquals(LiveConnectionState.CONNECTING, machine.state)
        assertEquals(1L, machine.currentAttempt)
    }

    @Test
    fun notificaciones_activas_pasan_a_connected_y_conectado_es_idempotente() {
        val machine = LiveConnectionMachine()
        val attempt = machine.firstAttempt()
        assertEquals(emptyList<LiveConnectionEffect>(), machine.onNotificationsEnabled(attempt))
        assertEquals(LiveConnectionState.CONNECTED, machine.state)

        assertEquals(emptyList<LiveConnectionEffect>(), machine.start(hasDevice = true, canConnect = true))
        assertEquals(LiveConnectionState.CONNECTED, machine.state)
    }

    @Test
    fun stop_durante_connecting_cierra_gatt_e_ignora_callbacks_del_intento_viejo() {
        val machine = LiveConnectionMachine()
        val attempt = machine.firstAttempt()
        val stopEffects = machine.stop()
        assertEquals(LiveConnectionState.IDLE, machine.state)
        assertEquals(listOf(LiveConnectionEffect.CloseGatt(attempt)), stopEffects)
        assertFalse(machine.isCurrentAttempt(attempt))

        // Llegan tarde notificaciones, desconexión y fallo del GATT viejo: no cambian nada.
        assertEquals(emptyList<LiveConnectionEffect>(), machine.onNotificationsEnabled(attempt))
        assertEquals(emptyList<LiveConnectionEffect>(), machine.onDisconnected(attempt))
        assertEquals(emptyList<LiveConnectionEffect>(), machine.onGattFailure(attempt, 133))
        assertEquals(LiveConnectionState.IDLE, machine.state)

        // Un start nuevo usa un intento distinto.
        assertEquals(listOf(LiveConnectionEffect.Connect(2)), machine.start(hasDevice = true, canConnect = true))
        assertEquals(LiveConnectionState.CONNECTING, machine.state)
        assertEquals(2L, machine.currentAttempt)
    }

    @Test
    fun stop_es_idempotente() {
        val machine = LiveConnectionMachine()
        assertEquals(emptyList<LiveConnectionEffect>(), machine.stop())
        assertEquals(LiveConnectionState.IDLE, machine.state)
    }

    @Test
    fun desconexion_tras_conectado_pierde_estado_reintenta_a_1s_y_se_conecta_con_otro_intento() {
        val machine = LiveConnectionMachine()
        val first = machine.firstAttempt()
        machine.onNotificationsEnabled(first)
        assertEquals(LiveConnectionState.CONNECTED, machine.state)

        val drop = machine.onDisconnected(first)
        assertEquals(LiveConnectionState.LOST, machine.state)
        assertEquals(
            listOf(
                LiveConnectionEffect.CloseGatt(first),
                LiveConnectionEffect.ScheduleRetry(1_000L),
            ),
            drop,
        )
        assertTrue(machine.retryScheduled)

        val retry = machine.retryDue(hasDevice = true, canConnect = true)
        assertEquals(listOf(LiveConnectionEffect.Connect(2)), retry)
        assertEquals(LiveConnectionState.CONNECTING, machine.state)
        assertFalse(machine.retryScheduled)

        // Callback del GATT viejo tras el reintento: se ignora.
        assertEquals(emptyList<LiveConnectionEffect>(), machine.onDisconnected(first))
        assertEquals(LiveConnectionState.CONNECTING, machine.state)

        // Si el segundo intento conecta, el backoff se reinicia.
        machine.onNotificationsEnabled(2L)
        assertEquals(
            listOf(LiveConnectionEffect.CloseGatt(2L), LiveConnectionEffect.ScheduleRetry(1_000L)),
            machine.onDisconnected(2L),
        )
    }

    @Test
    fun fallo_133_reintenta_con_espera_creciente_y_tope_de_30s() {
        val machine = LiveConnectionMachine()
        val expectedDelays = listOf(1_000L, 2_000L, 4_000L, 8_000L, 16_000L, 30_000L, 30_000L)
        var attempt = machine.firstAttempt()
        for (delay in expectedDelays) {
            val effects = machine.onGattFailure(attempt, 133)
            assertEquals(LiveConnectionState.LOST, machine.state)
            assertEquals(
                listOf(
                    LiveConnectionEffect.CloseGatt(attempt),
                    LiveConnectionEffect.ScheduleRetry(delay),
                ),
                effects,
            )
            val retryEffects = machine.retryDue(hasDevice = true, canConnect = true)
            val connect = retryEffects.single() as LiveConnectionEffect.Connect
            attempt = connect.attempt
            assertEquals(LiveConnectionState.CONNECTING, machine.state)
        }
    }

    @Test
    fun fallo_que_no_es_133_tambien_reintenta() {
        val machine = LiveConnectionMachine()
        val attempt = machine.firstAttempt()
        assertEquals(
            listOf(
                LiveConnectionEffect.CloseGatt(attempt),
                LiveConnectionEffect.ScheduleRetry(1_000L),
            ),
            machine.onGattFailure(attempt, 8),
        )
        assertEquals(LiveConnectionState.LOST, machine.state)
    }

    @Test
    fun dispositivo_sin_servicio_0x180d_queda_no_heart_rate_y_no_reintenta() {
        val machine = LiveConnectionMachine()
        val attempt = machine.firstAttempt()
        val effects = machine.onServiceMissing(attempt)
        assertEquals(LiveConnectionState.NO_HEART_RATE, machine.state)
        assertEquals("noHeartRate", machine.state.wire)
        assertEquals(listOf(LiveConnectionEffect.CloseGatt(attempt)), effects)
        assertFalse(machine.isCurrentAttempt(attempt))
        assertFalse(machine.retryScheduled)
        assertEquals(emptyList<LiveConnectionEffect>(), machine.retryDue(hasDevice = true, canConnect = true))
        assertEquals(LiveConnectionState.NO_HEART_RATE, machine.state)
        assertEquals(emptyList<LiveConnectionEffect>(), machine.onNotificationsEnabled(attempt))
        assertEquals(emptyList<LiveConnectionEffect>(), machine.onDisconnected(attempt))
        assertEquals(emptyList<LiveConnectionEffect>(), machine.onGattFailure(attempt, 133))
        assertEquals(LiveConnectionState.NO_HEART_RATE, machine.state)
    }

    @Test
    fun no_heart_rate_solo_reintenta_con_un_start_live_nuevo() {
        val machine = LiveConnectionMachine()
        val attempt = machine.firstAttempt()
        machine.onServiceMissing(attempt)
        assertEquals(
            listOf(LiveConnectionEffect.Connect(2)),
            machine.start(hasDevice = true, canConnect = true),
        )
        assertEquals(LiveConnectionState.CONNECTING, machine.state)
        assertEquals(2L, machine.currentAttempt)
    }

    @Test
    fun pausa_y_reanudacion_conservan_no_heart_rate_sin_reconectar() {
        val machine = LiveConnectionMachine()
        val attempt = machine.firstAttempt()
        machine.onServiceMissing(attempt)
        assertEquals(emptyList<LiveConnectionEffect>(), machine.pause())
        assertEquals(LiveConnectionState.NO_HEART_RATE, machine.state)
        assertTrue(machine.paused)
        assertEquals(emptyList<LiveConnectionEffect>(), machine.resume(hasDevice = true, canConnect = true))
        assertEquals(LiveConnectionState.NO_HEART_RATE, machine.state)
        assertFalse(machine.paused)
        assertEquals(listOf(LiveConnectionEffect.Connect(2)), machine.start(hasDevice = true, canConnect = true))
    }

    @Test
    fun stop_limpia_no_heart_rate() {
        val machine = LiveConnectionMachine()
        val attempt = machine.firstAttempt()
        machine.onServiceMissing(attempt)
        assertEquals(emptyList<LiveConnectionEffect>(), machine.stop())
        assertEquals(LiveConnectionState.IDLE, machine.state)
        assertFalse(machine.started)
    }

    @Test
    fun pausa_desconecta_y_al_reanudar_reconecta_sin_reintentos_en_medio() {
        val machine = LiveConnectionMachine()
        val first = machine.firstAttempt()
        machine.onNotificationsEnabled(first)

        val pauseEffects = machine.pause()
        assertEquals(listOf(LiveConnectionEffect.CloseGatt(first)), pauseEffects)
        assertEquals(LiveConnectionState.IDLE, machine.state)
        assertTrue(machine.paused)
        assertFalse(machine.retryScheduled)
        // Reanudar dos veces no duplica el intento.
        val resumeEffects = machine.resume(hasDevice = true, canConnect = true)
        assertEquals(listOf(LiveConnectionEffect.Connect(2)), resumeEffects)
        assertEquals(LiveConnectionState.CONNECTING, machine.state)
        assertFalse(machine.paused)
        assertEquals(emptyList<LiveConnectionEffect>(), machine.resume(hasDevice = true, canConnect = true))
        // Callback del GATT pausado se ignora.
        assertEquals(emptyList<LiveConnectionEffect>(), machine.onNotificationsEnabled(first))
        assertEquals(LiveConnectionState.CONNECTING, machine.state)
    }

    @Test
    fun pausa_cancela_reintento_pendiente_y_resume_vuelve_a_conectar() {
        val machine = LiveConnectionMachine()
        val attempt = machine.firstAttempt()
        machine.onGattFailure(attempt, 133)
        assertTrue(machine.retryScheduled)

        assertEquals(listOf(LiveConnectionEffect.CancelRetry), machine.pause())
        assertEquals(LiveConnectionState.IDLE, machine.state)
        assertFalse(machine.retryScheduled)
        // Un retry vencido mientras está en pausa no hace nada.
        assertEquals(emptyList<LiveConnectionEffect>(), machine.retryDue(hasDevice = true, canConnect = true))
        assertEquals(LiveConnectionState.IDLE, machine.state)

        assertEquals(listOf(LiveConnectionEffect.Connect(2)), machine.resume(hasDevice = true, canConnect = true))
        assertEquals(LiveConnectionState.CONNECTING, machine.state)
    }

    @Test
    fun resume_sin_start_previo_ni_pausa_no_hace_nada() {
        val machine = LiveConnectionMachine()
        assertEquals(emptyList<LiveConnectionEffect>(), machine.resume(hasDevice = true, canConnect = true))
        assertEquals(LiveConnectionState.IDLE, machine.state)
    }

    @Test
    fun start_sin_bluetooth_ni_permiso_queda_lost_con_reintento_sin_duplicar() {
        val machine = LiveConnectionMachine()
        assertEquals(
            listOf(LiveConnectionEffect.ScheduleRetry(1_000L)),
            machine.start(hasDevice = true, canConnect = false),
        )
        assertEquals(LiveConnectionState.LOST, machine.state)
        assertTrue(machine.retryScheduled)
        assertEquals(emptyList<LiveConnectionEffect>(), machine.start(hasDevice = true, canConnect = false))

        // Al vencer el reintento sigue sin poder conectar: espera mayor y sin Connect.
        assertEquals(
            listOf(LiveConnectionEffect.ScheduleRetry(2_000L)),
            machine.retryDue(hasDevice = true, canConnect = false),
        )
        assertEquals(LiveConnectionState.LOST, machine.state)
    }

    @Test
    fun start_con_canConnect_cuando_habia_reintento_conecta_ya_y_cancela_el_timer() {
        val machine = LiveConnectionMachine()
        val attempt = machine.firstAttempt()
        machine.onGattFailure(attempt, 133)
        val effects = machine.start(hasDevice = true, canConnect = true)
        assertEquals(
            listOf(LiveConnectionEffect.CancelRetry, LiveConnectionEffect.Connect(2)),
            effects,
        )
        assertEquals(LiveConnectionState.CONNECTING, machine.state)
        assertFalse(machine.retryScheduled)
    }

    @Test
    fun retry_vencido_sin_start_activo_se_ignora() {
        val machine = LiveConnectionMachine()
        assertEquals(emptyList<LiveConnectionEffect>(), machine.retryDue(hasDevice = true, canConnect = true))
        assertEquals(LiveConnectionState.IDLE, machine.state)
    }

    @Test
    fun stop_reinicia_el_backoff() {
        val machine = LiveConnectionMachine()
        val attempt = machine.firstAttempt()
        machine.onGattFailure(attempt, 133)
        machine.stop()
        val next = machine.firstAttempt()
        assertEquals(
            listOf(
                LiveConnectionEffect.CloseGatt(next),
                LiveConnectionEffect.ScheduleRetry(1_000L),
            ),
            machine.onGattFailure(next, 133),
        )
    }

    @Test
    fun permiso_revocado_deja_lost_sin_crash_y_reintenta_sin_conectar() {
        val machine = LiveConnectionMachine()
        val attempt = machine.firstAttempt()
        machine.onNotificationsEnabled(attempt)
        val effects = machine.onPermissionRevoked()
        assertEquals(LiveConnectionState.LOST, machine.state)
        assertEquals(
            listOf(
                LiveConnectionEffect.CloseGatt(attempt),
                LiveConnectionEffect.ScheduleRetry(1_000L),
            ),
            effects,
        )
        assertEquals(emptyList<LiveConnectionEffect>(), machine.onNotificationsEnabled(attempt))
        assertEquals(
            listOf(LiveConnectionEffect.ScheduleRetry(2_000L)),
            machine.retryDue(hasDevice = true, canConnect = false),
        )
        assertEquals(LiveConnectionState.LOST, machine.state)
    }

    @Test
    fun permiso_revocado_sin_sesion_iniciada_queda_idle() {
        val machine = LiveConnectionMachine()
        assertEquals(emptyList<LiveConnectionEffect>(), machine.onPermissionRevoked())
        assertEquals(LiveConnectionState.IDLE, machine.state)
    }
}
