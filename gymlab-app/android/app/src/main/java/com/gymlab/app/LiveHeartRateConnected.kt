package com.gymlab.app

// F161 T9b (S3, S9): decisiones puras de «Ya conectados primero» y de
// pairConnected. Sin Android runtime: selección acotada de dispositivos,
// refs opacos que nunca son la dirección, comprobación 0x180D (sí/no/unknown)
// con timeout y cierre, callbacks tardíos ignorados, concurrencia de una
// lista por vez y un solo diálogo de permiso compartido con pairDevice.

enum class ConnectedHeartRateSupport(val wire: String) {
    YES("yes"),
    NO("no"),
    UNKNOWN("unknown"),
}

enum class PairConnectedResult(val wire: String) {
    PAIRED("paired"),
    NOT_FOUND("notFound"),
    BLUETOOTH_OFF("bluetoothOff"),
    PERMISSION_DENIED("permissionDenied"),
}

enum class PermissionRequestKind {
    PAIRING,
    LISTING,
}

data class ConnectedDeviceInput(
    val address: String,
    val name: String,
)

data class ConnectedRefEntry(
    val address: String,
    val name: String,
)

// Los refs son opacos y valen solo en este proceso: nunca contienen la dirección
// ni se derivan de ella. La dirección queda únicamente en el mapa nativo interno.
class ConnectedRefRegistry(private val prefix: String = "c") {
    private var nextId = 0L
    private val entries = LinkedHashMap<String, ConnectedRefEntry>()
    private val refByAddress = HashMap<String, String>()

    fun refFor(address: String, name: String): String? {
        val normalized = LiveHeartRatePairing.normalizeAddress(address)
        if (normalized.isEmpty()) return null
        val existing = refByAddress[normalized]
        if (existing != null) {
            val previous = entries[existing]
            if (previous != null && previous.name.isBlank() && name.isNotBlank()) {
                entries[existing] = previous.copy(name = name)
            }
            return existing
        }
        val ref = "$prefix${++nextId}"
        entries[ref] = ConnectedRefEntry(address = normalized, name = name)
        refByAddress[normalized] = ref
        return ref
    }

    fun resolve(ref: String): ConnectedRefEntry? = entries[ref]
}

data class ConnectedTarget(
    val ref: String,
    val name: String,
    val address: String,
)

data class ConnectedDeviceResult(
    val ref: String,
    val name: String,
    val heartRate: ConnectedHeartRateSupport,
)

sealed class ConnectedProbeAction {
    data class Close(val attempt: Long) : ConnectedProbeAction()
    data class Connect(
        val target: ConnectedTarget,
        val attempt: Long,
        val timeoutMs: Long,
    ) : ConnectedProbeAction()

    data class Done(
        val devices: List<ConnectedDeviceResult>,
        val permissionLost: Boolean = false,
    ) : ConnectedProbeAction()
}

object LiveHeartRateConnected {
    const val MAX_DEVICES = 5
    const val CHECK_TIMEOUT_MS = 3_000L

    // Deduplica direcciones normalizadas, conserva el orden del sistema y corta en 5.
    // El resultado interno lleva la dirección solo para abrir el GATT; el contrato
    // hacia la web se arma con ref/name/heartRate, nunca con esta dirección.
    fun targets(
        devices: List<ConnectedDeviceInput>,
        registry: ConnectedRefRegistry,
    ): List<ConnectedTarget> {
        val out = ArrayList<ConnectedTarget>()
        val seen = HashSet<String>()
        for (device in devices) {
            if (out.size >= MAX_DEVICES) break
            val normalized = LiveHeartRatePairing.normalizeAddress(device.address)
            if (normalized.isEmpty() || !seen.add(normalized)) continue
            val ref = registry.refFor(normalized, device.name) ?: continue
            out += ConnectedTarget(ref = ref, name = device.name, address = normalized)
        }
        return out
    }

    fun pairConnectedResult(
        ref: String?,
        registry: ConnectedRefRegistry,
        permissionGranted: Boolean,
        bluetoothOn: Boolean,
    ): PairConnectedResult {
        if (!permissionGranted) return PairConnectedResult.PERMISSION_DENIED
        if (!bluetoothOn) return PairConnectedResult.BLUETOOTH_OFF
        if (ref.isNullOrEmpty()) return PairConnectedResult.NOT_FOUND
        val entry = registry.resolve(ref) ?: return PairConnectedResult.NOT_FOUND
        if (entry.address.isEmpty()) return PairConnectedResult.NOT_FOUND
        return PairConnectedResult.PAIRED
    }

    // Al reemplazar el dispositivo guardado se quita la asociación del sistema del
    // anterior; si es el mismo o no había, no hay nada que desasociar.
    fun associationToRemove(previous: String?, next: String): String? {
        val old = previous
            ?.let { LiveHeartRatePairing.normalizeAddress(it) }
            ?.takeIf { it.isNotEmpty() }
            ?: return null
        val replacement = LiveHeartRatePairing.normalizeAddress(next)
        if (replacement.isEmpty() || replacement == old) return null
        return old
    }
}

