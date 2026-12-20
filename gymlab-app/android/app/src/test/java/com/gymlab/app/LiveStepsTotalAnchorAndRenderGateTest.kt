// Propósito: garantiza que el ancla del total del día nunca cuenta pasos anteriores a la referencia, que el reinicio del contador es provisional y monótono, y que la base del render tiene fallback y compuerta de render.
// Cubre: F135.2–F135.4 (S3, S5, S8)
package com.gymlab.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

// Sonda del verificador independiente de F135.2–F135.4 (S3, S5, S8).
class LiveStepsTotalAnchorAndRenderGateTest {
    @Test
    fun s3_anchor_never_counts_before_reference() {
        val s = listOf(1000L to 100L, 2000L to 150L, 3000L to 180L)
        assertEquals(550L, LiveStepsTotal.dayTotal(500L, 1500L, s, 200L, null).total)
        assertEquals(550L, LiveStepsTotal.dayTotal(500L, 2000L, s, 200L, null).total)
        assertEquals(500L, LiveStepsTotal.dayTotal(500L, 4000L, s, 999L, null).total)
    }

    @Test
    fun s3_reboot_provisional_monotonic() {
        val r = LiveStepsTotal.dayTotal(
            1000L, 1000L, listOf(1000L to 1000L, 2000L to 1200L, 3000L to 50L, 4000L to 80L), 100L, null,
        )
        assertEquals(1300L, r.total)
        val p = LiveStepsTotal.dayTotal(null, 0L, emptyList(), 999L, null)
        assertTrue(p.provisional)
        assertEquals(0L, p.total)
        assertEquals(500L, LiveStepsTotal.dayTotal(10L, 1500L, listOf(1000L to 100L, 2000L to 130L), 130L, 500L).total)
    }

    @Test
    fun s8_fallback_and_render_gate() {
        assertEquals(LiveBase(900L, 4000L), LiveStepsRender.resolveBase(null, 900, 4000L))
        assertNull(LiveStepsRender.resolveBase(null, 900, null))
        assertFalse(LiveStepsRender.shouldRender(true, 0L, false, null))
        assertFalse(LiveStepsRender.shouldRender(true, 777L, true, null))
        assertFalse(LiveStepsRender.shouldRender(false, 950L, false, null))
        assertEquals(1500L, LiveStepsRender.RENDER_INTERVAL_MS)
        assertEquals(0L, LiveStepsRender.sensorRenderDelayMs(true, null, 1_000L))
        assertEquals(-1L, LiveStepsRender.sensorRenderDelayMs(false, null, 1_000L))
        assertTrue(LiveStepsRender.shouldRegisterSensors(true))
        assertFalse(LiveStepsRender.shouldRegisterSensors(false))
    }
}
