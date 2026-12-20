// Propósito: garantiza las decisiones puras del widget: clamp de pasos, refresco manual y sync debug solo en debug, resolve() con meta válida o default (7000), piso del total en vivo y claves de reset, fecha local y derivación de kcal/km.
// Cubre: F84d-followup (lote 29) · Fase 160 T3 (S2)
package com.gymlab.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Calendar;

import org.junit.Test;

// Cobertura JVM (lote 29) de las decisiones puras del widget que antes solo tenían
// evidencia de emulador: el clamp de pasos (84d.followups e) y el contrato del
// refresco manual (84d.followups d; release lo ignora, debug lo atiende).
// F84d-followup: se suman las reglas del refresco nativo de fondo.
public class WidgetRenderTest {

    @Test
    public void clampSteps_no_deja_pasar_negativos() {
        assertEquals(0, WidgetRender.clampSteps(-500));
        assertEquals(0, WidgetRender.clampSteps(0));
        assertEquals(7, WidgetRender.clampSteps(7));
        assertEquals(8432, WidgetRender.clampSteps(8432));
    }

    @Test
    public void refresco_manual_ignorado_en_release() {
        assertFalse(WidgetRender.shouldHandleManualRefresh(false, StepsWidgetProvider.ACTION_REFRESH));
    }

    @Test
    public void refresco_manual_atiende_en_debug() {
        assertTrue(WidgetRender.shouldHandleManualRefresh(true, StepsWidgetProvider.ACTION_REFRESH));
    }

    @Test
    public void refresco_manual_ignora_otras_acciones_y_nulos() {
        assertFalse(WidgetRender.shouldHandleManualRefresh(true, "com.gymlab.app.action.OTRA"));
        assertFalse(WidgetRender.shouldHandleManualRefresh(true, null));
        assertFalse(WidgetRender.shouldHandleManualRefresh(false, null));
    }

    // lote 32: el wiring de resolve() deja de ser invisible — el clamp de la rama fresca
    // y el fallback de meta tienen aserción directa (un drop del call rompe el suite).
    @Test
    public void resolveValues_rama_fresca_aplica_el_clamp_y_preserva_positivos() {
        assertEquals(0, WidgetRender.resolveValues(true, -500, 10_000).steps);
        assertEquals(4321, WidgetRender.resolveValues(true, 4321, 10_000).steps);
    }

    @Test
    public void resolveValues_no_fresca_da_cero_sin_importar_los_pasos() {
        assertEquals(0, WidgetRender.resolveValues(false, 4321, 10_000).steps);
        assertEquals(0, WidgetRender.resolveValues(false, -500, 10_000).steps);
    }

    @Test
    public void resolveValues_meta_invalida_cae_al_default_y_valida_se_conserva() {
        assertEquals(7_000, WidgetRender.resolveValues(true, 10, 0).goal);
        assertEquals(7_000, WidgetRender.resolveValues(true, 10, -1).goal);
        assertEquals(12_000, WidgetRender.resolveValues(true, 10, 12_000).goal);
    }

    // Fase 160 T3 (S2): sin meta guardada el widget resuelve la meta por defecto
    // del producto (7000), igual que el dominio web; antes divergía en 10.000.
    @Test
    public void meta_por_defecto_sin_meta_guardada_es_7000() {
        assertEquals(7_000, WidgetRender.resolveValues(true, 10, 0).goal);
        assertEquals(7_000, WidgetRender.resolveValues(true, 10, -1).goal);
        assertEquals(7_000, WidgetRender.resolveValues(false, 0, 0).goal);
        WidgetRender.Resolved r = WidgetRender.resolveValues(true, 3_500, 0);
        assertEquals(7_000, r.goal);
        assertEquals(50, r.displayPct);
        assertFalse(r.met);
    }

    // F84d-followup: el worker nativo nunca persiste 0 (no pisa un registro manual).
    @Test
    public void refresco_nativo_solo_persiste_dias_con_actividad() {
        assertFalse(WidgetRender.shouldPersistNativeSteps(0));
        assertFalse(WidgetRender.shouldPersistNativeSteps(-5));
        assertTrue(WidgetRender.shouldPersistNativeSteps(1));
        assertTrue(WidgetRender.shouldPersistNativeSteps(8432));
    }

    @Test
    public void sync_debug_ignorado_en_release() {
        assertFalse(WidgetRender.shouldHandleDebugSync(false, StepsWidgetProvider.ACTION_DEBUG_SYNC));
    }

