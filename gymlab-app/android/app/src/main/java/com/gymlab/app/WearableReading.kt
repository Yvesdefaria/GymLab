package com.gymlab.app

import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.SleepSessionRecord
import kotlin.math.roundToInt

// F161 T3 (S1, S4, S9): lógica pura de lectura de wearables, sin Android runtime,
// para poder probarla en JVM. Nada depende de una marca ni de un paquete concreto:
// cualquier origen que escriba en Health Connect sirve.

data class WearablePermissionState(
    val heartRate: Boolean,
    val sleep: Boolean,
    val restingHeartRate: Boolean,
    val exercise: Boolean,
    val calories: Boolean,
)

object WearablePermissions {
    const val HEART_RATE = "android.permission.health.READ_HEART_RATE"
    const val SLEEP = "android.permission.health.READ_SLEEP"
    const val RESTING_HEART_RATE = "android.permission.health.READ_RESTING_HEART_RATE"
    const val EXERCISE = "android.permission.health.READ_EXERCISE"
    const val ACTIVE_CALORIES = "android.permission.health.READ_ACTIVE_CALORIES_BURNED"
    const val TOTAL_CALORIES = "android.permission.health.READ_TOTAL_CALORIES_BURNED"

    val all: Set<String> = setOf(
        HEART_RATE,
        SLEEP,
        RESTING_HEART_RATE,
        EXERCISE,
        ACTIVE_CALORIES,
        TOTAL_CALORIES,
    )

    // Permisos parciales admitidos: cada dato se informa por separado. Calorías
    // vale con total o activo porque activo es el reemplazo cuando falta total.
    fun state(granted: Set<String>): WearablePermissionState = WearablePermissionState(
        heartRate = HEART_RATE in granted,
        sleep = SLEEP in granted,
        restingHeartRate = RESTING_HEART_RATE in granted,
        exercise = EXERCISE in granted,
        calories = TOTAL_CALORIES in granted || ACTIVE_CALORIES in granted,
    )

    // Permisos que faltan para un solo diálogo. Calorías pide ambos solo si no hay
    // ninguno; con uno concedido ya se puede leer (con preferencia por total).
    fun missing(granted: Set<String>): Set<String> {
        val missing = linkedSetOf<String>()
        if (HEART_RATE !in granted) missing.add(HEART_RATE)
        if (SLEEP !in granted) missing.add(SLEEP)
        if (RESTING_HEART_RATE !in granted) missing.add(RESTING_HEART_RATE)
        if (EXERCISE !in granted) missing.add(EXERCISE)
        if (TOTAL_CALORIES !in granted && ACTIVE_CALORIES !in granted) {
            missing.add(TOTAL_CALORIES)
            missing.add(ACTIVE_CALORIES)
        }
        return missing
    }
}

data class Page<T>(val items: List<T>, val nextToken: String?)

// Acumula páginas de readRecords hasta que el token se agota. Un token vacío o
// repetido termina el recorrido para no quedar en un ciclo infinito.
class PageCollector<T> {
    private val all = ArrayList<T>()
    private var token: String? = null
    private var done = false

    val nextToken: String? get() = token
    val isDone: Boolean get() = done

    fun collected(): List<T> = all

    fun accept(page: Page<T>) {
        if (done) return
        all.addAll(page.items)
        val next = page.nextToken?.takeIf { it.isNotBlank() }
        if (next == null || next == token) {
            done = true
            token = null
        } else {
            token = next
        }
    }
}

data class WearableHeartRateSample(val t: Long, val bpm: Long, val source: String)
data class WearableStage(val startMs: Long, val endMs: Long, val stage: Int)
data class WearableRestingHeartRate(val t: Long, val bpm: Long, val source: String)
data class WearableSleepSession(
    val id: String,
    val startMs: Long,
    val endMs: Long,
    val asleepMinutes: Int,
    val source: String,
)
data class WearableExerciseSession(
    val id: String,
    val startMs: Long,
    val endMs: Long,
    val type: String,
    val title: String?,
    val calories: Double?,
    val source: String,
)
data class WearableCaloriesInterval(
    val startMs: Long,
    val endMs: Long,
    val calories: Double,
    val source: String,
)

object WearableReading {
    const val OTHER_EXERCISE_TYPE = "other"

    // Las muestras se filtran por la ventana pedida porque un HeartRateRecord
    // puede abarcar más tiempo que [startMs, endMs]; se ordenan ascendente.
    fun filterHeartRateSamples(
        samples: List<WearableHeartRateSample>,
        startMs: Long,
        endMs: Long,
    ): List<WearableHeartRateSample> =
        samples.filter { it.t in startMs..endMs }.sortedBy { it.t }

