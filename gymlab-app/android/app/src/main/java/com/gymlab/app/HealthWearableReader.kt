package com.gymlab.app

import android.content.Context
import android.content.pm.PackageManager
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Instant
import kotlin.reflect.KClass

// F161 T3 (S1, S4, S9): lectura nativa de wearables por Health Connect. Cualquier
// origen que escriba en Health Connect sirve; nada depende de marca ni de paquete.
// La lógica pura (permisos, paginación, sueño, tipos y calorías) vive en
// WearableReading para poder probarla en JVM.
internal object HealthWearableReader {
    data class ReadResult<T>(val granted: Boolean, val items: List<T>)

    fun isAvailable(context: Context): Boolean =
        HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE

    suspend fun grantedPermissions(context: Context): Set<String> =
        HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()

    suspend fun readHeartRate(
        context: Context,
        startMs: Long,
        endMs: Long,
    ): ReadResult<WearableHeartRateSample> {
        if (!isAvailable(context)) return ReadResult(false, emptyList())
        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        if (WearablePermissions.HEART_RATE !in granted) return ReadResult(false, emptyList())
        val records = readAllRecords(client, HeartRateRecord::class, startMs, endMs)
        val samples = records.flatMap { record ->
            val source = record.metadata.dataOrigin.packageName
            record.samples.map { sample ->
                WearableHeartRateSample(
                    t = sample.time.toEpochMilli(),
                    bpm = sample.beatsPerMinute,
                    source = source,
                )
            }
        }
        return ReadResult(true, WearableReading.filterHeartRateSamples(samples, startMs, endMs))
    }

    suspend fun readSleep(
        context: Context,
        startMs: Long,
        endMs: Long,
    ): ReadResult<WearableSleepSession> {
        if (!isAvailable(context)) return ReadResult(false, emptyList())
        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        if (WearablePermissions.SLEEP !in granted) return ReadResult(false, emptyList())
        val records = readAllRecords(client, SleepSessionRecord::class, startMs, endMs)
        val sessions = records.map { record ->
            val sessionStart = record.startTime.toEpochMilli()
            val sessionEnd = record.endTime.toEpochMilli()
            val stages = record.stages.map { stage ->
                WearableStage(
                    startMs = stage.startTime.toEpochMilli(),
                    endMs = stage.endTime.toEpochMilli(),
                    stage = stage.stage,
                )
            }
            WearableSleepSession(
                id = record.metadata.id,
                startMs = sessionStart,
                endMs = sessionEnd,
                asleepMinutes = WearableReading.asleepMinutes(sessionStart, sessionEnd, stages),
                source = record.metadata.dataOrigin.packageName,
            )
        }.sortedBy { it.startMs }
        return ReadResult(true, sessions)
    }

    suspend fun readRestingHeartRate(
        context: Context,
        startMs: Long,
        endMs: Long,
    ): ReadResult<WearableRestingHeartRate> {
        if (!isAvailable(context)) return ReadResult(false, emptyList())
        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        if (WearablePermissions.RESTING_HEART_RATE !in granted) {
            return ReadResult(false, emptyList())
        }
        val records = readAllRecords(client, RestingHeartRateRecord::class, startMs, endMs)
        val items = records.map { record ->
            WearableRestingHeartRate(
                t = record.time.toEpochMilli(),
                bpm = record.beatsPerMinute,
                source = record.metadata.dataOrigin.packageName,
            )
        }.sortedBy { it.t }
        return ReadResult(true, items)
    }

    suspend fun readExerciseSessions(
        context: Context,
        startMs: Long,
        endMs: Long,
    ): ReadResult<WearableExerciseSession> {
        if (!isAvailable(context)) return ReadResult(false, emptyList())
        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        if (WearablePermissions.EXERCISE !in granted) return ReadResult(false, emptyList())

        // Calorías: solo si hay permiso de leerlas; si falta, la sesión se devuelve
        // con calories null. Se prefieren total y se cae a activo en la lógica pura.
        val totalCalories = if (WearablePermissions.TOTAL_CALORIES in granted) {
            readAllRecords(client, TotalCaloriesBurnedRecord::class, startMs, endMs).map { record ->
                WearableCaloriesInterval(
                    startMs = record.startTime.toEpochMilli(),
                    endMs = record.endTime.toEpochMilli(),
                    calories = record.energy.inKilocalories,
                    source = record.metadata.dataOrigin.packageName,
                )
            }
        } else {
            emptyList()
        }
        val activeCalories = if (WearablePermissions.ACTIVE_CALORIES in granted) {
            readAllRecords(client, ActiveCaloriesBurnedRecord::class, startMs, endMs).map { record ->
                WearableCaloriesInterval(
                    startMs = record.startTime.toEpochMilli(),
                    endMs = record.endTime.toEpochMilli(),
                    calories = record.energy.inKilocalories,
                    source = record.metadata.dataOrigin.packageName,
                )
            }
        } else {
            emptyList()
        }

        val records = readAllRecords(client, ExerciseSessionRecord::class, startMs, endMs)
        val sessions = records.map { record ->
            val sessionStart = record.startTime.toEpochMilli()
            val sessionEnd = record.endTime.toEpochMilli()
            val source = record.metadata.dataOrigin.packageName
            WearableExerciseSession(
                id = record.metadata.id,
                startMs = sessionStart,
                endMs = sessionEnd,
                type = WearableReading.exerciseType(record.exerciseType),
                title = record.title?.takeIf { it.isNotBlank() },
                calories = WearableReading.caloriesForSession(
                    sessionStartMs = sessionStart,
                    sessionEndMs = sessionEnd,
                    source = source,
                    total = totalCalories,
                    active = activeCalories,
                ),
                source = source,
            )
        }.sortedBy { it.startMs }
        return ReadResult(true, sessions)
    }

    // Etiquetas legibles de los orígenes. Si el paquete no es visible para la app
    // (visibilidad de Android 11+), se devuelve el propio nombre de paquete.
    fun sourceLabels(context: Context, sources: List<String>): Map<String, String> {
        val labels = LinkedHashMap<String, String>()
        val packageManager = context.packageManager
        for (source in sources) {
            if (labels.containsKey(source)) continue
            labels[source] = packageManager.labelOrPackage(source)
        }
        return labels
    }

    private fun PackageManager.labelOrPackage(packageName: String): String = try {
        val info = getApplicationInfo(packageName, 0)
        getApplicationLabel(info).toString().takeIf { it.isNotBlank() } ?: packageName
    } catch (error: PackageManager.NameNotFoundException) {
        packageName
    } catch (error: SecurityException) {
        packageName
    }

    private suspend fun <T : Record> readAllRecords(
        client: HealthConnectClient,
        recordType: KClass<T>,
        startMs: Long,
        endMs: Long,
    ): List<T> {
        val range = TimeRangeFilter.between(
            Instant.ofEpochMilli(startMs),
            Instant.ofEpochMilli(endMs),
        )
        val collector = PageCollector<T>()
        while (!collector.isDone) {
            val response = client.readRecords(
                ReadRecordsRequest(
                    recordType = recordType,
                    timeRangeFilter = range,
                    pageToken = collector.nextToken,
                ),
            )
            collector.accept(Page(response.records, response.pageToken))
        }
        return collector.collected()
    }
}