    @Test
    public void sync_debug_atiende_solo_su_accion_en_debug() {
        assertTrue(WidgetRender.shouldHandleDebugSync(true, StepsWidgetProvider.ACTION_DEBUG_SYNC));
        assertFalse(WidgetRender.shouldHandleDebugSync(true, StepsWidgetProvider.ACTION_REFRESH));
        assertFalse(WidgetRender.shouldHandleDebugSync(true, null));
    }

    // La fecha del snapshot nativo usa el mismo formato YYYY-MM-DD que la web.
    @Test
    public void localDateOf_formatea_iso_de_dos_digitos() {
        Calendar cal = Calendar.getInstance();
        cal.set(2026, Calendar.OCTOBER, 19, 23, 30, 0);
        assertEquals("2026-10-19", WidgetRender.localDateOf(cal.getTime()));
        cal.set(2026, Calendar.JANUARY, 2, 0, 5, 0);
        assertEquals("2026-01-02", WidgetRender.localDateOf(cal.getTime()));
    }

    // Rediseño opción 2: el widget deriva kcal y km del snapshot nativo, con la
    // misma fórmula del dominio (calorías = pasos × 0.04; km = pasos × zancada).
    @Test
    public void calorias_derivan_de_los_pasos_con_004_por_paso() {
        assertEquals(0, WidgetRender.caloriesForSteps(0));
        assertEquals(400, WidgetRender.caloriesForSteps(10_000));
        assertEquals(290, WidgetRender.caloriesForSteps(7_240));
    }

    @Test
    public void distancia_deriva_de_pasos_y_zancada() {
        assertEquals(7.0f, WidgetRender.distanceKmForSteps(10_000, 70f), 0.001f);
        assertEquals(5.068f, WidgetRender.distanceKmForSteps(7_240, 70f), 0.001f);
        assertEquals(8.0f, WidgetRender.distanceKmForSteps(10_000, 80f), 0.001f);
    }

    @Test
    public void zancada_invalida_cae_al_default_de_70_cm() {
        assertEquals(7.0f, WidgetRender.distanceKmForSteps(10_000, 0f), 0.001f);
        assertEquals(7.0f, WidgetRender.distanceKmForSteps(10_000, -3f), 0.001f);
    }

    @Test
    public void resolveValues_con_zancada_puebla_kcal_y_km() {
        WidgetRender.Resolved r = WidgetRender.resolveValues(true, 10_000, 10_000, 70f);
        assertEquals(400, r.calories);
        assertEquals(7.0f, r.distanceKm, 0.001f);
        assertTrue(r.met);
    }

    @Test
    public void resolveValues_sin_zancada_explicita_usa_el_default() {
        WidgetRender.Resolved r = WidgetRender.resolveValues(true, 10_000, 10_000);
        assertEquals(7.0f, r.distanceKm, 0.001f);
    }

    // F135.4 (S3): con el servicio en vivo corriendo y el snapshot de hoy, el push de
    // la web no puede bajar los pasos del último total en vivo del día.
    @Test
    public void snapshot_con_servicio_en_vivo_no_baja_del_total_en_vivo_de_hoy() {
        assertEquals(5_000, WidgetRender.stepsForSnapshotSave(true, true, 3_000, 5_000));
        assertEquals(6_200, WidgetRender.stepsForSnapshotSave(true, true, 6_200, 5_000));
        assertEquals(5_000, WidgetRender.stepsForSnapshotSave(true, true, 5_000, 5_000));
        assertEquals(0, WidgetRender.stepsForSnapshotSave(true, true, -10, 0));
    }

    // F135.4 (S3) PRESERVE: sin el servicio corriendo, el push de la web guarda los
    // pasos que manda exactamente igual que antes (meta y zancada se guardan aparte).
    @Test
    public void snapshot_sin_servicio_en_vivo_se_comporta_igual_que_antes() {
        assertEquals(3_000, WidgetRender.stepsForSnapshotSave(false, true, 3_000, 5_000));
        assertEquals(6_200, WidgetRender.stepsForSnapshotSave(false, true, 6_200, 5_000));
        assertEquals(-10, WidgetRender.stepsForSnapshotSave(false, true, -10, 5_000));
    }

    // El piso en vivo solo aplica al snapshot de la fecha local de hoy.
    @Test
    public void snapshot_de_otro_dia_no_aplica_el_piso_en_vivo() {
        assertEquals(3_000, WidgetRender.stepsForSnapshotSave(true, false, 3_000, 5_000));
    }

