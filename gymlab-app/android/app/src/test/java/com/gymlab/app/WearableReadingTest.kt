// Propósito: fija la lógica pura de lectura de wearables: permisos parciales, paginación completa, resta de sueño despierto con solapes y fuera de rango, tipos de entreno estables, filtro de pulso por ventana y calorías del mismo origen sin inventar 0.
// Cubre: Fase 161 T3 (S1, S4, S9)
package com.gymlab.app

import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WearableReadingTest {
    private fun minutes(value: Long): Long = value * 60_000L

    @Test
    fun permisos_parciales_mapean_cada_dato() {
        val none = WearablePermissions.state(emptySet())
        assertFalse(none.heartRate)
        assertFalse(none.sleep)
        assertFalse(none.restingHeartRate)
        assertFalse(none.exercise)
        assertFalse(none.calories)

        val all = WearablePermissions.state(WearablePermissions.all)
        assertTrue(all.heartRate)
        assertTrue(all.sleep)
        assertTrue(all.restingHeartRate)
        assertTrue(all.exercise)
        assertTrue(all.calories)

        assertTrue(WearablePermissions.state(setOf(WearablePermissions.TOTAL_CALORIES)).calories)
        assertTrue(WearablePermissions.state(setOf(WearablePermissions.ACTIVE_CALORIES)).calories)
        assertFalse(WearablePermissions.state(setOf(WearablePermissions.HEART_RATE)).sleep)
    }

    @Test
    fun permisos_constantes_coinciden_con_health_connect() {
        assertEquals(
            HealthPermission.getReadPermission(HeartRateRecord::class),
            WearablePermissions.HEART_RATE,
        )
        assertEquals(
            HealthPermission.getReadPermission(SleepSessionRecord::class),
            WearablePermissions.SLEEP,
        )
        assertEquals(
            HealthPermission.getReadPermission(RestingHeartRateRecord::class),
            WearablePermissions.RESTING_HEART_RATE,
        )
        assertEquals(
            HealthPermission.getReadPermission(ExerciseSessionRecord::class),
            WearablePermissions.EXERCISE,
        )
        assertEquals(
            HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
            WearablePermissions.ACTIVE_CALORIES,
        )
        assertEquals(
            HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class),
            WearablePermissions.TOTAL_CALORIES,
        )
    }

    @Test
    fun permisos_faltantes_pide_todo_lo_ausente_en_un_solo_grupo() {
        assertEquals(WearablePermissions.all, WearablePermissions.missing(emptySet()))
        assertEquals(
            emptySet<String>(),
            WearablePermissions.missing(
                setOf(
                    WearablePermissions.HEART_RATE,
                    WearablePermissions.SLEEP,
                    WearablePermissions.RESTING_HEART_RATE,
                    WearablePermissions.EXERCISE,
                    WearablePermissions.TOTAL_CALORIES,
                ),
            ),
        )
        // Con activo alcanza para calorías: no se vuelve a pedir total ni activo.
        assertEquals(
            setOf(WearablePermissions.HEART_RATE, WearablePermissions.SLEEP),
            WearablePermissions.missing(
                setOf(
                    WearablePermissions.RESTING_HEART_RATE,
                    WearablePermissions.EXERCISE,
                    WearablePermissions.ACTIVE_CALORIES,
                ),
            ),
        )
        // Sin ningún permiso de calorías se piden los dos para poder preferir total.
        assertEquals(
            setOf(WearablePermissions.TOTAL_CALORIES, WearablePermissions.ACTIVE_CALORIES),
            WearablePermissions.missing(
                setOf(
                    WearablePermissions.HEART_RATE,
                    WearablePermissions.SLEEP,
                    WearablePermissions.RESTING_HEART_RATE,
                    WearablePermissions.EXERCISE,
                ),
            ),
        )
    }

    @Test
    fun paginas_se_acumulan_hasta_agotar_token() {
        val collector = PageCollector<String>()
        assertFalse(collector.isDone)
        assertNull(collector.nextToken)

        val visited = mutableListOf<String?>()
        while (!collector.isDone) {
            val token = collector.nextToken
            visited.add(token)
            val page = when (token) {
                null -> Page(listOf("a", "b"), "p2")
                "p2" -> Page(listOf("c"), "p3")
                "p3" -> Page(listOf("d"), null)
                else -> error("token inesperado: $token")
            }
            collector.accept(page)
        }

        assertEquals(listOf(null, "p2", "p3"), visited)
        assertEquals(listOf("a", "b", "c", "d"), collector.collected())
    }

    @Test
    fun token_vacio_termina_y_token_repetido_no_cicla() {
        val blank = PageCollector<Int>()
        blank.accept(Page(listOf(1), ""))
        assertTrue(blank.isDone)
        assertEquals(listOf(1), blank.collected())

        val loop = PageCollector<Int>()
        loop.accept(Page(listOf(1), "same"))
        assertFalse(loop.isDone)
        assertEquals("same", loop.nextToken)
        loop.accept(Page(listOf(2), "same"))
        assertTrue(loop.isDone)
        assertEquals(listOf(1, 2), loop.collected())
    }

    @Test
    fun sin_fases_el_sueno_es_la_duracion_completa() {
        val start = 1_000_000L
        val end = start + minutes(480)
        assertEquals(480, WearableReading.asleepMinutes(start, end, emptyList()))
        assertEquals(0, WearableReading.asleepMinutes(start, start, emptyList()))
        assertEquals(0, WearableReading.asleepMinutes(end, start, emptyList()))
    }

    @Test
    fun descuenta_tramos_despierto_y_no_las_fases_de_sueno() {
        val stages = listOf(
            WearableStage(minutes(60), minutes(90), SleepSessionRecord.STAGE_TYPE_AWAKE),
            WearableStage(minutes(120), minutes(150), SleepSessionRecord.STAGE_TYPE_OUT_OF_BED),
            WearableStage(minutes(180), minutes(210), SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED),
            WearableStage(minutes(240), minutes(330), SleepSessionRecord.STAGE_TYPE_DEEP),
            WearableStage(minutes(330), minutes(360), SleepSessionRecord.STAGE_TYPE_LIGHT),
        )
        // 600 min de sesión menos 90 min despierto = 510 min de sueño.
        assertEquals(510, WearableReading.asleepMinutes(0L, minutes(600), stages))
    }

    @Test
    fun tramos_despiertos_solapados_no_restan_dos_veces() {
        val stages = listOf(
            WearableStage(minutes(0), minutes(25), SleepSessionRecord.STAGE_TYPE_AWAKE),
            WearableStage(minutes(5), minutes(20), SleepSessionRecord.STAGE_TYPE_AWAKE),
            WearableStage(minutes(10), minutes(30), SleepSessionRecord.STAGE_TYPE_OUT_OF_BED),
        )
        // Unión 0..30 = 30 min; la sesión dura 120 min.
        assertEquals(90, WearableReading.asleepMinutes(0L, minutes(120), stages))
    }

    @Test
    fun tramos_despiertos_fuera_de_la_sesion_se_recortan_al_rango() {
        val stages = listOf(
            WearableStage(minutes(-30), minutes(10), SleepSessionRecord.STAGE_TYPE_AWAKE),
            WearableStage(minutes(110), minutes(150), SleepSessionRecord.STAGE_TYPE_AWAKE),
            WearableStage(minutes(200), minutes(220), SleepSessionRecord.STAGE_TYPE_AWAKE),
        )
        // Recortado: 0..10 (10) + 110..120 (10) = 20; el tramo 200..220 queda fuera.
        assertEquals(100, WearableReading.asleepMinutes(0L, minutes(120), stages))
    }

    @Test
    fun tipos_de_entreno_son_cadenas_estables_en_minusculas() {
        assertEquals(
            "walking",
            WearableReading.exerciseType(ExerciseSessionRecord.EXERCISE_TYPE_WALKING),
        )
        assertEquals(
            "running",
            WearableReading.exerciseType(ExerciseSessionRecord.EXERCISE_TYPE_RUNNING),
        )
        assertEquals(
            "strength_training",
            WearableReading.exerciseType(ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING),
        )
        assertEquals(
            "biking_stationary",
            WearableReading.exerciseType(ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY),
        )
        assertEquals(
            "high_intensity_interval_training",
            WearableReading.exerciseType(
                ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING,
            ),
        )
        assertEquals(
            "other",
            WearableReading.exerciseType(ExerciseSessionRecord.EXERCISE_TYPE_OTHER_WORKOUT),
        )
        assertEquals("other", WearableReading.exerciseType(9_999))
    }

    @Test
    fun pulso_filtra_fuera_de_la_ventana_y_ordena_ascendente() {
        val samples = listOf(
            WearableHeartRateSample(999, 60, "com.a"),
            WearableHeartRateSample(3_000, 80, "com.b"),
            WearableHeartRateSample(2_000, 75, "com.b"),
            WearableHeartRateSample(1_000, 70, "com.a"),
            WearableHeartRateSample(1_500, 72, "com.a"),
        )
        val filtered = WearableReading.filterHeartRateSamples(samples, 1_000, 2_000)
        assertEquals(listOf(1_000L, 1_500L, 2_000L), filtered.map { it.t })
        assertEquals(listOf(70L, 72L, 75L), filtered.map { it.bpm })
        assertEquals(listOf("com.a", "com.a", "com.b"), filtered.map { it.source })
    }

    @Test
    fun calorias_prefieren_total_mismo_origen_y_sino_activo() {
        val total = listOf(
            WearableCaloriesInterval(0, 1_000, 300.0, "com.watch"),
            WearableCaloriesInterval(0, 1_000, 999.0, "com.other"),
            WearableCaloriesInterval(5_000, 6_000, 50.0, "com.watch"),
        )
        val active = listOf(WearableCaloriesInterval(0, 1_000, 200.0, "com.watch"))
        assertEquals(
            300.0,
            WearableReading.caloriesForSession(0, 1_000, "com.watch", total, active)!!,
            0.0001,
        )
        assertEquals(
            200.0,
            WearableReading.caloriesForSession(0, 1_000, "com.watch", emptyList(), active)!!,
            0.0001,
        )
        val otherTotal = listOf(WearableCaloriesInterval(0, 1_000, 500.0, "com.other"))
        assertEquals(
            200.0,
            WearableReading.caloriesForSession(0, 1_000, "com.watch", otherTotal, active)!!,
            0.0001,
        )
    }

    @Test
    fun calorias_sin_dato_o_en_cero_son_null_nunca_cero() {
        assertNull(
            WearableReading.caloriesForSession(0, 1_000, "com.watch", emptyList(), emptyList()),
        )
        val zero = listOf(WearableCaloriesInterval(0, 1_000, 0.0, "com.watch"))
        assertNull(
            WearableReading.caloriesForSession(0, 1_000, "com.watch", zero, emptyList()),
        )
        val otherOnly = listOf(WearableCaloriesInterval(0, 1_000, 100.0, "com.other"))
        assertNull(
            WearableReading.caloriesForSession(0, 1_000, "com.watch", otherOnly, emptyList()),
        )
    }

    @Test
    fun calorias_suman_varios_tramos_del_mismo_origen_dentro_de_la_sesion() {
        val total = listOf(
            WearableCaloriesInterval(0, 500, 100.0, "com.watch"),
            WearableCaloriesInterval(500, 1_000, 150.0, "com.watch"),
        )
        assertEquals(
            250.0,
            WearableReading.caloriesForSession(0, 1_000, "com.watch", total, emptyList())!!,
            0.0001,
        )
    }

    @Test
    fun calorias_rechazan_registro_diario_y_no_reparten_el_total() {
        val day = WearableCaloriesInterval(0, minutes(1440), 2400.0, "com.watch")
        val sessionStart = minutes(600)
        val sessionEnd = minutes(630)
        assertNull(
            WearableReading.caloriesForSession(
                sessionStart,
                sessionEnd,
                "com.watch",
                listOf(day),
                emptyList(),
            ),
        )
    }

    @Test
    fun calorias_registros_por_minuto_dentro_de_la_sesion_suman() {
        val sessionStart = minutes(600)
        val sessionEnd = minutes(630)
        val total = (0 until 30).map { index ->
            WearableCaloriesInterval(
                sessionStart + minutes(index.toLong()),
                sessionStart + minutes(index + 1L),
                1.0,
                "com.watch",
            )
        }
        assertEquals(
            30.0,
            WearableReading.caloriesForSession(
                sessionStart,
                sessionEnd,
                "com.watch",
                total,
                emptyList(),
            )!!,
            0.0001,
        )
    }

    @Test
    fun calorias_registro_que_sobresale_se_prorratea() {
        val sessionStart = minutes(600)
        val sessionEnd = minutes(645)
        val hourly = listOf(
            WearableCaloriesInterval(minutes(600), minutes(660), 100.0, "com.watch"),
        )
        assertEquals(
            75.0,
            WearableReading.caloriesForSession(
                sessionStart,
                sessionEnd,
                "com.watch",
                hourly,
                emptyList(),
            )!!,
            0.0001,
        )
    }

    @Test
    fun calorias_cobertura_menor_al_ochenta_por_ciento_es_null() {
        val sessionStart = minutes(600)
        val sessionEnd = minutes(645)
        val partial = listOf(
            WearableCaloriesInterval(minutes(600), minutes(630), 90.0, "com.watch"),
        )
        assertNull(
            WearableReading.caloriesForSession(
                sessionStart,
                sessionEnd,
                "com.watch",
                partial,
                emptyList(),
            ),
        )
    }

    @Test
    fun calorias_registros_solapados_duplicados_no_suman_dos_veces() {
        val sessionStart = minutes(600)
        val sessionEnd = minutes(660)
        val duplicate = WearableCaloriesInterval(sessionStart, sessionEnd, 100.0, "com.watch")
        assertEquals(
            100.0,
            WearableReading.caloriesForSession(
                sessionStart,
                sessionEnd,
                "com.watch",
                listOf(duplicate, duplicate.copy()),
                emptyList(),
            )!!,
            0.0001,
        )
    }

    @Test
    fun calorias_total_rechazado_cae_a_activo_con_la_misma_regla() {
        val sessionStart = minutes(600)
        val sessionEnd = minutes(630)
        val daily = listOf(
            WearableCaloriesInterval(0, minutes(1440), 2400.0, "com.watch"),
        )
        val active = (0 until 30).map { index ->
            WearableCaloriesInterval(
                sessionStart + minutes(index.toLong()),
                sessionStart + minutes(index + 1L),
                2.0,
                "com.watch",
            )
        }
        assertEquals(
            60.0,
            WearableReading.caloriesForSession(
                sessionStart,
                sessionEnd,
                "com.watch",
                daily,
                active,
            )!!,
            0.0001,
        )
    }

    @Test
    fun calorias_ignoran_origenes_distintos() {
        val sessionStart = minutes(600)
        val sessionEnd = minutes(660)
        val other = listOf(
            WearableCaloriesInterval(sessionStart, sessionEnd, 100.0, "com.other"),
        )
        assertNull(
            WearableReading.caloriesForSession(
                sessionStart,
                sessionEnd,
                "com.watch",
                other,
                other,
            ),
        )
    }
}
