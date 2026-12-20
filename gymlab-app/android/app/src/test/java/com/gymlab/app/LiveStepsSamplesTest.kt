// Propósito: garantiza la persistencia de lecturas (hora, contador): conserva las de hoy y la última antes de medianoche, adelgaza a una cada 30 s con tope de ~3000 entradas, y datos corruptos devuelven lista vacía.
// Cubre: F135.2 (S3)
package com.gymlab.app

import java.time.Instant
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

// F135.2 (S3): lecturas (hora, contador) persistidas. Se conservan las de hoy (fecha
// local) más la última de antes de medianoche, adelgazadas a una cada 30 s y con
// tope de ~3000 entradas; datos corruptos => lista vacía sin romper.
class LiveStepsSamplesTest {
    private fun ms(iso: String): Long = Instant.parse(iso).toEpochMilli()

    @Test
    fun serializar_y_parsear_ida_y_vuelta() {
        val samples = listOf(
            LiveStepsSample(1_000, 100),
            LiveStepsSample(2_030_000, 145),
            LiveStepsSample(3_060_000, 190),
        )
        assertEquals(samples, LiveStepsSamples.parse(LiveStepsSamples.serialize(samples)))
        assertEquals(emptyList<LiveStepsSample>(), LiveStepsSamples.parse(LiveStepsSamples.serialize(emptyList())))
        assertEquals(emptyList<LiveStepsSample>(), LiveStepsSamples.parse(null))
        assertEquals(emptyList<LiveStepsSample>(), LiveStepsSamples.parse(""))
        assertEquals(emptyList<LiveStepsSample>(), LiveStepsSamples.parse("   "))
    }

    @Test
    fun datos_corruptos_devuelven_lista_vacia_sin_romper() {
        val corruptos = listOf(
            "basura",
            "1:2;3",
            "1:2;x:3",
            "1:2;3:",
            ":1",
            "1:2:3",
            "-5:10",
            "1000:-1",
            "99999999999999999999999:1",
            ";",
            "1:2;",
        )
        for (raw in corruptos) {
            assertEquals("raw=$raw", emptyList<LiveStepsSample>(), LiveStepsSamples.parse(raw))
        }
    }

    @Test
    fun conserva_solo_las_de_hoy_y_la_ultima_antes_de_medianoche() {
        // Buenos Aires (UTC-3): medianoche local del 2026-12-14 = 2026-12-14T03:00Z.
        val zone = ZoneId.of("America/Argentina/Buenos_Aires")
        val now = ms("2026-12-14T15:00:00Z") // 12:00 local
        val samples = listOf(
            LiveStepsSample(ms("2026-12-13T15:00:00Z"), 10), // ayer mediodía
            LiveStepsSample(ms("2026-12-14T01:00:00Z"), 20), // 22:00 local de ayer
            LiveStepsSample(ms("2026-12-14T02:59:00Z"), 30), // 23:59 local de ayer (última)
            LiveStepsSample(ms("2026-12-14T03:01:00Z"), 40), // 00:01 local de hoy
            LiveStepsSample(ms("2026-12-14T14:00:00Z"), 50), // 11:00 local de hoy
        )
        assertEquals(
            listOf(
                LiveStepsSample(ms("2026-12-14T02:59:00Z"), 30),
                LiveStepsSample(ms("2026-12-14T03:01:00Z"), 40),
                LiveStepsSample(ms("2026-12-14T14:00:00Z"), 50),
            ),
            LiveStepsSamples.prune(samples, now, zone),
        )
    }

    @Test
    fun sin_muestras_de_hoy_conserva_la_ultima_de_antes_de_medianoche() {
        val zone = ZoneId.of("UTC")
        val now = ms("2026-12-14T00:00:30Z")
        val samples = listOf(
            LiveStepsSample(ms("2026-12-13T10:00:00Z"), 10),
            LiveStepsSample(ms("2026-12-13T23:50:00Z"), 20),
        )
        assertEquals(
            listOf(LiveStepsSample(ms("2026-12-13T23:50:00Z"), 20)),
            LiveStepsSamples.prune(samples, now, zone),
        )
        assertEquals(emptyList<LiveStepsSample>(), LiveStepsSamples.prune(emptyList(), now, zone))
    }

    @Test
    fun adelgaza_a_una_muestra_cada_30_segundos_conservando_la_ultima() {
        val samples = listOf(
            LiveStepsSample(0, 0),
            LiveStepsSample(10_000, 10),
            LiveStepsSample(29_000, 29),
            LiveStepsSample(30_000, 30),
            LiveStepsSample(55_000, 55),
            LiveStepsSample(60_000, 60),
            LiveStepsSample(65_000, 65),
        )
        assertEquals(
            listOf(
                LiveStepsSample(0, 0),
                LiveStepsSample(30_000, 30),
                LiveStepsSample(60_000, 60),
                LiveStepsSample(65_000, 65),
            ),
            LiveStepsSamples.thin(samples),
        )
        assertEquals(emptyList<LiveStepsSample>(), LiveStepsSamples.thin(emptyList()))
    }

    @Test
    fun limita_a_3000_entradas_conservando_las_mas_recientes() {
        val samples = (0 until 3_500).map { LiveStepsSample(it * 30_000L, it.toLong()) }
        val thinned = LiveStepsSamples.thin(samples)
        assertEquals(LiveStepsSamples.MAX_ENTRIES, thinned.size)
        assertEquals(3_000, thinned.size)
        assertEquals(samples.first { it.timeMs == 500 * 30_000L }, thinned.first())
        assertEquals(samples.last(), thinned.last())
    }

    @Test
    fun prepare_poda_y_adelgaza_juntas() {
        val zone = ZoneId.of("UTC")
        val now = ms("2026-12-14T12:00:00Z")
        val start = ms("2026-12-14T00:05:00Z")
        val samples = buildList {
            add(LiveStepsSample(ms("2026-12-13T23:59:00Z"), 99))
            for (i in 0 until 10) {
                add(LiveStepsSample(start + i * 10_000L, 100L + i))
            }
        }
        val prepared = LiveStepsSamples.prepare(samples, now, zone)
        assertTrue(prepared.none { it.timeMs < ms("2026-12-13T23:59:00Z") })
        assertEquals(LiveStepsSample(ms("2026-12-13T23:59:00Z"), 99), prepared.first())
        assertEquals(start, prepared[1].timeMs)
        assertEquals(start + 30_000L, prepared[2].timeMs)
        assertEquals(start + 60_000L, prepared[3].timeMs)
        assertEquals(start + 90_000L, prepared.last().timeMs)
        assertEquals(5, prepared.size)
    }
}
