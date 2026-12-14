package com.gymlab.app
import java.time.Instant
import java.time.ZoneId
import org.junit.Assert.*
import org.junit.Test
// Sonda del verificador independiente (auditoría completa de F135; S3, S4, S5, S6).
class F135Probe2Test {
  private fun ms(iso: String): Long = Instant.parse(iso).toEpochMilli()
  @Test fun s3_previous_shown_y_sensor_reiniciado_no_restan() {
    val r = LiveStepsTotal.dayTotal(1000L, 500L, listOf(600L to 900L, 700L to 12L), 30L, 1200L)
    assertEquals(1200L, r.total); assertFalse(r.provisional)
    assertEquals(1004L, LiveStepsTotal.dayTotal(1000L, 100L, listOf(200L to 500L), 4L, null).total)
  }
  @Test fun s3_muestras_duplicadas_y_desordenadas_no_cuentan_dos_veces() {
    val dup = listOf(300L to 30L, 100L to 10L, 200L to 20L, 200L to 20L, 300L to 30L)
    assertEquals(500L, LiveStepsTotal.dayTotal(500L, 1000L, dup, 30L, null).total)
    assertEquals(20L, LiveStepsTotal.dayTotal(0L, 150L, dup, 40L, null).total)
  }
  @Test fun s3_prune_cruza_dst_y_conserva_solo_lo_necesario() {
    val zone = ZoneId.of("America/Santiago"); val now = ms("2026-09-06T15:00:00Z")
    val samples = listOf(LiveStepsSample(ms("2026-09-05T02:00:00Z"),10), LiveStepsSample(ms("2026-09-05T03:30:00Z"),20),
      LiveStepsSample(ms("2026-09-06T04:30:00Z"),30), LiveStepsSample(ms("2026-09-06T14:00:00Z"),40))
    val kept = LiveStepsSamples.prune(samples, now, zone)
    assertEquals(listOf(20L,30L,40L), kept.map { it.counter }); assertEquals(3, kept.size)
  }
  @Test fun s6_piso_del_snapshot_no_escribe_negativos_ni_cero_cuando_corre() {
    assertEquals(700, WidgetRender.stepsForSnapshotSave(true, true, 0, 700))
    assertEquals(0, WidgetRender.stepsForSnapshotSave(true, true, -9, 0))
    assertEquals(700, WidgetRender.stepsForSnapshotSave(true, true, -9, 700))
    assertEquals(0, WidgetRender.stepsForSnapshotSave(true, false, 0, 700))
    assertEquals(-9, WidgetRender.stepsForSnapshotSave(false, true, -9, 700))
  }
  @Test fun s5_texto_con_meta_invalida_y_pasos_limite() {
    assertEquals("0 pasos · 0 % de tu meta · 0 kcal", LiveStepsText.body("es", -100, 0))
    assertEquals("1,000,000 steps · 10000% of your goal · 40000 kcal", LiveStepsText.body("en", 1_000_000, 10_000))
    assertEquals("1.234 pasos · 12 % de tu meta · 49 kcal", LiveStepsText.body("es", 1234, 10_000))
  }
  @Test fun s5_idioma_locale_no_es_ingles() {
    assertEquals("es", LiveStepsRender.normalizeLanguage("en-US")); assertEquals("en", LiveStepsRender.normalizeLanguage("en"))
  }
  @Test fun s4_politica_solo_mira_enter_y_la_ultima_decisiva() {
    val en = LiveStepsPolicy.ENTER; val ex = LiveStepsPolicy.EXIT
    assertEquals(LiveStepsPolicy.Action.STOP, LiveStepsPolicy.decide(true, listOf(
      LiveStepsPolicy.Transition(LiveStepsPolicy.WALKING, en), LiveStepsPolicy.Transition(LiveStepsPolicy.ON_BICYCLE, en))))
    assertEquals(LiveStepsPolicy.Action.START, LiveStepsPolicy.decide(true, listOf(
      LiveStepsPolicy.Transition(LiveStepsPolicy.STILL, en), LiveStepsPolicy.Transition(LiveStepsPolicy.WALKING, en),
      LiveStepsPolicy.Transition(LiveStepsPolicy.WALKING, ex))))
  }
}
