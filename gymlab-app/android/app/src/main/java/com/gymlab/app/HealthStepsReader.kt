package com.gymlab.app

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import android.os.Build
import android.os.ext.SdkExtensions
import android.util.Log
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

// Lectura nativa de pasos para el refresco del widget (F84d-followup). Usa la misma
// agregación que la app (StepsRecord.COUNT_TOTAL) pero sin WebView, así puede correr
// con la app cerrada. Devuelve null cuando no hay datos utilizables (sin SDK, sin
// permiso o sin registros), y el worker lo trata como no-op.
internal object HealthStepsReader {
    private const val TAG = "HealthSteps"

    suspend fun readTodaySteps(context: Context): Int? {
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            return null
        }
        val client = HealthConnectClient.getOrCreate(context)
        // Health Connect exige disponibilidad + un permiso aparte para leer en background.
        // Sin ambos, `aggregate` falla y el worker no puede refrescar el widget.
        if (client.features.getFeatureStatus(
                HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND,
            ) != HealthConnectFeatures.FEATURE_STATUS_AVAILABLE
        ) {
            return null
        }
        val granted = client.permissionController.getGrantedPermissions()
        if (HealthPermission.getReadPermission(StepsRecord::class) !in granted ||
            HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND !in granted
        ) {
            return null
        }

