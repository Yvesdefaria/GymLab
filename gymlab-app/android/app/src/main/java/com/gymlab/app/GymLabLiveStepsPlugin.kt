package com.gymlab.app

import android.Manifest
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

// F135.1 (S4 actualizada 2026-12-15): puente del widget en vivo para Ajustes (la fila
// llega en 135.5). Mientras está activo, el servicio en primer plano corre siempre;
// como GymLabHealth, expone estado y acciones y la política de cuándo preguntar vive
// en la web.
@CapacitorPlugin(
    name = "GymLabLiveSteps",
    permissions = [Permission(alias = "activity", strings = [Manifest.permission.ACTIVITY_RECOGNITION])],
)
class GymLabLiveStepsPlugin : Plugin() {
    companion object {
        const val FIELD_STATE = "state"
        const val FIELD_ENABLED = "enabled"
        const val FIELD_PERMISSION = "permission"
        const val FIELD_SENSOR = "sensor"
        const val FIELD_RUNNING = "running"
        const val FIELD_LANG = "lang"
    }

    // F135 (S4): al abrir la app en primer plano, si quedó activado y hay permiso y
    // sensor, se asegura de que el servicio esté corriendo (tras un reinicio o si el
    // sistema lo mató).
    override fun load() {
        super.load()
        if (!LiveSteps.isEnabled(context) ||
            !LiveSteps.hasPermission(context) ||
            !LiveSteps.hasStepSensor(context) ||
            LiveStepsService.running
        ) return
        LiveStepsService.start(context)
    }

    @PluginMethod
    fun getStatus(call: PluginCall) {
        call.resolve(status())
    }

    // F135.10 (S11): estado del permiso de actividad según Capacitor: `prompt` antes de
    // pedirlo, `prompt-with-rationale` tras la primera negativa y `denied` cuando
    // Android ya no deja volver a preguntar. La web solo abre ajustes con `denied`.
    @PluginMethod
    fun getPermissionState(call: PluginCall) {
        call.resolve(JSObject().put(FIELD_STATE, activityPermissionState()))
    }

    private fun activityPermissionState(): String =
        super.getPermissionState("activity")?.toString() ?: "prompt"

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

    // Activar (desde la UI en primer plano) exige permiso y sensor; arranca el
    // servicio en vivo, que queda siempre encendido hasta desactivarlo.
    @PluginMethod
    fun enable(call: PluginCall) {
        if (!LiveSteps.hasPermission(context) || !LiveSteps.hasStepSensor(context)) {
            call.resolve(status())
            return
        }
        LiveSteps.setEnabled(context, true)
        LiveStepsService.start(context)
        call.resolve(status())
    }

    @PluginMethod
    fun disable(call: PluginCall) {
        LiveSteps.setEnabled(context, false)
        LiveStepsService.stop(context)
        // F135.8 (S9): al desactivar se re-agenda el refresco de 15 min (KEEP) como en F84d.
        WidgetSyncScheduler.schedulePeriodic(context)
        call.resolve(status().put(FIELD_RUNNING, false))
    }

    // F135.4 (S5): la notificación y su canal siguen el idioma elegido en la app.
    @PluginMethod
    fun setLanguage(call: PluginCall) {
        LiveSteps.setLanguage(context, call.getString(FIELD_LANG))
        LiveStepsService.refreshLanguage(context)
        call.resolve()
    }

    // F135.5 (S7): reset de fábrica; deja el widget en vivo como recién instalado
    // (servicio detenido, prefs y total en vivo borrados).
    @PluginMethod
    fun clearData(call: PluginCall) {
        LiveSteps.setEnabled(context, false)
        LiveStepsService.stopForClear(context)
        LiveSteps.clear(context)
        LiveStepsSamples.clear(context)
        WidgetRender.clearLiveTotal(context)
        // F135.8 (S9): con el widget en vivo desactivado queda el refresco de F84d (KEEP).
        WidgetSyncScheduler.schedulePeriodic(context)
        call.resolve(status().put(FIELD_RUNNING, false))
    }

    private fun status(): JSObject = JSObject()
        .put(FIELD_ENABLED, LiveSteps.isEnabled(context))
        .put(FIELD_PERMISSION, LiveSteps.hasPermission(context))
        .put(FIELD_SENSOR, LiveSteps.hasStepSensor(context))
        .put(FIELD_RUNNING, LiveStepsService.running)
}
