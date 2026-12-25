package com.gymlab.app

// F161 T8c (S10, S11): lectura tolerante de argumentos numéricos de PluginCall.
// JSON.parse entrega Integer para enteros cortos, Long para grandes y Double para
// decimales o enteros escritos con punto; PluginCall.getLong/getInt solo aceptan
// una de esas clases y devuelven null para el resto. Sin Android runtime para
// poder probarlo en JVM.
object NumericArguments {
    // Los enteros representables sin perder precisión como Double (2^53).
    private const val MAX_SAFE_INTEGRAL_DOUBLE = 9_007_199_254_740_992.0

    private fun integralLong(value: Any?): Long? = when (value) {
        is Byte -> value.toLong()
        is Short -> value.toLong()
        is Int -> value.toLong()
        is Long -> value
        is Double -> if (
            value.isFinite() &&
            value % 1.0 == 0.0 &&
            value >= -MAX_SAFE_INTEGRAL_DOUBLE &&
            value <= MAX_SAFE_INTEGRAL_DOUBLE
        ) {
            value.toLong()
        } else {
            null
        }
        is Float -> if (
            value.isFinite() &&
            value % 1f == 0f &&
            value >= -MAX_SAFE_INTEGRAL_DOUBLE.toFloat() &&
            value <= MAX_SAFE_INTEGRAL_DOUBLE.toFloat()
        ) {
            value.toLong()
        } else {
            null
        }
        else -> null
    }

    @JvmStatic
    fun nonNegativeLong(value: Any?): Long? = integralLong(value)?.takeIf { it >= 0L }

    @JvmStatic
    fun nonNegativeInt(value: Any?): Int? =
        integralLong(value)?.takeIf { it >= 0L && it <= Int.MAX_VALUE.toLong() }?.toInt()

    @JvmStatic
    fun nonNegativeDouble(value: Any?): Double? = when (value) {
        is Byte -> value.toDouble().takeIf { it >= 0.0 }
        is Short -> value.toDouble().takeIf { it >= 0.0 }
        is Int -> value.toDouble().takeIf { it >= 0.0 }
        is Long -> value.toDouble().takeIf { it >= 0.0 }
        is Float -> if (value.isFinite() && value >= 0f) value.toDouble() else null
        is Double -> if (value.isFinite() && value >= 0.0) value else null
        else -> null
    }
}
