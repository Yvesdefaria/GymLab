// Propósito: cruza el contrato JSON de plugins con las anotaciones @CapacitorPlugin/@PluginMethod (reflexión) y las constantes de payload de los 4 plugins locales, pineando también GymLabSettings y GymLabHealth.
// Cubre: Fase 160 T7 (S6)
package com.gymlab.app

import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

@Suppress("UNCHECKED_CAST")
class NativePluginsContractTest {
    private val pluginsContract = ContractJson.resource("plugins.json")
    private val plugins = pluginsContract.obj("plugins")
    private val snapshotFields = ContractJson.resource("widget-snapshot.json").obj("fields")

    @Test
    fun contrato_versionado_y_cuatro_plugins_existentes() {
        assertEquals(1L, pluginsContract["version"])
        assertEquals(
            setOf("GymLabWidget", "GymLabLiveSteps", "GymLabSettings", "GymLabHealth"),
            plugins.keys,
        )
    }

    @Test
    fun las_anotaciones_capacitor_coinciden_con_el_nombre_del_contrato() {
        for ((name, rawSpec) in plugins) {
            val spec = rawSpec as Map<String, Any?>
            val clazz = Class.forName(spec.str("androidClass"))
            val annotation = requireNotNull(clazz.getAnnotation(CapacitorPlugin::class.java))
            assertEquals("anotación @CapacitorPlugin de $name", name, annotation.name)
            assertEquals(name, spec.str("capacitorName"))
        }
        // Pin directo de los nombres que antes no cubría ningún test (07b hallazgo 6).
        assertEquals(
            "GymLabSettings",
            requireNotNull(GymLabSettingsPlugin::class.java.getAnnotation(CapacitorPlugin::class.java)).name,
        )
        assertEquals(
            "GymLabHealth",
            requireNotNull(GymLabHealthPlugin::class.java.getAnnotation(CapacitorPlugin::class.java)).name,
        )
    }

    @Test
    fun los_metodos_plugin_method_coinciden_con_el_contrato() {
        for ((name, rawSpec) in plugins) {
            val spec = rawSpec as Map<String, Any?>
            val clazz = Class.forName(spec.str("androidClass"))
            val annotated = clazz.declaredMethods
                .filter { it.isAnnotationPresent(PluginMethod::class.java) }
                .map { it.name }
                .toSet()
            assertEquals("métodos @PluginMethod de $name", spec.obj("methods").keys, annotated)
        }
    }

