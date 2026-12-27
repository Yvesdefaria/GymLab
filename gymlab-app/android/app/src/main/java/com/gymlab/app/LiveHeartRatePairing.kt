package com.gymlab.app

import java.util.Locale

// F161 T8b (S3, S10, S11): lógica pura de la vinculación con CompanionDeviceManager.
// Sin Android runtime: decide soporte, permisos, filtro 0x180D, resultados y el flujo
// de un solo pedido pendiente.

enum class PairResult(val wire: String) {
    PAIRED("paired"),
    CANCELLED("cancelled"),
    NOT_FOUND("notFound"),
    BLUETOOTH_OFF("bluetoothOff"),
    LOCATION_OFF("locationOff"),
    PERMISSION_DENIED("permissionDenied"),
    UNSUPPORTED("unsupported"),
}

object LiveHeartRatePairing {
    const val MIN_SDK = 26
    const val HEART_RATE_SERVICE_UUID = "0000180d-0000-1000-8000-00805f9b34fb"
    const val HEART_RATE_MEASUREMENT_UUID = "00002a37-0000-1000-8000-00805f9b34fb"
    const val CCCD_UUID = "00002902-0000-1000-8000-00805f9b34fb"

    // Con `true` Android corta la búsqueda en el primer dispositivo que coincide y no deja
    // elegir: en un gimnasio ofrecería la banda de otra persona (visto en T9).
    const val STOP_AT_FIRST_MATCH = false

    fun isSupported(
        sdkInt: Int,
        hasBluetoothAdapter: Boolean,
        hasBluetoothLe: Boolean,
        hasCompanion: Boolean,
    ): Boolean = sdkInt >= MIN_SDK && hasBluetoothAdapter && hasBluetoothLe && hasCompanion

    // Android 12+ usa BLUETOOTH_CONNECT; hasta Android 11 alcanza BLUETOOTH legado.
    fun hasBluetoothPermission(
        sdkInt: Int,
        connectGranted: Boolean,
        legacyGranted: Boolean,
    ): Boolean = if (sdkInt >= 31) connectGranted else legacyGranted

    fun needsRuntimePermission(sdkInt: Int, granted: Boolean): Boolean =
        sdkInt >= 31 && !granted

    // El servicio de ubicación solo condiciona el escaneo BLE hasta Android 11.
    fun locationCheckRequired(sdkInt: Int): Boolean = sdkInt <= 30

    // LOCATION_MODE_OFF = 0; cualquier otro modo (sensores, ahorro, alta precisión) vale.
    fun locationServicesOn(locationMode: Int): Boolean = locationMode != 0

    // Orden de los prechequeos antes de abrir el selector del sistema.
    fun precheck(sdkInt: Int, bluetoothOn: Boolean, locationMode: Int): PairResult? = when {
        !bluetoothOn -> PairResult.BLUETOOTH_OFF
        locationCheckRequired(sdkInt) && !locationServicesOn(locationMode) -> PairResult.LOCATION_OFF
        else -> null
    }

    fun usesHeartRateFilter(showAll: Boolean): Boolean = !showAll

    // El buscador del sistema no devuelve "no encontré nada" salvo como fallo o
    // cancelación del usuario; se mapea con las pistas reales del mensaje y, si no
    // hay pista, el contexto del selector decide (abierto = lo cerró el usuario).
    fun failureResult(chooserLaunched: Boolean, error: CharSequence?): PairResult {
        val text = error?.toString()?.trim()?.lowercase(Locale.ROOT).orEmpty()
        // Sin mensaje: si el selector ya estaba abierto, lo cerró el usuario; si no,
        // la búsqueda del sistema no encontró dispositivo.
        if (text.isEmpty()) return if (chooserLaunched) PairResult.CANCELLED else PairResult.NOT_FOUND
        fun has(vararg keys: String): Boolean = keys.any { it in text }

        if ("bluetooth" in text && has("off", "disabled", "disabl", "not enabled", "turned off")) {
            return PairResult.BLUETOOTH_OFF
        }
        if ("location" in text && has("off", "disabled", "disabl", "not enabled", "turned off")) {
            return PairResult.LOCATION_OFF
        }
        if ("permission" in text && has("denied", "missing", "not granted")) {
            return PairResult.PERMISSION_DENIED
        }
        if (has("not found", "no device", "no devices", "could not find", "cannot find", "timeout", "timed out")) {
            return PairResult.NOT_FOUND
        }
        if (has("cancel", "reject", "declin", "dismiss", "abort")) {
            return PairResult.CANCELLED
        }
        return if (chooserLaunched) PairResult.CANCELLED else PairResult.NOT_FOUND
    }

