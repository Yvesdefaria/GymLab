package com.gymlab.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.google.android.gms.location.ActivityTransitionResult

// F135.1 (S4): Play services avisa las transiciones de actividad; la política decide.
class LiveStepsTransitionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!ActivityTransitionResult.hasResult(intent)) return
        val events = ActivityTransitionResult.extractResult(intent)?.transitionEvents.orEmpty()
            .map { LiveStepsPolicy.Transition(it.activityType, it.transitionType) }
        when (LiveStepsPolicy.decide(LiveSteps.isEnabled(context), events)) {
            LiveStepsPolicy.Action.START -> LiveStepsService.start(context)
            LiveStepsPolicy.Action.STOP -> LiveStepsService.stop(context)
            LiveStepsPolicy.Action.NONE -> Unit
        }
    }
}

// F135.1: Play services pierde la suscripción al reiniciar el teléfono o actualizar
// la app; se renueva si el usuario lo dejó activado.
class LiveStepsBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        if (!LiveSteps.isEnabled(context) || !LiveSteps.hasPermission(context)) return
        val pending = goAsync()
        val task = try {
            LiveSteps.subscribe(context)
        } catch (error: Exception) {
            Log.w("LiveSteps", "No se pudo renovar la suscripción", error)
            pending.finish()
            return
        }
        task
            .addOnFailureListener { Log.w("LiveSteps", "No se pudo renovar la suscripción", it) }
            .addOnCompleteListener { pending.finish() }
    }
}
