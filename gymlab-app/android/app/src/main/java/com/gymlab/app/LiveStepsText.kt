package com.gymlab.app

import java.util.Locale

// F135 (S5): textos aprobados de la notificación del widget en vivo. El idioma es el
// elegido en la app (no el del sistema); cualquier otro valor usa español.
object LiveStepsText {
    private fun isEnglish(lang: String) = lang == "en"

    fun title(lang: String): String = if (isEnglish(lang)) "Today's steps" else "Pasos de hoy"

    // Mismas cuentas que el widget (WidgetRender): % redondeado sin tope, kcal = pasos × 0,04,
    // pasos negativos → 0 y meta inválida → 10.000.
    fun body(lang: String, steps: Int, goal: Int): String {
        val values = WidgetRender.resolveValues(true, steps, goal)
        val grouped = String.format(Locale.US, "%,d", values.steps)
        return if (isEnglish(lang)) {
            "$grouped steps · ${values.displayPct}% of your goal · ${values.calories} kcal"
        } else {
            "${grouped.replace(',', '.')} pasos · ${values.displayPct} % de tu meta · ${values.calories} kcal"
        }
    }

    fun channelName(lang: String): String = if (isEnglish(lang)) "Live widget" else "Widget en vivo"

    fun channelDescription(lang: String): String =
        if (isEnglish(lang)) {
            "Shows while you walk to keep the steps widget up to date."
        } else {
            "Aparece mientras caminas para actualizar el widget de pasos."
        }
}
