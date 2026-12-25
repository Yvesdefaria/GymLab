package com.gymlab.app

// F161 T8b (S3, S10, S11): máquina de estados pura de la conexión de pulso en vivo.
// El plugin traduce sus efectos a llamadas de BluetoothGatt; acá no hay Android.

enum class LiveConnectionState(val wire: String) {
    IDLE("idle"),
    CONNECTING("connecting"),
    CONNECTED("connected"),
    LOST("lost"),
    NO_HEART_RATE("noHeartRate"),
}

sealed class LiveConnectionEffect {
    data class Connect(val attempt: Long) : LiveConnectionEffect()
    data class CloseGatt(val attempt: Long) : LiveConnectionEffect()
    data class ScheduleRetry(val delayMs: Long) : LiveConnectionEffect()
    object CancelRetry : LiveConnectionEffect()
}

// Reglas:
// - idle = detenido o en pausa; connecting = intento en curso; connected = notificaciones
//   activas; lost = iniciado sin conexión y con reintento pendiente.
// - Cada intento tiene un id creciente: los callbacks de un GATT viejo se ignoran.
// - Pausar desconecta y cancela reintentos; reanudar reconecta.
class LiveConnectionMachine {
    companion object {
        val RETRY_DELAYS_MS: LongArray = longArrayOf(1_000L, 2_000L, 4_000L, 8_000L, 16_000L, 30_000L)
    }

    var state: LiveConnectionState = LiveConnectionState.IDLE
        private set
    var started: Boolean = false
        private set
    var paused: Boolean = false
        private set
    var currentAttempt: Long = 0L
        private set
    var retryScheduled: Boolean = false
        private set

    private var nextAttempt = 1L
    private var retryIndex = 0

    fun isCurrentAttempt(attempt: Long): Boolean =
        attempt != 0L && attempt == currentAttempt

    fun start(hasDevice: Boolean, canConnect: Boolean): List<LiveConnectionEffect> {
        started = true
        if (!hasDevice) {
            val effects = mutableListOf<LiveConnectionEffect>()
            closeCurrentInto(effects)
            cancelRetryInto(effects)
            retryIndex = 0
            state = LiveConnectionState.IDLE
            return effects
        }
        if (paused) return emptyList()
        return ensureConnection(canConnect)
    }

    fun stop(): List<LiveConnectionEffect> {
        started = false
        paused = false
        val effects = mutableListOf<LiveConnectionEffect>()
        closeCurrentInto(effects)
        cancelRetryInto(effects)
        retryIndex = 0
        state = LiveConnectionState.IDLE
        return effects
    }

    fun pause(): List<LiveConnectionEffect> {
        if (!started || paused) return emptyList()
        paused = true
        val effects = mutableListOf<LiveConnectionEffect>()
        if (state == LiveConnectionState.NO_HEART_RATE) {
            cancelRetryInto(effects)
            return effects
        }
        closeCurrentInto(effects)
        cancelRetryInto(effects)
        retryIndex = 0
        state = LiveConnectionState.IDLE
        return effects
    }

    fun resume(hasDevice: Boolean, canConnect: Boolean): List<LiveConnectionEffect> {
        if (!started || !paused) return emptyList()
        paused = false
        if (state == LiveConnectionState.NO_HEART_RATE) return emptyList()
        if (!hasDevice) {
            state = LiveConnectionState.IDLE
            return emptyList()
        }
        return ensureConnection(canConnect)
    }

    fun retryDue(hasDevice: Boolean, canConnect: Boolean): List<LiveConnectionEffect> {
        if (!retryScheduled) return emptyList()
        retryScheduled = false
        if (!started || paused) {
            state = LiveConnectionState.IDLE
            return emptyList()
        }
        if (!hasDevice) {
            retryIndex = 0
            state = LiveConnectionState.IDLE
            return emptyList()
        }
        if (!canConnect) {
            state = LiveConnectionState.LOST
            return listOf(scheduleRetryEffect())
        }
        val attempt = nextAttempt++
        currentAttempt = attempt
        state = LiveConnectionState.CONNECTING
        return listOf(LiveConnectionEffect.Connect(attempt))
    }

