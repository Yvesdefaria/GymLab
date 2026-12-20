// Propósito: garantiza los textos aprobados de la notificación del widget en vivo (título, cuerpo, canal y descripción) en español e inglés, con las mismas cuentas que el widget.
// Cubre: F135 (S5)
package com.gymlab.app

import org.junit.Assert.assertEquals
import org.junit.Test

// F135 (S5): textos aprobados de la notificación del widget en vivo.
class LiveStepsTextTest {
    @Test
    fun notificacion_en_espanol_con_el_texto_aprobado() {
        assertEquals("Pasos de hoy", LiveStepsText.title("es"))
        assertEquals("6.240 pasos · 62 % de tu meta · 250 kcal", LiveStepsText.body("es", 6240, 10_000))
    }

    @Test
    fun notificacion_en_ingles_con_el_texto_aprobado() {
        assertEquals("Today's steps", LiveStepsText.title("en"))
        assertEquals("6,240 steps · 62% of your goal · 250 kcal", LiveStepsText.body("en", 6240, 10_000))
    }

    @Test
    fun idioma_desconocido_usa_espanol() {
        assertEquals("Pasos de hoy", LiveStepsText.title("fr"))
        assertEquals("12 pasos · 0 % de tu meta · 0 kcal", LiveStepsText.body("fr", 12, 10_000))
    }

    @Test
    fun usa_las_mismas_cuentas_que_el_widget() {
        // % redondeado sin tope (como el widget) y kcal = pasos × 0,04.
        assertEquals("15.000 pasos · 150 % de tu meta · 600 kcal", LiveStepsText.body("es", 15_000, 10_000))
        // Meta inválida → 10.000, pasos negativos → 0 (mismas reglas que WidgetRender).
        assertEquals("0 pasos · 0 % de tu meta · 0 kcal", LiveStepsText.body("es", -5, 0))
    }

    @Test
    fun canal_con_el_texto_aprobado() {
        assertEquals("Widget en vivo", LiveStepsText.channelName("es"))
        assertEquals(
            "Mantiene el widget de pasos actualizado al momento.",
            LiveStepsText.channelDescription("es"),
        )
        assertEquals("Live widget", LiveStepsText.channelName("en"))
        assertEquals(
            "Keeps the steps widget up to date in real time.",
            LiveStepsText.channelDescription("en"),
        )
    }
}