    // Minutos de sueño de la sesión. Con fases se descuentan los tramos despierto
    // (despierto, fuera de cama y despierto en cama), recortados a la sesión y
    // unidos para que dos tramos solapados no resten dos veces. Sin fases, la
    // duración completa.
    fun asleepMinutes(startMs: Long, endMs: Long, stages: List<WearableStage>): Int {
        val sessionStart = startMs
        val sessionEnd = endMs
        val totalMs = sessionEnd - sessionStart
        if (totalMs <= 0L) return 0
        if (stages.isEmpty()) return minutes(totalMs)

        val awake = stages
            .asSequence()
            .filter { isAwakeStage(it.stage) }
            .mapNotNull { stage ->
                val from = maxOf(sessionStart, stage.startMs)
                val to = minOf(sessionEnd, stage.endMs)
                if (to > from) from to to else null
            }
            .sortedBy { it.first }
            .toList()
        if (awake.isEmpty()) return minutes(totalMs)

        var awakeMs = 0L
        var unionStart = awake.first().first
        var unionEnd = awake.first().second
        for (index in 1 until awake.size) {
            val (from, to) = awake[index]
            if (from <= unionEnd) {
                if (to > unionEnd) unionEnd = to
            } else {
                awakeMs += unionEnd - unionStart
                unionStart = from
                unionEnd = to
            }
        }
        awakeMs += unionEnd - unionStart
        val asleepMs = (totalMs - awakeMs).coerceAtLeast(0L)
        return minutes(asleepMs)
    }

    private fun isAwakeStage(stage: Int): Boolean = when (stage) {
        SleepSessionRecord.STAGE_TYPE_AWAKE,
        SleepSessionRecord.STAGE_TYPE_OUT_OF_BED,
        SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED,
        -> true
        else -> false
    }

    private fun minutes(ms: Long): Int = (ms.toDouble() / 60_000.0).roundToInt()

    // Cadena estable en minúsculas para la UI y la base: el tipo crudo de Health
    // Connect cambia de nombre entre versiones, el contrato no.
    fun exerciseType(exerciseType: Int): String = when (exerciseType) {
        ExerciseSessionRecord.EXERCISE_TYPE_BADMINTON -> "badminton"
        ExerciseSessionRecord.EXERCISE_TYPE_BASEBALL -> "baseball"
        ExerciseSessionRecord.EXERCISE_TYPE_BASKETBALL -> "basketball"
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING -> "biking"
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "biking_stationary"
        ExerciseSessionRecord.EXERCISE_TYPE_BOOT_CAMP -> "boot_camp"
        ExerciseSessionRecord.EXERCISE_TYPE_BOXING -> "boxing"
        ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS -> "calisthenics"
        ExerciseSessionRecord.EXERCISE_TYPE_CRICKET -> "cricket"
        ExerciseSessionRecord.EXERCISE_TYPE_DANCING -> "dancing"
        ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL -> "elliptical"
        ExerciseSessionRecord.EXERCISE_TYPE_EXERCISE_CLASS -> "exercise_class"
        ExerciseSessionRecord.EXERCISE_TYPE_FENCING -> "fencing"
        ExerciseSessionRecord.EXERCISE_TYPE_FOOTBALL_AMERICAN -> "football_american"
        ExerciseSessionRecord.EXERCISE_TYPE_FOOTBALL_AUSTRALIAN -> "football_australian"
        ExerciseSessionRecord.EXERCISE_TYPE_FRISBEE_DISC -> "frisbee_disc"
        ExerciseSessionRecord.EXERCISE_TYPE_GOLF -> "golf"
        ExerciseSessionRecord.EXERCISE_TYPE_GUIDED_BREATHING -> "guided_breathing"
        ExerciseSessionRecord.EXERCISE_TYPE_GYMNASTICS -> "gymnastics"
        ExerciseSessionRecord.EXERCISE_TYPE_HANDBALL -> "handball"
        ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING ->
            "high_intensity_interval_training"
        ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "hiking"
        ExerciseSessionRecord.EXERCISE_TYPE_ICE_HOCKEY -> "ice_hockey"
        ExerciseSessionRecord.EXERCISE_TYPE_ICE_SKATING -> "ice_skating"
        ExerciseSessionRecord.EXERCISE_TYPE_MARTIAL_ARTS -> "martial_arts"
        ExerciseSessionRecord.EXERCISE_TYPE_PADDLING -> "paddling"
        ExerciseSessionRecord.EXERCISE_TYPE_PARAGLIDING -> "paragliding"
        ExerciseSessionRecord.EXERCISE_TYPE_PILATES -> "pilates"
        ExerciseSessionRecord.EXERCISE_TYPE_RACQUETBALL -> "racquetball"
        ExerciseSessionRecord.EXERCISE_TYPE_ROCK_CLIMBING -> "rock_climbing"
        ExerciseSessionRecord.EXERCISE_TYPE_ROLLER_HOCKEY -> "roller_hockey"
        ExerciseSessionRecord.EXERCISE_TYPE_ROWING -> "rowing"
        ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE -> "rowing_machine"
        ExerciseSessionRecord.EXERCISE_TYPE_RUGBY -> "rugby"
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING -> "running"
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "running_treadmill"
        ExerciseSessionRecord.EXERCISE_TYPE_SAILING -> "sailing"
        ExerciseSessionRecord.EXERCISE_TYPE_SCUBA_DIVING -> "scuba_diving"
        ExerciseSessionRecord.EXERCISE_TYPE_SKATING -> "skating"
        ExerciseSessionRecord.EXERCISE_TYPE_SKIING -> "skiing"
        ExerciseSessionRecord.EXERCISE_TYPE_SNOWBOARDING -> "snowboarding"
        ExerciseSessionRecord.EXERCISE_TYPE_SNOWSHOEING -> "snowshoeing"
        ExerciseSessionRecord.EXERCISE_TYPE_SOCCER -> "soccer"
        ExerciseSessionRecord.EXERCISE_TYPE_SOFTBALL -> "softball"
        ExerciseSessionRecord.EXERCISE_TYPE_SQUASH -> "squash"
        ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING -> "stair_climbing"
        ExerciseSessionRecord.EXERCISE_TYPE_STAIR_CLIMBING_MACHINE -> "stair_climbing_machine"
        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING -> "strength_training"
        ExerciseSessionRecord.EXERCISE_TYPE_STRETCHING -> "stretching"
        ExerciseSessionRecord.EXERCISE_TYPE_SURFING -> "surfing"
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "swimming_open_water"
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL -> "swimming_pool"
        ExerciseSessionRecord.EXERCISE_TYPE_TABLE_TENNIS -> "table_tennis"
        ExerciseSessionRecord.EXERCISE_TYPE_TENNIS -> "tennis"
        ExerciseSessionRecord.EXERCISE_TYPE_VOLLEYBALL -> "volleyball"
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "walking"
        ExerciseSessionRecord.EXERCISE_TYPE_WATER_POLO -> "water_polo"
        ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING -> "weightlifting"
        ExerciseSessionRecord.EXERCISE_TYPE_WHEELCHAIR -> "wheelchair"
        ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "yoga"
        else -> OTHER_EXERCISE_TYPE
    }

