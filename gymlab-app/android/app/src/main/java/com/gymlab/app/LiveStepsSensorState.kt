package com.gymlab.app

// F135.2 (S3, S8): estado del podómetro en vivo. El detector de pasos adelanta el
// número con cada paso detectado (S8) y el contador de hardware lo confirma (más
// preciso, demora <= 10 s). Los pasos detectados sin confirmar se descartan cuando
// llega el contador, así el número converge al total de Health Connect (S3).
// Puro: sin Android, testeado en JVM.
data class LiveStepsSample(val timeMs: Long, val counter: Long)

class LiveStepsSensorState {
    private var counter: Long? = null
    private var pending = 0L
    private val recorded = mutableListOf<LiveStepsSample>()

    // Lecturas (hora, contador) registradas en esta sesión, en orden de llegada.
    val samples: List<LiveStepsSample>
        @Synchronized get() = recorded.toList()

    // Registra una lectura del contador de hardware (cuenta desde el reinicio del
    // teléfono) y descarta los pasos del detector que quedaban pendientes. Un valor
    // igual al último se ignora; uno menor es un reinicio y se guarda como nueva base
    // sin perder lo contado en el día. Devuelve true si guardó la muestra.
    @Synchronized
    fun onCounter(timeMs: Long, value: Long): Boolean {
        val previous = counter
        if (previous != null && value == previous) return false
        counter = value
        pending = 0
        recorded.add(LiveStepsSample(timeMs, value))
        return true
    }

    // Un paso detectado por TYPE_STEP_DETECTOR que el contador todavía no confirmó.
    @Synchronized
    fun onDetector(timeMs: Long) {
        pending += 1
    }

    // Último contador confirmado más los pasos detectados pendientes; null antes de la
    // primera lectura del contador (sin base no se inventa un valor en vivo). En el
    // siguiente evento del contador los pendientes se descartan, así el valor puede
    // bajar hasta el contador confirmado (solo dentro de los pasos aún no confirmados);
    // la guarda monótona del total del día vive en 135.3 (T3).
    @Synchronized
    fun liveCounter(): Long? = counter?.let { it + pending }
}