    @Test
    fun los_campos_de_payload_nativos_coinciden_con_el_contrato() {
        val methodsWithRequest = mapOf(
            "GymLabWidget" to setOf("update"),
            "GymLabLiveSteps" to setOf("setLanguage"),
            "GymLabSettings" to setOf("setTelemetryConsent"),
            "GymLabHealth" to setOf(
                "readHeartRate",
                "readSleep",
                "readRestingHeartRate",
                "readExerciseSessions",
                "getSourceLabels",
            ),
        )
        for ((name, rawSpec) in plugins) {
            val methods = (rawSpec as Map<String, Any?>).obj("methods")
            for ((method, rawMethod) in methods) {
                val requestKeys = (rawMethod as Map<String, Any?>).obj("request").keys
                if (method in methodsWithRequest.getValue(name)) {
                    assertTrue("$name.$method debe declarar request", requestKeys.isNotEmpty())
                } else {
                    assertEquals("$name.$method sin request", emptySet<String>(), requestKeys)
                }
            }
        }

        val widgetUpdateRequest = plugins.obj("GymLabWidget").obj("methods").obj("update").obj("request")
        assertEquals(snapshotFields.keys, widgetUpdateRequest.keys)
        assertEquals(
            snapshotFields.keys,
            setOf(
                GymLabWidgetPlugin.FIELD_STEPS,
                GymLabWidgetPlugin.FIELD_GOAL,
                GymLabWidgetPlugin.FIELD_DATE,
                GymLabWidgetPlugin.FIELD_STRIDE_CM,
            ),
        )

        val liveMethods = plugins.obj("GymLabLiveSteps").obj("methods")
        assertEquals(
            setOf(GymLabLiveStepsPlugin.FIELD_LANG),
            liveMethods.obj("setLanguage").obj("request").keys,
        )
        assertEquals(
            setOf(GymLabLiveStepsPlugin.FIELD_STATE),
            liveMethods.obj("getPermissionState").obj("response").keys,
        )
        val liveStatusFields = setOf(
            GymLabLiveStepsPlugin.FIELD_ENABLED,
            GymLabLiveStepsPlugin.FIELD_PERMISSION,
            GymLabLiveStepsPlugin.FIELD_SENSOR,
            GymLabLiveStepsPlugin.FIELD_RUNNING,
        )
        for (method in listOf("getStatus", "requestPermission", "enable", "disable", "clearData")) {
            assertEquals(liveStatusFields, liveMethods.obj(method).obj("response").keys)
        }

        val settingsMethods = plugins.obj("GymLabSettings").obj("methods")
        assertEquals(
            setOf(GymLabSettingsPlugin.FIELD_ENABLED),
            settingsMethods.obj("setTelemetryConsent").obj("request").keys,
        )
        assertEquals(
            setOf(GymLabSettingsPlugin.FIELD_MANUFACTURER),
            settingsMethods.obj("getManufacturer").obj("response").keys,
        )
        assertEquals(
            setOf(GymLabSettingsPlugin.FIELD_OPENED),
            settingsMethods.obj("openBatterySettings").obj("response").keys,
        )
        assertEquals(
            setOf(GymLabSettingsPlugin.FIELD_IGNORING),
            settingsMethods.obj("isIgnoringBatteryOptimizations").obj("response").keys,
        )

        val healthMethods = plugins.obj("GymLabHealth").obj("methods")
        val healthBackgroundFields = setOf(
            GymLabHealthPlugin.FIELD_GRANTED,
            GymLabHealthPlugin.FIELD_AVAILABLE,
        )
        assertEquals(
            healthBackgroundFields,
            healthMethods.obj("getBackgroundReadStatus").obj("response").keys,
        )
        assertEquals(
            healthBackgroundFields,
            healthMethods.obj("requestBackgroundRead").obj("response").keys,
        )
        assertEquals(
            setOf(GymLabHealthPlugin.FIELD_AVAILABLE, GymLabHealthPlugin.FIELD_HOURS),
            healthMethods.obj("readStepsByHour").obj("response").keys,
        )

        val wearableStatusKeys = setOf(
            GymLabHealthPlugin.FIELD_AVAILABLE,
            GymLabHealthPlugin.FIELD_GRANTED,
        )
        val wearableGrantedKeys = setOf(
            GymLabHealthPlugin.FIELD_HEART_RATE,
            GymLabHealthPlugin.FIELD_SLEEP,
            GymLabHealthPlugin.FIELD_RESTING_HEART_RATE,
            GymLabHealthPlugin.FIELD_EXERCISE,
            GymLabHealthPlugin.FIELD_CALORIES,
        )
        for (method in listOf("getWearableStatus", "requestWearablePermissions")) {
            val response = healthMethods.obj(method).obj("response")
            assertEquals(wearableStatusKeys, response.keys)
            assertEquals(wearableGrantedKeys, response.obj("granted").obj("fields").keys)
        }

        val rangeRequest = setOf(
            GymLabHealthPlugin.FIELD_START_MS,
            GymLabHealthPlugin.FIELD_END_MS,
        )
        for (method in listOf(
            "readHeartRate",
            "readSleep",
            "readRestingHeartRate",
            "readExerciseSessions",
        )) {
            assertEquals(rangeRequest, healthMethods.obj(method).obj("request").keys)
        }

        val heartRateResponse = healthMethods.obj("readHeartRate").obj("response")
        assertEquals(
            setOf(GymLabHealthPlugin.FIELD_GRANTED, GymLabHealthPlugin.FIELD_SAMPLES),
            heartRateResponse.keys,
        )
        assertEquals(
            setOf(
                GymLabHealthPlugin.FIELD_T,
                GymLabHealthPlugin.FIELD_BPM,
                GymLabHealthPlugin.FIELD_SOURCE,
            ),
            heartRateResponse.obj("samples").obj("fields").keys,
        )

        val sleepResponse = healthMethods.obj("readSleep").obj("response")
        assertEquals(
            setOf(GymLabHealthPlugin.FIELD_GRANTED, GymLabHealthPlugin.FIELD_SESSIONS),
            sleepResponse.keys,
        )
        assertEquals(
            setOf(
                GymLabHealthPlugin.FIELD_ID,
                GymLabHealthPlugin.FIELD_START_MS,
                GymLabHealthPlugin.FIELD_END_MS,
                GymLabHealthPlugin.FIELD_ASLEEP_MINUTES,
                GymLabHealthPlugin.FIELD_SOURCE,
            ),
            sleepResponse.obj("sessions").obj("fields").keys,
        )

        val restingResponse = healthMethods.obj("readRestingHeartRate").obj("response")
        assertEquals(
            setOf(GymLabHealthPlugin.FIELD_GRANTED, GymLabHealthPlugin.FIELD_RECORDS),
            restingResponse.keys,
        )
        assertEquals(
            setOf(
                GymLabHealthPlugin.FIELD_T,
                GymLabHealthPlugin.FIELD_BPM,
                GymLabHealthPlugin.FIELD_SOURCE,
            ),
            restingResponse.obj("records").obj("fields").keys,
        )

        val exerciseResponse = healthMethods.obj("readExerciseSessions").obj("response")
        assertEquals(
            setOf(GymLabHealthPlugin.FIELD_GRANTED, GymLabHealthPlugin.FIELD_SESSIONS),
            exerciseResponse.keys,
        )
        assertEquals(
            setOf(
                GymLabHealthPlugin.FIELD_ID,
                GymLabHealthPlugin.FIELD_START_MS,
                GymLabHealthPlugin.FIELD_END_MS,
                GymLabHealthPlugin.FIELD_TYPE,
                GymLabHealthPlugin.FIELD_TITLE,
                GymLabHealthPlugin.FIELD_CALORIES,
                GymLabHealthPlugin.FIELD_SOURCE,
            ),
            exerciseResponse.obj("sessions").obj("fields").keys,
        )

        assertEquals(
            setOf(GymLabHealthPlugin.FIELD_SOURCES),
            healthMethods.obj("getSourceLabels").obj("request").keys,
        )
        assertEquals(
            setOf(GymLabHealthPlugin.FIELD_LABELS),
            healthMethods.obj("getSourceLabels").obj("response").keys,
        )
    }
}