// Una comprobación secuencial de hasta 5 dispositivos. Cada intento tiene un id
// creciente: cualquier callback de un intento viejo (tardío o duplicado) devuelve
// una lista vacía y el plugin no toca nada.
class ConnectedListingRun(
    private val targets: List<ConnectedTarget>,
) {
    private val results = LinkedHashMap<String, ConnectedHeartRateSupport>()
    private var index = -1
    private var nextAttempt = 0L
    private var activeAttempt = 0L
    private var done = false

    init {
        require(targets.size <= LiveHeartRateConnected.MAX_DEVICES)
        for (target in targets) results[target.ref] = ConnectedHeartRateSupport.UNKNOWN
    }

    val isFinished: Boolean get() = done
    val currentAttempt: Long get() = activeAttempt

    fun begin(): List<ConnectedProbeAction> {
        if (done || index >= 0) return emptyList()
        if (targets.isEmpty()) return finish(permissionLost = false)
        return startAt(0)
    }

    private fun startAt(nextIndex: Int): List<ConnectedProbeAction> {
        index = nextIndex
        if (index >= targets.size) return finish(permissionLost = false)
        val attempt = ++nextAttempt
        activeAttempt = attempt
        return listOf(
            ConnectedProbeAction.Connect(
                target = targets[index],
                attempt = attempt,
                timeoutMs = LiveHeartRateConnected.CHECK_TIMEOUT_MS,
            ),
        )
    }

    private fun isCurrent(attempt: Long): Boolean =
        !done && attempt != 0L && attempt == activeAttempt

    fun onServicesDiscovered(
        attempt: Long,
        hasHeartRateService: Boolean,
    ): List<ConnectedProbeAction> {
        if (!isCurrent(attempt)) return emptyList()
        results[targets[index].ref] = if (hasHeartRateService) {
            ConnectedHeartRateSupport.YES
        } else {
            ConnectedHeartRateSupport.NO
        }
        return advance(attempt)
    }

    fun onProbeFailure(attempt: Long): List<ConnectedProbeAction> {
        if (!isCurrent(attempt)) return emptyList()
        results[targets[index].ref] = ConnectedHeartRateSupport.UNKNOWN
        return advance(attempt)
    }

    fun onTimeout(attempt: Long): List<ConnectedProbeAction> {
        if (!isCurrent(attempt)) return emptyList()
        results[targets[index].ref] = ConnectedHeartRateSupport.UNKNOWN
        return advance(attempt)
    }

    private fun advance(attempt: Long): List<ConnectedProbeAction> {
        activeAttempt = 0L
        val actions = ArrayList<ConnectedProbeAction>(2)
        actions += ConnectedProbeAction.Close(attempt)
        actions += startAt(index + 1)
        return actions
    }

    fun onBluetoothOff(): List<ConnectedProbeAction> {
        if (done) return emptyList()
        val actions = ArrayList<ConnectedProbeAction>(2)
        if (activeAttempt != 0L) {
            actions += ConnectedProbeAction.Close(activeAttempt)
            activeAttempt = 0L
        }
        actions += finish(permissionLost = false)
        return actions
    }

    fun onPermissionLost(attempt: Long): List<ConnectedProbeAction> {
        if (!isCurrent(attempt)) return emptyList()
        activeAttempt = 0L
        return listOf(ConnectedProbeAction.Close(attempt)) + finish(permissionLost = true)
    }

    private fun finish(permissionLost: Boolean): List<ConnectedProbeAction> {
        done = true
        activeAttempt = 0L
        val devices = targets.map { target ->
            ConnectedDeviceResult(
                ref = target.ref,
                name = target.name,
                heartRate = results[target.ref] ?: ConnectedHeartRateSupport.UNKNOWN,
            )
        }
        return listOf(ConnectedProbeAction.Done(devices, permissionLost))
    }
}

// Una lista activa a la vez: las llamadas concurrentes se suman a la espera y
// reciben el mismo resultado en vez de abrir otra pasada de GATT.
class ConnectedListingRequests {
    var active: Boolean = false
        private set
    var waitingCalls: Int = 0
        private set

    fun request(): Boolean {
        waitingCalls += 1
        if (active) return false
        active = true
        return true
    }

    fun takeWaitingCalls(): Int {
        val count = waitingCalls
        waitingCalls = 0
        return count
    }

    fun finish() {
        active = false
    }

    fun reset() {
        active = false
        waitingCalls = 0
    }
}

// Un solo diálogo de permiso a la vez aunque pairing y listado lo pidan juntos.
class BluetoothPermissionRequests {
    var inFlight: Boolean = false
        private set
    var pairingWaiting: Boolean = false
        private set
    var listingWaiting: Boolean = false
        private set

    fun requestPairing(): Boolean {
        pairingWaiting = true
        return startIfIdle()
    }

    fun requestListing(): Boolean {
        listingWaiting = true
        return startIfIdle()
    }

    private fun startIfIdle(): Boolean {
        if (inFlight) return false
        inFlight = true
        return true
    }

    fun cancelPairingWaiting() {
        pairingWaiting = false
    }

    fun cancelListingWaiting() {
        listingWaiting = false
    }

    fun complete(): List<PermissionRequestKind> {
        val completed = ArrayList<PermissionRequestKind>(2)
        if (pairingWaiting) completed += PermissionRequestKind.PAIRING
        if (listingWaiting) completed += PermissionRequestKind.LISTING
        pairingWaiting = false
        listingWaiting = false
        inFlight = false
        return completed
    }

    fun reset() {
        inFlight = false
        pairingWaiting = false
        listingWaiting = false
    }
}
