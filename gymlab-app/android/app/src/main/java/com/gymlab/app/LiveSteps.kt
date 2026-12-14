package com.gymlab.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionRequest
import com.google.android.gms.tasks.Task

// F135.1: estado y suscripción del widget en vivo. El usuario lo activa desde
// Ajustes (S7); mientras está activo, Play services avisa cuando empieza a caminar
// o se queda quieto y el receptor arranca o detiene LiveStepsService (S4).
object LiveSteps {
    private const val PREFS = "gymlab_live_steps"
    private const val KEY_ENABLED = "enabled"
    private const val KEY_LANG = "lang"
    private const val ACTION_TRANSITIONS = "com.gymlab.app.LIVE_STEPS_TRANSITIONS"
    private const val REQUEST_TRANSITIONS = 1350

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

    private val watched = listOf(
        LiveStepsPolicy.WALKING to LiveStepsPolicy.ENTER,
        LiveStepsPolicy.WALKING to LiveStepsPolicy.EXIT,
        LiveStepsPolicy.RUNNING to LiveStepsPolicy.ENTER,
        LiveStepsPolicy.RUNNING to LiveStepsPolicy.EXIT,
        LiveStepsPolicy.STILL to LiveStepsPolicy.ENTER,
        LiveStepsPolicy.IN_VEHICLE to LiveStepsPolicy.ENTER,
        LiveStepsPolicy.ON_BICYCLE to LiveStepsPolicy.ENTER,
    )

    // Play services completa los extras del intent: en Android 12+ el PendingIntent
    // tiene que ser mutable.
    private fun transitionsIntent(context: Context): PendingIntent {
        val intent = Intent(context, LiveStepsTransitionReceiver::class.java).setAction(ACTION_TRANSITIONS)
        val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
        return PendingIntent.getBroadcast(
            context,
            REQUEST_TRANSITIONS,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or mutable,
        )
    }

    @SuppressLint("MissingPermission") // el llamador comprueba hasPermission antes.
    fun subscribe(context: Context): Task<Void> {
        val transitions = watched.map { (activity, transition) ->
            ActivityTransition.Builder().setActivityType(activity).setActivityTransition(transition).build()
        }
        return ActivityRecognition.getClient(context)
            .requestActivityTransitionUpdates(ActivityTransitionRequest(transitions), transitionsIntent(context))
    }

    @SuppressLint("MissingPermission")
    fun unsubscribe(context: Context): Task<Void> =
        ActivityRecognition.getClient(context).removeActivityTransitionUpdates(transitionsIntent(context))
}