    // Calorías de la sesión: solo registros del mismo origen que la sesión, con al
    // menos 50 % de su duración dentro de la sesión (se prorratea lo que sobresale).
    // Si los aceptados cubren menos del 80 % de la sesión, null: un total diario no
    // se reparte. Prefiere total; si no sirve, usa activo con la misma regla.
    fun caloriesForSession(
        sessionStartMs: Long,
        sessionEndMs: Long,
        source: String,
        total: List<WearableCaloriesInterval>,
        active: List<WearableCaloriesInterval>,
    ): Double? {
        val fromTotal = sumOverlapping(total, sessionStartMs, sessionEndMs, source)
        if (fromTotal != null) return fromTotal
        return sumOverlapping(active, sessionStartMs, sessionEndMs, source)
    }

    private data class AcceptedCalories(
        val from: Long,
        val to: Long,
        val ratePerMs: Double,
        val durationMs: Long,
    )

    private fun sumOverlapping(
        records: List<WearableCaloriesInterval>,
        sessionStartMs: Long,
        sessionEndMs: Long,
        source: String,
    ): Double? {
        val sessionMs = sessionEndMs - sessionStartMs
        if (sessionMs <= 0L) return null
        val accepted = records.mapNotNull { record ->
            val duration = record.endMs - record.startMs
            if (record.source != source || record.calories <= 0.0 || duration <= 0L) {
                return@mapNotNull null
            }
            val from = maxOf(record.startMs, sessionStartMs)
            val to = minOf(record.endMs, sessionEndMs)
            val overlap = to - from
            if (overlap <= 0L) return@mapNotNull null
            // Un registro diario u horario lejano a la sesión queda fuera.
            if (overlap * 2 < duration) return@mapNotNull null
            AcceptedCalories(
                from = from,
                to = to,
                ratePerMs = record.calories / duration.toDouble(),
                durationMs = duration,
            )
        }
        if (accepted.isEmpty()) return null
        if (unionLength(accepted) * 5 < sessionMs * 4) return null

        val boundaries = accepted.flatMap { listOf(it.from, it.to) }.distinct().sorted()
        var total = 0.0
        for (index in 0 until boundaries.size - 1) {
            val from = boundaries[index]
            val to = boundaries[index + 1]
            if (to <= from) continue
            val covering = accepted.filter { it.from <= from && it.to >= to }
            if (covering.isEmpty()) continue
            // Tramos solapados (duplicados o reintentos) se cuentan una vez: gana el
            // registro más específico (menor ventana).
            val chosen = covering.minWithOrNull(
                compareBy<AcceptedCalories> { it.durationMs }.thenByDescending { it.ratePerMs },
            ) ?: continue
            total += chosen.ratePerMs * (to - from).toDouble()
        }
        return total.takeIf { it > 0.0 }
    }

    private fun unionLength(records: List<AcceptedCalories>): Long {
        val sorted = records.sortedWith(compareBy({ it.from }, { it.to }))
        var total = 0L
        var currentStart = sorted.first().from
        var currentEnd = sorted.first().to
        for (index in 1 until sorted.size) {
            val item = sorted[index]
            if (item.from <= currentEnd) {
                if (item.to > currentEnd) currentEnd = item.to
            } else {
                total += currentEnd - currentStart
                currentStart = item.from
                currentEnd = item.to
            }
        }
        total += currentEnd - currentStart
        return total
    }
}