    // F135.5 (S7): el reset de fábrica borra solo el total en vivo (liveSteps/liveDate)
    // y nunca toca el snapshot steps/goal/date/strideCm/updatedAt.
    @Test
    public void clear_live_total_solo_borra_las_claves_del_total_en_vivo() {
        assertEquals(Arrays.asList("liveSteps", "liveDate"), Arrays.asList(WidgetRender.liveTotalKeys()));
        for (String snapshotKey : Arrays.asList("steps", "goal", "date", "strideCm", "updatedAt")) {
            assertFalse(Arrays.asList(WidgetRender.liveTotalKeys()).contains(snapshotKey));
        }
    }

    // F135.7 (S3, S6, S8): guarda de día del render — un snapshot de otro día muestra
    // 0 pasos, 0 %, sin meta cumplida y sin kcal/km, pero conserva meta y zancada
    // para el día nuevo (la medianoche no borra la configuración del widget).
    @Test
    public void resolve_dia_vencido_muestra_cero_y_conserva_meta_y_zancada() {
        WidgetRender.Resolved stale = WidgetRender.resolveValues(false, 8_432, 12_000, 75f);
        assertEquals(0, stale.steps);
        assertEquals(12_000, stale.goal);
        assertEquals(0, stale.fillPct);
        assertEquals(0, stale.displayPct);
        assertFalse(stale.met);
        assertEquals(0, stale.calories);
        assertEquals(0f, stale.distanceKm, 0.001f);

        WidgetRender.Resolved invalidGoal = WidgetRender.resolveValues(false, 8_432, 0, 75f);
        assertEquals(0, invalidGoal.steps);
        assertEquals(7_000, invalidGoal.goal);
        assertFalse(invalidGoal.met);
        assertEquals(0, invalidGoal.calories);
        assertEquals(0f, invalidGoal.distanceKm, 0.001f);
    }

    // F135.7 (S6, S8): reglas de render del widget fresco — la barra se topa al 100 %
    // y el % es real; `met` exige pasos >= meta; kcal y km se derivan al pintar.
    @Test
    public void resolve_fresco_topa_la_barra_al_100_y_mantiene_el_porcentaje_real() {
        WidgetRender.Resolved below = WidgetRender.resolveValues(true, 5_000, 10_000, 70f);
        assertEquals(5_000, below.steps);
        assertEquals(10_000, below.goal);
        assertEquals(50, below.fillPct);
        assertEquals(50, below.displayPct);
        assertFalse(below.met);
        assertEquals(200, below.calories);
        assertEquals(3.5f, below.distanceKm, 0.001f);

        WidgetRender.Resolved justBelow = WidgetRender.resolveValues(true, 9_999, 10_000, 70f);
        assertEquals(100, justBelow.fillPct);
        assertEquals(100, justBelow.displayPct);
        assertFalse(justBelow.met);

        WidgetRender.Resolved atGoal = WidgetRender.resolveValues(true, 10_000, 10_000, 70f);
        assertEquals(100, atGoal.fillPct);
        assertEquals(100, atGoal.displayPct);
        assertTrue(atGoal.met);
        assertEquals(400, atGoal.calories);
        assertEquals(7.0f, atGoal.distanceKm, 0.001f);

        WidgetRender.Resolved above = WidgetRender.resolveValues(true, 12_000, 10_000, 70f);
        assertEquals(100, above.fillPct);
        assertEquals(120, above.displayPct);
        assertTrue(above.met);
        assertEquals(480, above.calories);
        assertEquals(8.4f, above.distanceKm, 0.001f);
    }

    // F135.7 (S3): el piso del total en vivo acota negativos de ambos lados; otro día
    // o sin servicio el push conserva el valor que manda la web (PRESERVE).
    @Test
    public void piso_en_vivo_acota_negativos_de_ambos_lados() {
        assertEquals(5_000, WidgetRender.stepsForSnapshotSave(true, true, -50, 5_000));
        assertEquals(5_000, WidgetRender.stepsForSnapshotSave(true, true, 5_000, -50));
        assertEquals(0, WidgetRender.stepsForSnapshotSave(true, true, -50, -50));
        assertEquals(-50, WidgetRender.stepsForSnapshotSave(true, false, -50, 5_000));
        assertEquals(1, WidgetRender.stepsForSnapshotSave(false, true, 1, 5_000));
    }
}