        // Día local: mismo criterio que toLocalDateStr() de la web.
        val zone = ZoneId.systemDefault()
        val start = LocalDate.now(zone).atStartOfDay(zone).toInstant()
        val result = client.aggregate(
            AggregateRequest(
                metrics = setOf(StepsRecord.COUNT_TOTAL),
                timeRangeFilter = TimeRangeFilter.between(start, Instant.now()),
            )
        )
        val total = result[StepsRecord.COUNT_TOTAL] ?: return null
        return total.coerceIn(0L, Int.MAX_VALUE.toLong()).toInt()
    }

    // F135.3 (S3): base del total en vivo. Devuelve el total de pasos de hoy de Health
    // Connect y la referencia temporal para los pendientes del sensor; null si Health
    // Connect no está disponible o falta el permiso de lectura en segundo plano.
    suspend fun readTodayLiveBase(context: Context, nowMs: Long): LiveBase? {
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            return null
        }
        val client = HealthConnectClient.getOrCreate(context)
        if (client.features.getFeatureStatus(
                HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND,
            ) != HealthConnectFeatures.FEATURE_STATUS_AVAILABLE
        ) {
            return null
        }
        val granted = client.permissionController.getGrantedPermissions()
        if (HealthPermission.getReadPermission(StepsRecord::class) !in granted ||
            HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND !in granted
        ) {
            return null
        }

        val zone = ZoneId.systemDefault()
        val now = Instant.ofEpochMilli(nowMs)
        val start = now.atZone(zone).toLocalDate().atStartOfDay(zone).toInstant()
        val startOfDayMs = start.toEpochMilli()
        // Cierre pre-push T12 (S12): los registros se leen desde la ventana activa antes
        // de la medianoche para ver un reloj que escribió a las 23:55 cuando ya es 00:05.
        val recordsStart = Instant.ofEpochMilli(LiveStepsTotal.recordsWindowStartMs(startOfDayMs))
        val extension = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            SdkExtensions.getExtensionVersion(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
        } else {
            0
        }
        val countsOnDevice = LiveStepsTotal.countsOnDeviceSteps(Build.VERSION.SDK_INT, extension)

        // T8 (S8): aggregate y readRecords no son atómicos. Con conteo propio del
        // teléfono se leen los registros antes y después del aggregate; si un registro
        // del teléfono llegó en el medio se reintenta una vez (raceDecision).
        var before = if (countsOnDevice) {
            readRecordEnds(client, countsOnDevice = true, recordsStart, now, startOfDayMs, nowMs)
        } else {
            null
        }
        var attempt = 1
        while (true) {
            val result = client.aggregate(
                AggregateRequest(
                    metrics = setOf(StepsRecord.COUNT_TOTAL),
                    timeRangeFilter = TimeRangeFilter.between(start, now),
                )
            )
            val hcTotal = result[StepsRecord.COUNT_TOTAL] ?: return null
            // También sin conteo propio: los registros dicen si el reloj está activo.
            val after = readRecordEnds(client, countsOnDevice, recordsStart, now, startOfDayMs, nowMs)
            val decision = if (countsOnDevice) {
                LiveStepsTotal.raceDecision(before?.latestPhoneEndMs, after.latestPhoneEndMs, attempt)
            } else {
                LiveStepsTotal.RaceDecision.ACCEPT
            }
            if (decision == LiveStepsTotal.RaceDecision.RETRY) {
                before = after
                attempt += 1
                continue
            }
            val referenceMs = LiveStepsTotal.referenceMs(
                countsOnDevice = countsOnDevice,
                startOfDayMs = startOfDayMs,
                nowMs = nowMs,
                latestDeviceRecordEndMs = after.latestPhoneEndMs,
            )
            return LiveBase(
                hcTotal = hcTotal,
                referenceMs = referenceMs,
                watchActive = LiveStepsTotal.watchActive(after.latestWatchEndMs, nowMs),
            )
        }
    }

    // Cierre pre-push T12 (S12): sin conteo propio del teléfono los registros solo
    // aportan el reloj activo; si la lectura falla se degrada a «sin reloj» y se
    // conserva el aggregate ya leído. Con conteo propio el fallo propaga como antes.
    private suspend fun readRecordEnds(
        client: HealthConnectClient,
        countsOnDevice: Boolean,
        rangeStart: Instant,
        end: Instant,
        startOfDayMs: Long,
        nowMs: Long,
    ): LiveStepsTotal.RecordEnds {
        return try {
            readTodayRecordEnds(client, rangeStart, end, startOfDayMs, nowMs)
        } catch (error: Exception) {
            when (LiveStepsTotal.recordsFailure(countsOnDevice)) {
                LiveStepsTotal.RecordsFailure.PROPAGATE -> throw error
                LiveStepsTotal.RecordsFailure.DEGRADE_TO_NO_WATCH -> {
                    Log.w(TAG, "No se pudieron leer los registros de pasos; sigo sin datos de reloj", error)
                    LiveStepsTotal.RecordEnds(null, null)
                }
            }
        }
    }

    // Fin del último registro del teléfono de hoy y del último del reloj dentro de la
    // ventana activa. Los registros se leen desde la ventana antes de la medianoche para
    // que un reloj que escribió a las 23:55 siga visible a las 00:05.
    private suspend fun readTodayRecordEnds(
        client: HealthConnectClient,
        rangeStart: Instant,
        end: Instant,
        startOfDayMs: Long,
        nowMs: Long,
    ): LiveStepsTotal.RecordEnds {
        var pageToken: String? = null
        var ends = LiveStepsTotal.RecordEnds(null, null)
        do {
            val response = client.readRecords(
                ReadRecordsRequest(
                    recordType = StepsRecord::class,
                    timeRangeFilter = TimeRangeFilter.between(rangeStart, end),
                    pageToken = pageToken,
                )
            )
            for (record in response.records) {
                ends = LiveStepsTotal.foldRecordEnds(
                    current = ends,
                    originIsPhone = LiveStepsTotal.isStepCounterOrigin(record.metadata.dataOrigin.packageName),
                    isWatch = record.metadata.device?.type == Device.TYPE_WATCH,
                    startMs = record.startTime.toEpochMilli(),
                    endMs = record.endTime.toEpochMilli(),
                    count = record.count,
                    startOfDayMs = startOfDayMs,
                    nowMs = nowMs,
                )
            }
            pageToken = response.pageToken?.takeIf { it.isNotEmpty() }
        } while (pageToken != null)
        return ends
    }

    // Pasos de hoy por hora para el gráfico de /pasos (Fase 136.3). El plugin de salud
    // de la web solo agrega por día, así que la agregación horaria se hace acá con la
    // misma fuente (StepsRecord.COUNT_TOTAL, sin doble conteo entre orígenes).
    // Devuelve 24 slots (los buckets sin datos quedan en 0); null si no hay SDK o
    // permiso de lectura — el hook lo trata como "no disponible" y no miente con un 0.
    suspend fun readTodayStepsByHour(context: Context): IntArray? {
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            return null
        }
        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        if (HealthPermission.getReadPermission(StepsRecord::class) !in granted) {
            return null
        }

        val zone = ZoneId.systemDefault()
        val start = LocalDate.now(zone).atStartOfDay(zone).toInstant()
        // Health Connect no permite cortes horarios en aggregateGroupByPeriod (mínimo un
        // día), así que se leen los registros del día y se agrupan por hora local.
        // Cada registro va a la hora de su inicio: los pasos se escriben en tramos cortos.
        val records = client.readRecords(
            ReadRecordsRequest(
                recordType = StepsRecord::class,
                timeRangeFilter = TimeRangeFilter.between(start, Instant.now()),
            )
        ).records

        val hours = IntArray(24)
        for (record in records) {
            if (record.count <= 0) continue
            val hour = record.startTime.atZone(zone).hour
            hours[hour] = (hours[hour] + record.count).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
        }
        return hours
    }
}
