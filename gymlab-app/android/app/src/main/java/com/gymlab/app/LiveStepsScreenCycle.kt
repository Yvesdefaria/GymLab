package com.gymlab.app

// Cierre pre-push T1 (S1): ciclo de pantalla del servicio en vivo como decisión pura.
// Sin imports de Android, testeado en JVM. LiveStepsService ejecuta las acciones en
// el orden devuelto; si REGISTER_SENSORS falla, el servicio ya se detuvo y corta ahí.
object LiveStepsScreenCycle {
    enum class Action {
        // Olvida los pasos del sensor contados desde la última lectura de la base.
        CLEAR_NEW_STEPS,
        REGISTER_SENSORS,
        RENDER_NOW,
        REFRESH_BASE,
        STOP_RENDER,
        STOP_SENSORS,
        // Olvida la hora de la última lectura de la base, los pasos nuevos y la
        // relectura pendiente: al volver a encender se lee la base al instante.
        RESET_BASE_TIMERS,
        PERSIST_SAMPLES,
        // T8 (S8): alarma de medianoche solo con la pantalla encendida.
        ARM_MIDNIGHT,
        CANCEL_MIDNIGHT,
    }

    private val ON = listOf(Action.CLEAR_NEW_STEPS, Action.REGISTER_SENSORS, Action.RENDER_NOW, Action.REFRESH_BASE, Action.ARM_MIDNIGHT)
    private val OFF = listOf(Action.STOP_RENDER, Action.CANCEL_MIDNIGHT, Action.STOP_SENSORS, Action.RESET_BASE_TIMERS, Action.PERSIST_SAMPLES)

    // F135.4/135.8 (S8, S9): encendida se registran los sensores, se dibuja y se lee la
    // base al instante; apagada se corta todo y se vuelcan las muestras una sola vez.
    // Sin servicio corriendo solo cambia el estado de pantalla (lo guarda el servicio).
    fun onScreenChanged(running: Boolean, on: Boolean): List<Action> = when {
        !running -> emptyList()
        on -> ON
        else -> OFF
    }

    // Un arranque repetido con el servicio corriendo solo ajusta si la pantalla cambió
    // y el receptor no lo vio.
    fun repeatedStartChangesScreen(wasScreenOn: Boolean, screenOn: Boolean): Boolean = wasScreenOn != screenOn

    // El render detecta un SCREEN_OFF perdido: el servicio cree la pantalla encendida
    // pero el sistema ya no está interactivo.
    fun missedScreenOff(screenOn: Boolean, interactive: Boolean): Boolean = screenOn && !interactive
}
