// Propósito: cruza el contrato JSON de prefs, snapshot, deep link y defaults con las constantes y el formato nativo de WidgetRender/LiveSteps/Telemetry.
// Cubre: Fase 160 T7 (S6)
package com.gymlab.app

import java.net.URI
import java.util.Date
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NativeStorageContractTest {
    private val prefsContract = ContractJson.resource("prefs-keys.json")
    private val prefsFiles = prefsContract.obj("files")
    private val snapshot = ContractJson.resource("widget-snapshot.json")
    private val defaults = ContractJson.resource("defaults.json")
    private val deeplink = ContractJson.resource("deeplink.json").obj("widgetPassos")

    @Test
    fun archivos_y_claves_de_prefs_nativos_coinciden_con_el_contrato() {
        assertEquals(1L, prefsContract["version"])
        assertEquals(
            setOf(
                "gymlab_widget",
                "gymlab_live_steps",
                "gymlab_live_steps_samples",
                "gymlab_telemetry",
                "gymlab_widget_debug",
            ),
            prefsFiles.keys,
        )

        val widget = prefsFiles.obj("gymlab_widget").obj("keys")
        assertEquals("gymlab_widget", WidgetRender.PREFS)
        assertEquals(
            setOf(
                WidgetRender.KEY_STEPS,
                WidgetRender.KEY_GOAL,
                WidgetRender.KEY_DATE,
                WidgetRender.KEY_UPDATED_AT,
                WidgetRender.KEY_STRIDE_CM,
                WidgetRender.KEY_LIVE_STEPS,
                WidgetRender.KEY_LIVE_DATE,
            ),
            widget.keys,
        )
        assertEquals(
            setOf(WidgetRender.KEY_LIVE_STEPS, WidgetRender.KEY_LIVE_DATE),
            WidgetRender.liveTotalKeys().toSet(),
        )

        val live = prefsFiles.obj("gymlab_live_steps").obj("keys")
        assertEquals("gymlab_live_steps", LiveSteps.PREFS)
        assertEquals(setOf(LiveSteps.KEY_ENABLED, LiveSteps.KEY_LANG), live.keys)

        val samples = prefsFiles.obj("gymlab_live_steps_samples").obj("keys")
        assertEquals("gymlab_live_steps_samples", LiveStepsSamples.PREFS)
        assertEquals(setOf(LiveStepsSamples.KEY_SAMPLES), samples.keys)

        val telemetry = prefsFiles.obj("gymlab_telemetry").obj("keys")
        assertEquals("gymlab_telemetry", NativeTelemetry.PREFS)
        assertEquals(setOf(NativeTelemetry.KEY_CONSENT), telemetry.keys)

        val debug = prefsFiles.obj("gymlab_widget_debug").obj("keys")
        assertEquals("gymlab_widget_debug", WidgetRender.DEBUG_PREFS)
        assertEquals(setOf(WidgetRender.DEBUG_KEY_STEPS), debug.keys)
    }

    @Test
    fun claves_y_formato_de_fecha_del_snapshot_coinciden_con_WidgetRender() {
        val fields = snapshot.obj("fields")
        assertEquals("GymLabWidget", snapshot["plugin"])
        assertEquals("update", snapshot["method"])
        assertEquals(
            setOf(
                WidgetRender.KEY_STEPS,
                WidgetRender.KEY_GOAL,
                WidgetRender.KEY_DATE,
                WidgetRender.KEY_STRIDE_CM,
            ),
            fields.keys,
        )

        val format = fields.obj("date").str("format")
        assertEquals("YYYY-MM-DD", format)
        val pattern = Regex(
            "^" +
                format
                    .replace("YYYY", "\\d{4}")
                    .replace("MM", "\\d{2}")
                    .replace("DD", "\\d{2}") +
                "$",
        )
        assertTrue(pattern.matches(WidgetRender.localDateOf(Date(0))))
        assertTrue(pattern.matches(WidgetRender.todayLocalDate()))
    }

    @Test
    fun deep_link_del_widget_coincide_con_el_contrato() {
        val url = deeplink.str("url")
        assertEquals(WidgetRender.PASSOS_URL, url)
        val parsed = URI(url)
        assertEquals(deeplink.str("scheme"), parsed.scheme)
        assertEquals(deeplink.str("host"), parsed.host)
        assertEquals("/pasos", deeplink.str("path"))
        assertEquals("${deeplink.str("scheme")}://${deeplink.str("host")}", url)
    }

    @Test
    fun defaults_nativos_coinciden_con_el_contrato() {
        assertEquals(1L, defaults["version"])
        assertEquals(defaults.num("stepsGoal"), WidgetRender.DEFAULT_GOAL)
        assertEquals(defaults.num("strideCm").toFloat(), WidgetRender.DEFAULT_STRIDE_CM, 0f)
        assertEquals(defaults.str("language"), LiveStepsRender.DEFAULT_LANGUAGE)
        assertEquals(defaults.str("language"), LiveStepsRender.resolveLanguage(null))
        assertEquals(defaults.num("stepsGoal"), WidgetRender.resolveValues(true, 10, 0).goal)

        val widgetKeys = prefsFiles.obj("gymlab_widget").obj("keys")
        val liveKeys = prefsFiles.obj("gymlab_live_steps").obj("keys")
        assertEquals(defaults.num("stepsGoal"), widgetKeys.obj("goal").num("default"))
        assertEquals(defaults.num("strideCm"), widgetKeys.obj("strideCm").num("default"))
        assertEquals(defaults.str("language"), liveKeys.obj("lang").str("default"))
    }
}
