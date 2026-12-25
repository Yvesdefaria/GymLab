package com.gymlab.app

import android.content.Context
import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

// Permiso de lectura de salud en background (F84d-followup): Health Connect lo exige
// para que el worker de WorkManager pueda leer pasos con la app cerrada. El plugin de
// salud no lo expone, así que se pide acá con el mismo contrato oficial.
//
// Este plugin NO decide cuándo preguntar: expone estado y pedido. La política (pedir
// una vez, "no volver a preguntar") vive en la web, para que un "cancelar" del sistema
// no deje el permiso inalcanzable para siempre.
@CapacitorPlugin(name = "GymLabHealth")
class GymLabHealthPlugin : Plugin() {
    companion object {
        const val FIELD_GRANTED = "granted"
        const val FIELD_AVAILABLE = "available"
        const val FIELD_HOURS = "hours"
        const val FIELD_SAMPLES = "samples"
        const val FIELD_SESSIONS = "sessions"
        const val FIELD_RECORDS = "records"
        const val FIELD_LABELS = "labels"
        const val FIELD_SOURCES = "sources"
        const val FIELD_START_MS = "startMs"
        const val FIELD_END_MS = "endMs"
        const val FIELD_T = "t"
        const val FIELD_BPM = "bpm"
        const val FIELD_SOURCE = "source"
        const val FIELD_ID = "id"
        const val FIELD_ASLEEP_MINUTES = "asleepMinutes"
        const val FIELD_TYPE = "type"
        const val FIELD_TITLE = "title"
        const val FIELD_CALORIES = "calories"
        const val FIELD_HEART_RATE = "heartRate"
        const val FIELD_SLEEP = "sleep"
        const val FIELD_RESTING_HEART_RATE = "restingHeartRate"
        const val FIELD_EXERCISE = "exercise"
    }

    private lateinit var backgroundLauncher: ActivityResultLauncher<Set<String>>
    private val pendingCall = AtomicReference<PluginCall?>(null)
    private lateinit var wearableLauncher: ActivityResultLauncher<Set<String>>
    private val pendingWearableCall = AtomicReference<PluginCall?>(null)

    override fun load() {
        super.load()
        backgroundLauncher = activity.registerForActivityResult(
            PermissionController.createRequestPermissionResultContract(),
        ) { granted ->
            pendingCall.getAndSet(null)?.resolve(
                result(
                    granted.contains(HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND),
                    available = true,
                ),
            )
        }
        // F161 T3 (S1, S4): launcher aparte para los permisos de wearables; el de
        // background sigue con su propia llamada pendiente para no cruzarse.
        wearableLauncher = activity.registerForActivityResult(
            PermissionController.createRequestPermissionResultContract(),
        ) { granted ->
            finishWearableRequest(granted)
        }
    }

    // Estado sin diálogo: Ajustes lo consulta al montar y al volver del sistema.
    @PluginMethod
    fun getBackgroundReadStatus(call: PluginCall) {
        if (!isAvailable(context)) {
            call.resolve(result(false, available = false))
            return
        }
        CoroutineScope(Dispatchers.IO).launch {
            val granted = grantedPermissions(context)
            withContext(Dispatchers.Main) {
                call.resolve(
                    result(
                        HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND in granted,
                        available = true,
                    ),
                )
            }
        }
    }

    // Pedido explícito: siempre se puede volver a pedir (si ya está concedido, responde
    // al instante sin abrir diálogo).
    @PluginMethod
    fun requestBackgroundRead(call: PluginCall) {
        if (!isAvailable(context)) {
            call.resolve(result(false, available = false))
            return
        }
        CoroutineScope(Dispatchers.IO).launch {
            if (HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND in grantedPermissions(context)) {
                withContext(Dispatchers.Main) { call.resolve(result(true, available = true)) }
                return@launch
            }
            withContext(Dispatchers.Main) {
                // Una sola solicitud a la vez: una llamada previa sin resolver no debe colgarse.
                pendingCall.getAndSet(call)?.resolve(result(false, available = true))
                backgroundLauncher.launch(
                    setOf(HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND),
                )
            }
        }
    }