    fun activityResult(resultOk: Boolean): PairResult =
        if (resultOk) PairResult.PAIRED else PairResult.CANCELLED

    // La dirección solo se usa internamente (prefs privadas); se normaliza para
    // comparar entre versiones de Android sin exponerla jamás a la web.
    fun normalizeAddress(address: String): String =
        address.trim().uppercase(Locale.ROOT)

    // Elige la dirección asociada: la que informa el sistema (API 33+), o una nueva
    // distinta de la anterior; si solo está la anterior, se conserva. T9b: un
    // dispositivo guardado sin asociación del sistema (pairConnected o asociación
    // removida) no se pierde cuando el sistema no informa ninguna asociación.
    fun pickAssociationAddress(
        addresses: List<String>,
        previous: String?,
        preferred: String?,
    ): String? {
        if (!preferred.isNullOrBlank()) return normalizeAddress(preferred)
        val normalized = addresses.map { normalizeAddress(it) }.filter { it.isNotEmpty() }
        val previousNormalized = previous?.let { normalizeAddress(it) }?.takeIf { it.isNotEmpty() }
        if (normalized.isEmpty()) return previousNormalized
        if (previousNormalized == null) return normalized.last()
        val fresh = normalized.filter { it != previousNormalized }
        if (fresh.isNotEmpty()) return fresh.last()
        return previousNormalized.takeIf { it in normalized }
    }
}

// Un solo pedido de vinculación a la vez. Tras FINISHED (o en una instancia nueva
// creada al recrear la actividad) los callbacks tardíos no producen resultado.
class PairingFlow {
    enum class Phase { IDLE, SEARCHING, CHOOSER, FINISHED }

    var phase: Phase = Phase.IDLE
        private set
    var showAll: Boolean = false
        private set

    val isPending: Boolean get() = phase == Phase.SEARCHING || phase == Phase.CHOOSER
    val chooserLaunched: Boolean get() = phase == Phase.CHOOSER

    fun begin(showAll: Boolean): Boolean {
        if (isPending) return false
        this.showAll = showAll
        phase = Phase.SEARCHING
        return true
    }

    fun chooserPending(): Boolean {
        if (phase != Phase.SEARCHING) return false
        phase = Phase.CHOOSER
        return true
    }

    fun fail(result: PairResult): PairResult? {
        if (!isPending) return null
        phase = Phase.FINISHED
        return result
    }

    fun onFailure(error: CharSequence?): PairResult? {
        if (!isPending) return null
        return finish(LiveHeartRatePairing.failureResult(chooserLaunched, error))
    }

    fun onAssociationCreated(): PairResult? {
        if (!isPending) return null
        return finish(PairResult.PAIRED)
    }

    fun onActivityResult(resultOk: Boolean): PairResult? {
        if (!isPending) return null
        return finish(LiveHeartRatePairing.activityResult(resultOk))
    }

    fun cancel(): PairResult? {
        if (!isPending) return null
        return finish(PairResult.CANCELLED)
    }

    fun reset() {
        phase = Phase.IDLE
        showAll = false
    }

    private fun finish(result: PairResult): PairResult {
        phase = Phase.FINISHED
        return result
    }
}
