package com.gymlab.app

import android.Manifest
import android.util.Log
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

// F135.1: puente del widget en vivo para Ajustes (la fila llega en 135.5). Como
// GymLabHealth, expone estado y acciones; la política de cuándo preguntar vive en la web.
@CapacitorPlugin(
    name = "GymLabLiveSteps",
    permissions = [Permission(alias = "activity", strings = [Manifest.permission.ACTIVITY_RECOGNITION])],
)
class GymLabLiveStepsPlugin : Plugin() {
    @PluginMethod
    fun getStatus(call: PluginCall) {
        call.resolve(status())
    }

    @PluginMethod
    fun requestPermission(call: PluginCall) {
        if (LiveSteps.hasPermission(context)) {
            call.resolve(status())
            return
        }
        requestPermissionForAlias("activity", call, "permissionCallback")
    }

    @PermissionCallback
    private fun permissionCallback(call: PluginCall) {
        call.resolve(status())
    }

    // Activa solo con permiso y sensor; si Play services no acepta la suscripción,
    // queda apagado y lo informa.
    @PluginMethod
    fun enable(call: PluginCall) {
        if (!LiveSteps.hasPermission(context) || !LiveSteps.hasStepSensor(context)) {
            call.resolve(status())
            return
        }
        LiveSteps.setEnabled(context, true)
        LiveSteps.subscribe(context)
            .addOnSuccessListener { call.resolve(status()) }
            .addOnFailureListener {
                LiveSteps.setEnabled(context, false)
                call.resolve(status().put("error", "transitions"))
            }
    }

    @PluginMethod
    fun disable(call: PluginCall) {
        LiveSteps.setEnabled(context, false)
        LiveStepsService.stop(context)
        LiveSteps.unsubscribe(context).addOnCompleteListener { call.resolve(status()) }
    }

    // F135.4 (S5): la notificación y su canal siguen el idioma elegido en la app.
    @PluginMethod
    fun setLanguage(call: PluginCall) {
        LiveSteps.setLanguage(context, call.getString("lang"))
        LiveStepsService.refreshLanguage(context)
        call.resolve()
    }

    // F135.5 (S7): reset de fábrica; deja el widget en vivo como recién instalado
    // (servicio detenido, sin suscripción, prefs y total en vivo borrados).
    @PluginMethod
    fun clearData(call: PluginCall) {
        LiveSteps.setEnabled(context, false)
        LiveStepsService.stopForClear(context)
        LiveSteps.clear(context)
        LiveStepsSamples.clear(context)
        WidgetRender.clearLiveTotal(context)
        val finish = { call.resolve(status().put("running", false)) }
        try {
            LiveSteps.unsubscribe(context).addOnCompleteListener { finish() }
        } catch (error: Exception) {
            Log.w(TAG, "No se pudo quitar la suscripción de transiciones", error)
            finish()
        }
    }

    private fun status(): JSObject = JSObject()
        .put("enabled", LiveSteps.isEnabled(context))
        .put("permission", LiveSteps.hasPermission(context))
        .put("sensor", LiveSteps.hasStepSensor(context))
        .put("running", LiveStepsService.running)

    private companion object {
        private const val TAG = "GymLabLiveSteps"
    }
}