    fun onNotificationsEnabled(attempt: Long): List<LiveConnectionEffect> {
        if (!isCurrentAttempt(attempt) || state != LiveConnectionState.CONNECTING) {
            return emptyList()
        }
        state = LiveConnectionState.CONNECTED
        retryIndex = 0
        return emptyList()
    }

    // El dispositivo no expone 0x180D (p. ej. tras vincular con showAll): se cierra
    // el GATT y queda noHeartRate. No reintenta hasta un startLive nuevo (o vincular
    // otro dispositivo), así no hay bucle de reconexión.
    fun onServiceMissing(attempt: Long): List<LiveConnectionEffect> {
        if (!isCurrentAttempt(attempt)) return emptyList()
        val effects = mutableListOf<LiveConnectionEffect>()
        closeCurrentInto(effects)
        cancelRetryInto(effects)
        retryIndex = 0
        state = LiveConnectionState.NO_HEART_RATE
        return effects
    }

    fun onDisconnected(attempt: Long): List<LiveConnectionEffect> {
        if (!isCurrentAttempt(attempt)) return emptyList()
        return failCurrent(attempt)
    }

    fun onGattFailure(attempt: Long, status: Int): List<LiveConnectionEffect> {
        if (!isCurrentAttempt(attempt)) return emptyList()
        return failCurrent(attempt)
    }

    // Un SecurityException por permiso revocado no rompe: cierra el GATT, queda lost
    // y el reintento comprueba el permiso antes de volver a conectar.
    fun onPermissionRevoked(): List<LiveConnectionEffect> {
        val effects = mutableListOf<LiveConnectionEffect>()
        closeCurrentInto(effects)
        if (!started || paused) {
            cancelRetryInto(effects)
            state = LiveConnectionState.IDLE
            return effects
        }
        state = LiveConnectionState.LOST
        if (!retryScheduled) effects += scheduleRetryEffect()
        return effects
    }

    private fun ensureConnection(canConnect: Boolean): List<LiveConnectionEffect> {
        if (state == LiveConnectionState.CONNECTED && currentAttempt != 0L) return emptyList()
        if (state == LiveConnectionState.CONNECTING && currentAttempt != 0L) return emptyList()
        val effects = mutableListOf<LiveConnectionEffect>()
        closeCurrentInto(effects)
        if (!canConnect) {
            state = LiveConnectionState.LOST
            if (!retryScheduled) effects += scheduleRetryEffect()
            return effects
        }
        cancelRetryInto(effects)
        val attempt = nextAttempt++
        currentAttempt = attempt
        state = LiveConnectionState.CONNECTING
        effects += LiveConnectionEffect.Connect(attempt)
        return effects
    }

    private fun failCurrent(attempt: Long): List<LiveConnectionEffect> {
        val effects = mutableListOf<LiveConnectionEffect>(LiveConnectionEffect.CloseGatt(attempt))
        currentAttempt = 0L
        state = LiveConnectionState.LOST
        if (started && !paused) effects += scheduleRetryEffect()
        return effects
    }

    private fun closeCurrentInto(effects: MutableList<LiveConnectionEffect>) {
        val attempt = currentAttempt
        if (attempt != 0L) {
            effects += LiveConnectionEffect.CloseGatt(attempt)
            currentAttempt = 0L
        }
    }

    private fun cancelRetryInto(effects: MutableList<LiveConnectionEffect>) {
        if (retryScheduled) {
            effects += LiveConnectionEffect.CancelRetry
            retryScheduled = false
        }
    }

    private fun scheduleRetryEffect(): LiveConnectionEffect.ScheduleRetry {
        val delay = RETRY_DELAYS_MS[retryIndex.coerceAtMost(RETRY_DELAYS_MS.lastIndex)]
        retryIndex = (retryIndex + 1).coerceAtMost(RETRY_DELAYS_MS.lastIndex)
        retryScheduled = true
        return LiveConnectionEffect.ScheduleRetry(delay)
    }
}