    // Pasos de hoy por hora (Fase 136.3): el plugin de salud de la web solo agrega por
    // día, así que la agregación horaria se hace acá con la misma fuente y sin doble
    // conteo. `available=false` = sin SDK o sin permiso (el hook no inventa un 0).
    @PluginMethod
    fun readStepsByHour(call: PluginCall) {
        CoroutineScope(Dispatchers.IO).launch {
            val hours = HealthStepsReader.readTodayStepsByHour(context)
            withContext(Dispatchers.Main) {
                val result = JSObject().put(FIELD_AVAILABLE, hours != null)
                if (hours != null) {
                    val array = JSArray()
                    hours.forEach { array.put(it) }
                    result.put(FIELD_HOURS, array)
                }
                call.resolve(result)
            }
        }
    }

    // F161 T3 (S1, S4, S9): contrato nativo de wearables. Nunca rechaza por falta de
    // permiso: responde granted=false con lista vacía; un fallo real de lectura sí
    // rechaza. Todas las lecturas paginan hasta el final.
    @PluginMethod
    fun getWearableStatus(call: PluginCall) {
        runWearableCall(call) {
            if (!HealthWearableReader.isAvailable(context)) {
                return@runWearableCall wearableStatusResult(
                    available = false,
                    granted = WearablePermissions.state(emptySet()),
                )
            }
            val granted = HealthWearableReader.grantedPermissions(context)
            wearableStatusResult(available = true, granted = WearablePermissions.state(granted))
        }
    }

