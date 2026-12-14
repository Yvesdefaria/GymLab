package com.gymlab.app

// F135.1 (S4): el widget en vivo cuenta solo mientras el usuario camina. Decide, a
// partir de un lote de transiciones de actividad, si el servicio arranca, se detiene
// o sigue como está. Puro: sin Android ni Play services, testeado en JVM.
object LiveStepsPolicy {
    // Mismos valores que DetectedActivity y ActivityTransition de Play services.
    const val IN_VEHICLE = 0
    const val ON_BICYCLE = 1
    const val STILL = 3
    const val WALKING = 7
    const val RUNNING = 8
    const val ENTER = 0
    const val EXIT = 1

    enum class Action { START, STOP, NONE }

    data class Transition(val activity: Int, val transition: Int)

    // Manda la última transición decisiva del lote. Salir de caminar no decide nada
    // por sí solo: se espera a «quieto» o a un vehículo para detener.
    fun decide(enabled: Boolean, events: List<Transition>): Action {
        if (!enabled) return Action.STOP
        var action = Action.NONE
        for (event in events) {
            if (event.transition != ENTER) continue
            when (event.activity) {
                WALKING, RUNNING -> action = Action.START
                STILL, IN_VEHICLE, ON_BICYCLE -> action = Action.STOP
            }
        }
        return action
    }
}
