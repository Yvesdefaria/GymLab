// Propósito: Argumentos numéricos de plugins leídos desde PluginCall/JSObject reales parseados de JSON: aceptan Integer/Long/Double entero (valores chicos y epoch ms), rechazan ausente, negativo y no numérico.
// Cubre: Fase 161 T8c (S10, S11)
package com.gymlab.app

import com.getcapacitor.JSObject
import com.getcapacitor.PluginCall
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class NumericArgumentsTest {
    // org.json no está en el runtime de tests JVM (android.jar es stub). Este JSObject
    // real sobreescribe opt() con un JSON parseado con la misma tipificación que
    // org.json: enteros cortos -> Integer, grandes -> Long, decimales -> Double.
    private class JsonJsObject(json: String) : JSObject() {
        private val values: Map<String, Any?> = parseFlatJson(json)

        override fun opt(name: String?): Any? = if (name != null && values.containsKey(name)) values[name] else null
    }

    private fun call(plugin: String, method: String, json: String): PluginCall =
        PluginCall(null, plugin, "callback-1", method, JsonJsObject(json))

    @Test
    fun helper_acepta_enteros_cortos_largos_y_doubles_enteros() {
        assertEquals(0L, NumericArguments.nonNegativeLong(0))
        assertEquals(7L, NumericArguments.nonNegativeLong(7))
        assertEquals(3_000_000_000L, NumericArguments.nonNegativeLong(3_000_000_000L))
        assertEquals(5L, NumericArguments.nonNegativeLong(5.0))
        assertEquals(70.5, NumericArguments.nonNegativeDouble(70.5)!!, 0.0)
        assertEquals(70.0, NumericArguments.nonNegativeDouble(70)!!, 0.0)
        assertEquals(70.0, NumericArguments.nonNegativeDouble(70L)!!, 0.0)
    }

    @Test
    fun helper_rechaza_ausente_negativo_no_numerico_y_fraccionario() {
        assertNull(NumericArguments.nonNegativeLong(null))
        assertNull(NumericArguments.nonNegativeLong(-1))
        assertNull(NumericArguments.nonNegativeLong(-0.5))
        assertNull(NumericArguments.nonNegativeLong(5.5))
        assertNull(NumericArguments.nonNegativeLong("5"))
        assertNull(NumericArguments.nonNegativeLong(true))
        assertNull(NumericArguments.nonNegativeLong(Double.NaN))
        assertNull(NumericArguments.nonNegativeLong(Double.POSITIVE_INFINITY))
        assertNull(NumericArguments.nonNegativeInt(-1))
        assertNull(NumericArguments.nonNegativeInt(3_000_000_000L))
        assertNull(NumericArguments.nonNegativeDouble(-1))
        assertNull(NumericArguments.nonNegativeDouble("70"))
        assertNull(NumericArguments.nonNegativeDouble(Double.NaN))
    }

    @Test
    fun readLive_lee_afterSeq_de_un_json_real_con_enteros_cortos_y_grandes() {
        val small = call("GymLabHeartRate", "readLive", """{"afterSeq":0}""")
        // PluginCall.getLong es el bug original: rechaza el Integer que produce JSON.
        assertNull(small.getLong("afterSeq"))
        assertEquals(0L, PluginArguments.nonNegativeLong(small, "afterSeq"))

        val medium = call("GymLabHeartRate", "readLive", """{"afterSeq":7}""")
        assertEquals(7L, PluginArguments.nonNegativeLong(medium, "afterSeq"))

        val large = call("GymLabHeartRate", "readLive", """{"afterSeq":3000000000}""")
        assertEquals(3_000_000_000L, PluginArguments.nonNegativeLong(large, "afterSeq"))

        val integralDouble = call("GymLabHeartRate", "readLive", """{"afterSeq":5.0}""")
        assertEquals(5L, PluginArguments.nonNegativeLong(integralDouble, "afterSeq"))

        for (json in listOf("{}", """{"afterSeq":-1}""", """{"afterSeq":"5"}""", """{"afterSeq":2.5}""")) {
            val invalid = call("GymLabHeartRate", "readLive", json)
            assertNull(json, PluginArguments.nonNegativeLong(invalid, "afterSeq"))
        }
    }

    @Test
    fun health_lee_startMs_y_endMs_chicos_y_epoch_ms_desde_json_real() {
        val small = call("GymLabHealth", "readHeartRate", """{"startMs":1000,"endMs":2000}""")
        assertEquals(1000L, PluginArguments.nonNegativeLong(small, "startMs"))
        assertEquals(2000L, PluginArguments.nonNegativeLong(small, "endMs"))

        val epoch = call(
            "GymLabHealth",
            "readSleep",
            """{"startMs":1767000000000,"endMs":1767003600000}""",
        )
        assertEquals(1_767_000_000_000L, PluginArguments.nonNegativeLong(epoch, "startMs"))
        assertEquals(1_767_003_600_000L, PluginArguments.nonNegativeLong(epoch, "endMs"))

        val negative = call("GymLabHealth", "readHeartRate", """{"startMs":-1,"endMs":2000}""")
        assertNull(PluginArguments.nonNegativeLong(negative, "startMs"))
    }

    @Test
    fun pairConnected_lee_ref_string_real_y_rechaza_ausente_o_no_string() {
        val valid = call("GymLabHeartRate", "pairConnected", """{"ref":"dev-1"}""")
        assertEquals("dev-1", PluginArguments.string(valid, "ref"))
        for (json in listOf("""{}""", """{"ref":7}""", """{"ref":true}""", """{"ref":null}""")) {
            val invalid = call("GymLabHeartRate", "pairConnected", json)
            assertNull(json, PluginArguments.string(invalid, "ref"))
        }
    }

    @Test
    fun widget_lee_steps_goal_y_strideCm_desde_json_real() {
        val integerValues = call("GymLabWidget", "update", """{"steps":4321,"goal":7000}""")
        assertEquals(4321, PluginArguments.nonNegativeInt(integerValues, "steps"))
        assertEquals(7000, PluginArguments.nonNegativeInt(integerValues, "goal"))

        val longValues = call("GymLabWidget", "update", """{"steps":3000000000,"goal":7000000000}""")
        assertNull(PluginArguments.nonNegativeInt(longValues, "steps"))

        val stride = call("GymLabWidget", "update", """{"strideCm":72}""")
        assertEquals(72.0, PluginArguments.nonNegativeDouble(stride, "strideCm")!!, 0.0)
        val fractional = call("GymLabWidget", "update", """{"strideCm":72.5}""")
        assertEquals(72.5, PluginArguments.nonNegativeDouble(fractional, "strideCm")!!, 0.0)
        val missing = call("GymLabWidget", "update", """{}""")
        assertNull(PluginArguments.nonNegativeDouble(missing, "strideCm"))
    }
}

private fun parseFlatJson(json: String): Map<String, Any?> {
    val trimmed = json.trim()
    require(trimmed.startsWith("{") && trimmed.endsWith("}")) { "JSON de test inválido: $json" }
    val body = trimmed.substring(1, trimmed.length - 1).trim()
    if (body.isEmpty()) return emptyMap()
    val out = LinkedHashMap<String, Any?>()
    for (part in body.split(',')) {
        val separator = part.indexOf(':')
        require(separator > 0) { "Campo inválido en JSON de test: $part" }
        val key = part.substring(0, separator).trim().removeSurrounding("\"")
        val raw = part.substring(separator + 1).trim()
        out[key] = parseScalar(raw)
    }
    return out
}

private fun parseScalar(raw: String): Any? = when {
    raw == "null" -> null
    raw == "true" -> true
    raw == "false" -> false
    raw.startsWith("\"") -> raw.removeSurrounding("\"")
    raw.contains('.') || raw.contains('e') || raw.contains('E') -> raw.toDouble()
    else -> {
        val long = raw.toLong()
        if (long in Int.MIN_VALUE..Int.MAX_VALUE) long.toInt() else long
    }
}
