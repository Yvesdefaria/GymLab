package com.gymlab.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

// F135.1 (S4 actualizada 2026-12-15): mientras el widget en vivo está activo, el
// servicio en primer plano corre siempre. Tras reiniciar el teléfono o actualizar la
// app, el sistema mata el servicio; el receptor lo vuelve a arrancar si el usuario lo
// dejó activado y hay permiso y sensor de pasos.
class LiveStepsBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        if (!LiveSteps.isEnabled(context) ||
            !LiveSteps.hasPermission(context) ||
            !LiveSteps.hasStepSensor(context)
        ) return
        try {
            LiveStepsService.start(context)
        } catch (error: Exception) {
            Log.w("LiveSteps", "No se pudo arrancar el servicio tras reinicio o actualización", error)
        }
    }
}