    @PluginMethod
    fun requestWearablePermissions(call: PluginCall) {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                if (!HealthWearableReader.isAvailable(context)) {
                    withContext(Dispatchers.Main) {
                        call.resolve(
                            wearableStatusResult(
                                available = false,
                                granted = WearablePermissions.state(emptySet()),
                            ),
                        )
                    }
                    return@launch
                }
                val granted = HealthWearableReader.grantedPermissions(context)
                val missing = WearablePermissions.missing(granted)
                if (missing.isEmpty()) {
                    withContext(Dispatchers.Main) {
                        call.resolve(
                            wearableStatusResult(
                                available = true,
                                granted = WearablePermissions.state(granted),
                            ),
                        )
                    }
                    return@launch
                }
                withContext(Dispatchers.Main) {
                    // Un solo diálogo a la vez: si ya hay uno en curso, esta llamada
                    // responde el estado actual sin pisar la pendiente (los resultados
                    // de los diálogos no se cruzan).
                    if (pendingWearableCall.get() != null) {
                        call.resolve(
                            wearableStatusResult(
                                available = true,
                                granted = WearablePermissions.state(granted),
                            ),
                        )
                        return@withContext
                    }
                    pendingWearableCall.set(call)
                    try {
                        wearableLauncher.launch(missing)
                    } catch (error: Exception) {
                        pendingWearableCall.compareAndSet(call, null)
                        call.reject(error.message ?: "No se pudo abrir el diálogo de permisos")
                    }
                }
            } catch (error: Exception) {
                withContext(Dispatchers.Main) {
                    call.reject(error.message ?: "No se pudieron consultar los permisos")
                }
            }
        }
    }

    @PluginMethod
    fun readHeartRate(call: PluginCall) {
        val range = callRange(call) ?: return
        runWearableCall(call) {
            val result = HealthWearableReader.readHeartRate(context, range.first, range.second)
            val samples = JSArray()
            for (sample in result.items) {
                samples.put(
                    JSObject()
                        .put(FIELD_T, sample.t)
                        .put(FIELD_BPM, sample.bpm)
                        .put(FIELD_SOURCE, sample.source),
                )
            }
            JSObject().put(FIELD_GRANTED, result.granted).put(FIELD_SAMPLES, samples)
        }
    }

    @PluginMethod
    fun readSleep(call: PluginCall) {
        val range = callRange(call) ?: return
        runWearableCall(call) {
            val result = HealthWearableReader.readSleep(context, range.first, range.second)
            val sessions = JSArray()
            for (session in result.items) {
                sessions.put(
                    JSObject()
                        .put(FIELD_ID, session.id)
                        .put(FIELD_START_MS, session.startMs)
                        .put(FIELD_END_MS, session.endMs)
                        .put(FIELD_ASLEEP_MINUTES, session.asleepMinutes)
                        .put(FIELD_SOURCE, session.source),
                )
            }
            JSObject().put(FIELD_GRANTED, result.granted).put(FIELD_SESSIONS, sessions)
        }
    }

    @PluginMethod
    fun readRestingHeartRate(call: PluginCall) {
        val range = callRange(call) ?: return
        runWearableCall(call) {
            val result = HealthWearableReader.readRestingHeartRate(
                context,
                range.first,
                range.second,
            )
            val records = JSArray()
            for (record in result.items) {
                records.put(
                    JSObject()
                        .put(FIELD_T, record.t)
                        .put(FIELD_BPM, record.bpm)
                        .put(FIELD_SOURCE, record.source),
                )
            }
            JSObject().put(FIELD_GRANTED, result.granted).put(FIELD_RECORDS, records)
        }
    }

    @PluginMethod
    fun readExerciseSessions(call: PluginCall) {
        val range = callRange(call) ?: return
        runWearableCall(call) {
            val result = HealthWearableReader.readExerciseSessions(
                context,
                range.first,
                range.second,
            )
            val sessions = JSArray()
            for (session in result.items) {
                sessions.put(
                    JSObject()
                        .put(FIELD_ID, session.id)
                        .put(FIELD_START_MS, session.startMs)
                        .put(FIELD_END_MS, session.endMs)
                        .put(FIELD_TYPE, session.type)
                        .put(FIELD_TITLE, session.title ?: JSONObject.NULL)
                        .put(FIELD_CALORIES, session.calories ?: JSONObject.NULL)
                        .put(FIELD_SOURCE, session.source),
                )
            }
            JSObject().put(FIELD_GRANTED, result.granted).put(FIELD_SESSIONS, sessions)
        }
    }

    @PluginMethod
    fun getSourceLabels(call: PluginCall) {
        val raw = call.getArray(FIELD_SOURCES)
        if (raw == null) {
            call.reject("$FIELD_SOURCES es requerido")
            return
        }
        val sources = ArrayList<String>()
        for (index in 0 until raw.length()) {
            sources.add(raw.optString(index, ""))
        }
        runWearableCall(call) {
            val labels = HealthWearableReader.sourceLabels(context, sources)
            val labelObject = JSObject()
            for ((source, label) in labels) {
                labelObject.put(source, label)
            }
            JSObject().put(FIELD_LABELS, labelObject)
        }
    }

    private fun runWearableCall(call: PluginCall, block: suspend () -> JSObject) {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val result = block()
                withContext(Dispatchers.Main) { call.resolve(result) }
            } catch (error: Exception) {
                withContext(Dispatchers.Main) {
                    call.reject(error.message ?: "Error de lectura de salud")
                }
            }
        }
    }

    private fun callRange(call: PluginCall): Pair<Long, Long>? {
        val startMs = PluginArguments.nonNegativeLong(call, FIELD_START_MS)
        val endMs = PluginArguments.nonNegativeLong(call, FIELD_END_MS)
        if (startMs == null || endMs == null || endMs <= startMs) {
            call.reject("$FIELD_START_MS y $FIELD_END_MS son requeridos ($FIELD_END_MS > $FIELD_START_MS)")
            return null
        }
        return startMs to endMs
    }

    private fun finishWearableRequest(callbackGranted: Set<String>) {
        val call = pendingWearableCall.getAndSet(null) ?: return
        CoroutineScope(Dispatchers.IO).launch {
            // Cancelar el diálogo no es error: se responde el estado actual real.
            val granted = try {
                HealthWearableReader.grantedPermissions(context)
            } catch (error: Exception) {
                callbackGranted
            }
            withContext(Dispatchers.Main) {
                call.resolve(wearableStatusResult(true, WearablePermissions.state(granted)))
            }
        }
    }

    private fun wearableStatusResult(
        available: Boolean,
        granted: WearablePermissionState,
    ): JSObject = JSObject()
        .put(FIELD_AVAILABLE, available)
        .put(
            FIELD_GRANTED,
            JSObject()
                .put(FIELD_HEART_RATE, granted.heartRate)
                .put(FIELD_SLEEP, granted.sleep)
                .put(FIELD_RESTING_HEART_RATE, granted.restingHeartRate)
                .put(FIELD_EXERCISE, granted.exercise)
                .put(FIELD_CALORIES, granted.calories),
        )

    private fun isAvailable(context: Context): Boolean {
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            return false
        }
        return HealthConnectClient.getOrCreate(context).features.getFeatureStatus(
            HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND,
        ) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE
    }

    private suspend fun grantedPermissions(context: Context): Set<String> = try {
        HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()
    } catch (error: Exception) {
        emptySet()
    }

    private fun result(granted: Boolean, available: Boolean): JSObject =
        JSObject().put(FIELD_GRANTED, granted).put(FIELD_AVAILABLE, available)
}
