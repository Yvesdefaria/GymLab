package com.gymlab.app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.Build
import androidx.core.content.ContextCompat

// F135.1 (S4 actualizada 2026-12-15): estado del widget en vivo. El usuario lo activa
// desde Ajustes (S7); mientras está activo, el servicio en primer plano corre siempre
// (como la app de podómetro del usuario) y se actualiza desde el primer paso.
object LiveSteps {
    private const val PREFS = "gymlab_live_steps"
    private const val KEY_ENABLED = "enabled"
    private const val KEY_LANG = "lang"

    fun isEnabled(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ENABLED, false)

    fun setEnabled(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_ENABLED, enabled).apply()
    }

    // F135.4 (S5): idioma elegido en la app (la web lo empuja); por defecto español.
    fun language(context: Context): String =
        LiveStepsRender.normalizeLanguage(
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_LANG, "es"),
        )

    // F135.4 (S5): guarda el idioma de la notificación; cualquier valor que no sea en
    // queda en español.
    fun setLanguage(context: Context, raw: String?) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_LANG, LiveStepsRender.normalizeLanguage(raw))
            .apply()
    }

    // F135.5 (S7): reset de fábrica; borra enabled y lang para que el widget en vivo
    // quede como recién instalado.
    fun clear(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
    }

    // Antes de Android 10 el reconocimiento de actividad no es un permiso de ejecución.
    fun hasPermission(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACTIVITY_RECOGNITION) ==
            PackageManager.PERMISSION_GRANTED

    fun hasStepSensor(context: Context): Boolean {
        val manager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return false
        return manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null
    }
}
