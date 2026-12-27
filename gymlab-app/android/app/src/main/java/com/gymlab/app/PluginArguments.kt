package com.gymlab.app

import com.getcapacitor.PluginCall

// F161 T8c (S10, S11): puente entre PluginCall (JSObject/JSONObject) y los helpers
// puros de NumericArguments. Todo argumento numérico de los plugins locales pasa
// por acá para que un entero corto de JSON no se rechace como ausente.
object PluginArguments {
    private fun valueOf(call: PluginCall, field: String): Any? = try {
        call.data?.opt(field)
    } catch (error: Exception) {
        null
    }

    @JvmStatic
    fun nonNegativeLong(call: PluginCall, field: String): Long? =
        NumericArguments.nonNegativeLong(valueOf(call, field))

    @JvmStatic
    fun nonNegativeInt(call: PluginCall, field: String): Int? =
        NumericArguments.nonNegativeInt(valueOf(call, field))

    @JvmStatic
    fun nonNegativeDouble(call: PluginCall, field: String): Double? =
        NumericArguments.nonNegativeDouble(valueOf(call, field))

    // T9b: argumentos string (p. ej. ref opaco de pairConnected) aceptan solo
    // String real de JSON; ausente, null, número o booleano quedan inválidos.
    @JvmStatic
    fun string(call: PluginCall, field: String): String? = when (val value = valueOf(call, field)) {
        is String -> value
        else -> null
    }
}
