package com.gymlab.app

import android.Manifest
import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothStatusCodes
import android.bluetooth.le.ScanFilter
import android.companion.AssociationInfo
import android.companion.AssociationRequest
import android.companion.BluetoothLeDeviceFilter
import android.companion.CompanionDeviceManager
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.ParcelUuid
import android.provider.Settings
import androidx.activity.result.ActivityResult
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.RequiresApi
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.UUID
import java.util.concurrent.Executor
import org.json.JSONObject

// F161 T8b (S3, S10, S11): pulso en vivo por Bluetooth (servicio 0x180D,
// característica 0x2A37). Sin eventos: la web consulta con readLive. Nunca expone
// la dirección MAC ni la registra en logs; la dirección vive solo en prefs privadas.
//
// Todo el estado (máquina de conexión, búfer, GATT, vinculación pendiente) se
// confina a un único HandlerThread: los métodos del plugin, los callbacks de GATT y
// los de CompanionDeviceManager se atienden en serie ahí.
@CapacitorPlugin(name = "GymLabHeartRate")
class GymLabHeartRatePlugin : Plugin() {
    companion object {
        const val FIELD_SUPPORTED = "supported"
        const val FIELD_BLUETOOTH_ON = "bluetoothOn"
        const val FIELD_PERMISSION = "permission"
        const val FIELD_DEVICE = "device"
        const val FIELD_NAME = "name"
        const val FIELD_STATE = "state"
        const val FIELD_RESULT = "result"
        const val FIELD_SHOW_ALL = "showAll"
        const val FIELD_AFTER_SEQ = "afterSeq"
        const val FIELD_SAMPLES = "samples"
        const val FIELD_SEQ = "seq"
        const val FIELD_T = "t"
        const val FIELD_BPM = "bpm"
        const val FIELD_REF = "ref"
        const val FIELD_DEVICES = "devices"
        const val FIELD_HEART_RATE = "heartRate"

        const val PREFS = "gymlab_heart_rate"
        const val KEY_ADDRESS = "address"
        const val KEY_NAME = "name"
    }

    @Volatile
    private var handlerThread: HandlerThread? = null
    @Volatile
    private var handler: Handler? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    private var chooserLauncher: ActivityResultLauncher<IntentSenderRequest>? = null
    private var connectPermissionLauncher: ActivityResultLauncher<String>? = null

    // Estado confinado al hilo del plugin.
    private val machine = LiveConnectionMachine()
    private val buffer = HeartRateRingBuffer()
    private val pairing = PairingFlow()
    private var pendingPairCall: PluginCall? = null
    private var gatt: BluetoothGatt? = null
    private var gattAttempt: Long = 0L
    private var retryRunnable: Runnable? = null

    // T9b: estado de la comprobación de dispositivos ya conectados. Es independiente
    // del GATT de la sesión en vivo (gatt/gattAttempt/machine) para no perturbarla.
    private val connectedRefs = ConnectedRefRegistry()
    private val listingRequests = ConnectedListingRequests()
    private val permissionRequests = BluetoothPermissionRequests()
    private val pendingListCalls = mutableListOf<PluginCall>()
    private var listingRun: ConnectedListingRun? = null
    private var probeClient: BluetoothGatt? = null
    private var probeAttempt: Long = 0L
    private var probeTimeout: Runnable? = null
    private var probeServicesRequested: Boolean = false

    private val heartRateServiceUuid: UUID =
        UUID.fromString(LiveHeartRatePairing.HEART_RATE_SERVICE_UUID)
    private val heartRateMeasurementUuid: UUID =
        UUID.fromString(LiveHeartRatePairing.HEART_RATE_MEASUREMENT_UUID)
    private val cccdUuid: UUID =
        UUID.fromString(LiveHeartRatePairing.CCCD_UUID)

    private val handlerExecutor = Executor { command -> handler?.post(command) }

    override fun load() {
        super.load()
        startWorker()
        val host = activity
        chooserLauncher = host.registerForActivityResult(
            ActivityResultContracts.StartIntentSenderForResult(),
        ) { result -> onChooserResult(result) }
        connectPermissionLauncher = host.registerForActivityResult(
            ActivityResultContracts.RequestPermission(),
        ) { granted -> onConnectPermissionResult(granted) }
    }

    override fun handleOnPause() {
        super.handleOnPause()
        // S10: solo con GymLab en pantalla; en pausa se desconecta y al volver reconecta.
        post { applyEffects(machine.pause()) }
    }

    override fun handleOnResume() {
        super.handleOnResume()
        post { applyEffects(machine.resume(hasDevice(), canConnectNow())) }
    }

    override fun handleOnDestroy() {
        super.handleOnDestroy()
        val worker = handler
        val thread = handlerThread
        handler = null
        handlerThread = null
        chooserLauncher = null
        connectPermissionLauncher = null
        if (worker == null) return
        worker.post {
            retryRunnable?.let { worker.removeCallbacks(it) }
            retryRunnable = null
            closeCurrentGatt()
            abortListingOnDestroy(worker)
            val call = pendingPairCall
            pendingPairCall = null
            pairing.reset()
            permissionRequests.reset()
            if (call != null) {
                resolveOnMain(call, pairResultObject(PairResult.CANCELLED, null))
            }
            thread?.quitSafely()
        }
    }

    @PluginMethod
    fun getLiveStatus(call: PluginCall) {
        if (handler == null) {
            call.reject("Plugin no inicializado")
            return
        }
        post {
            val ctx = context.applicationContext
            val adapter = bluetoothAdapter()
            val result = JSObject()
                .put(FIELD_SUPPORTED, isSupported(ctx, adapter))
                .put(FIELD_BLUETOOTH_ON, bluetoothOn(adapter))
                .put(FIELD_PERMISSION, bluetoothPermissionGranted(ctx))
                .put(FIELD_DEVICE, if (storedAddress() == null) JSONObject.NULL else deviceObject())
                .put(FIELD_STATE, machine.state.wire)
            resolveOnMain(call, result)
        }
    }

    @PluginMethod
    fun pairDevice(call: PluginCall) {
        val showAll = call.getBoolean(FIELD_SHOW_ALL)
        if (showAll == null) {
            call.reject("$FIELD_SHOW_ALL es requerido")
            return
        }
        if (handler == null) {
            call.reject("Plugin no inicializado")
            return
        }
        post { beginPairing(call, showAll) }
    }

    @PluginMethod
    fun listConnectedDevices(call: PluginCall) {
        if (handler == null) {
            call.reject("Plugin no inicializado")
            return
        }
        post { beginListConnected(call) }
    }

    @PluginMethod
    fun pairConnected(call: PluginCall) {
        val ref = PluginArguments.string(call, FIELD_REF)
        if (ref == null) {
            call.reject("$FIELD_REF es requerido")
            return
        }
        if (handler == null) {
            call.reject("Plugin no inicializado")
            return
        }
        post { handlePairConnected(call, ref) }
    }

    @PluginMethod
    fun unpairDevice(call: PluginCall) {
        if (handler == null) {
            call.reject("Plugin no inicializado")
            return
        }
        post {
            applyEffects(machine.stop())
            cancelRetry()
            buffer.clear()
            pairing.cancel()?.let { resolvePairing(it) }
            pairing.reset()
            permissionRequests.cancelPairingWaiting()
            disassociateAllAssociations()
            prefs().edit().remove(KEY_ADDRESS).remove(KEY_NAME).apply()
            resolveOnMain(call, JSObject().put(FIELD_DEVICE, JSONObject.NULL))
        }
    }

    @PluginMethod
    fun startLive(call: PluginCall) {
        if (handler == null) {
            call.reject("Plugin no inicializado")
            return
        }
        post {
            applyEffects(machine.start(hasDevice(), canConnectNow()))
            resolveOnMain(call, JSObject().put(FIELD_STATE, machine.state.wire))
        }
    }

    @PluginMethod
    fun stopLive(call: PluginCall) {
        if (handler == null) {
            call.reject("Plugin no inicializado")
            return
        }
        post {
            applyEffects(machine.stop())
            resolveOnMain(call, JSObject().put(FIELD_STATE, machine.state.wire))
        }
    }

    @PluginMethod
    fun readLive(call: PluginCall) {
        val afterSeq = PluginArguments.nonNegativeLong(call, FIELD_AFTER_SEQ)
        if (afterSeq == null) {
            call.reject("$FIELD_AFTER_SEQ es requerido")
            return
        }
        if (handler == null) {
            call.reject("Plugin no inicializado")
            return
        }
        post {
            val samples = JSArray()
            for (sample in buffer.read(afterSeq)) {
                samples.put(
                    JSObject()
                        .put(FIELD_SEQ, sample.seq)
                        .put(FIELD_T, sample.t)
                        .put(FIELD_BPM, sample.bpm),
                )
            }
            resolveOnMain(
                call,
                JSObject()
                    .put(FIELD_STATE, machine.state.wire)
                    .put(FIELD_SAMPLES, samples),
            )
        }
    }

    // --- Vinculación (CompanionDeviceManager) ---

    private fun beginPairing(call: PluginCall, showAll: Boolean) {
        if (!pairing.begin(showAll)) {
            // Un solo pedido pendiente: este segundo no se encola ni pisa al primero.
            resolveOnMain(call, pairResultObject(PairResult.CANCELLED, null))
            return
        }
        // Si por alguna razón quedó una llamada anterior sin resolver, se cierra acá
        // para no dejar ninguna promesa colgada.
        pendingPairCall?.let { resolveOnMain(it, pairResultObject(PairResult.CANCELLED, null)) }
        pendingPairCall = call

        val ctx = context.applicationContext
        val adapter = bluetoothAdapter()
        if (!isSupported(ctx, adapter)) {
            finishPairing(PairResult.UNSUPPORTED)
            return
        }
        val sdk = Build.VERSION.SDK_INT
        if (LiveHeartRatePairing.needsRuntimePermission(sdk, bluetoothPermissionGranted(ctx))) {
            if (permissionRequests.requestPairing()) {
                launchBluetoothPermission()
            }
            return
        }
        beginSearch(showAll)
    }

    private fun launchBluetoothPermission() {
        mainHandler.post {
            val launcher = connectPermissionLauncher
            if (launcher == null) {
                post { failPermissionLaunch() }
                return@post
            }
            try {
                launcher.launch(Manifest.permission.BLUETOOTH_CONNECT)
            } catch (error: Exception) {
                post { failPermissionLaunch() }
            }
        }
    }

    private fun failPermissionLaunch() {
        val kinds = permissionRequests.complete()
        if (PermissionRequestKind.PAIRING in kinds && pairing.isPending) {
            rejectPairingUnexpected("No se pudo pedir el permiso de Bluetooth")
        }
        if (PermissionRequestKind.LISTING in kinds && listingRequests.active) {
            finishListing(
                permission = false,
                bluetoothOn = bluetoothOn(bluetoothAdapter()),
                devices = emptyList(),
            )
        }
    }

    private fun onConnectPermissionResult(granted: Boolean) {
        post {
            val kinds = permissionRequests.complete()
            if (PermissionRequestKind.PAIRING in kinds) {
                handlePairingPermissionResult(granted)
            }
            if (PermissionRequestKind.LISTING in kinds) {
                handleListingPermissionResult(granted)
            }
        }
    }

    private fun handlePairingPermissionResult(granted: Boolean) {
        if (!pairing.isPending) return
        val ctx = context.applicationContext
        val sdk = Build.VERSION.SDK_INT
        if (LiveHeartRatePairing.needsRuntimePermission(sdk, bluetoothPermissionGranted(ctx))) {
            finishPairing(PairResult.PERMISSION_DENIED)
            return
        }
        if (!granted && sdk >= 31) {
            finishPairing(PairResult.PERMISSION_DENIED)
            return
        }
        beginSearch(pairing.showAll)
    }

    private fun handleListingPermissionResult(granted: Boolean) {
        if (!listingRequests.active) return
        val ctx = context.applicationContext
        val sdk = Build.VERSION.SDK_INT
        if (!granted && sdk >= 31) {
            finishListing(
                permission = false,
                bluetoothOn = bluetoothOn(bluetoothAdapter()),
                devices = emptyList(),
            )
            return
        }
        if (LiveHeartRatePairing.needsRuntimePermission(sdk, bluetoothPermissionGranted(ctx))) {
            finishListing(
                permission = false,
                bluetoothOn = bluetoothOn(bluetoothAdapter()),
                devices = emptyList(),
            )
            return
        }
        startConnectedListing()
    }

    private fun beginSearch(showAll: Boolean) {
        val ctx = context.applicationContext
        val sdk = Build.VERSION.SDK_INT
        val adapter = bluetoothAdapter()
        val locationMode = if (LiveHeartRatePairing.locationCheckRequired(sdk)) {
            readLocationMode(ctx)
        } else {
            1
        }
        val precheck = LiveHeartRatePairing.precheck(sdk, bluetoothOn(adapter), locationMode)
        if (precheck != null) {
            finishPairing(precheck)
            return
        }
        val companion = companionManager()
        if (companion == null) {
            finishPairing(PairResult.UNSUPPORTED)
            return
        }
        val request = associationRequest(showAll)
        val callback = if (sdk >= 33) Api33AssociationCallback() else LegacyAssociationCallback()
        try {
            if (sdk >= 33) {
                companion.associate(request, handlerExecutor, callback)
            } else {
                @Suppress("DEPRECATION")
                val worker = handler
                if (worker == null) {
                    rejectPairingUnexpected("Plugin no inicializado")
                    return
                }
                companion.associate(request, callback, worker)
            }
        } catch (error: SecurityException) {
            finishPairing(PairResult.PERMISSION_DENIED)
        } catch (error: Exception) {
            rejectPairingUnexpected("No se pudo iniciar la búsqueda de dispositivos")
        }
    }

    private fun associationRequest(showAll: Boolean): AssociationRequest {
        val filterBuilder = BluetoothLeDeviceFilter.Builder()
        if (LiveHeartRatePairing.usesHeartRateFilter(showAll)) {
            val scanFilter = ScanFilter.Builder()
                .setServiceUuid(ParcelUuid(heartRateServiceUuid))
                .build()
            filterBuilder.setScanFilter(scanFilter)
        }
        return AssociationRequest.Builder()
            .addDeviceFilter(filterBuilder.build())
            .setSingleDevice(LiveHeartRatePairing.STOP_AT_FIRST_MATCH)
            .build()
    }

    // API 26-32: el sistema llama onDeviceFound con el IntentSender del selector.
    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    private open inner class LegacyAssociationCallback : CompanionDeviceManager.Callback() {
        override fun onDeviceFound(intentSender: IntentSender) {
            post { handleChooserPending(intentSender) }
        }

        override fun onFailure(error: CharSequence?) {
            post { handleAssociationFailure(error) }
        }
    }

    // API 33+: callbacks nuevos, con AssociationInfo al crear la asociación.
    @RequiresApi(33)
    private inner class Api33AssociationCallback : LegacyAssociationCallback() {
        override fun onAssociationPending(intentSender: IntentSender) {
            post { handleChooserPending(intentSender) }
        }

        override fun onAssociationCreated(associationInfo: AssociationInfo) {
            val address = associationInfo.deviceMacAddress?.toString()
            post { handleAssociationCreated(address) }
        }
    }

    private fun handleChooserPending(intentSender: IntentSender) {
        if (!pairing.chooserPending()) return
        mainHandler.post {
            val launcher = chooserLauncher
            if (launcher == null) {
                post { rejectPairingUnexpected("No se pudo mostrar el selector de dispositivos") }
                return@post
            }
            try {
                launcher.launch(IntentSenderRequest.Builder(intentSender).build())
            } catch (error: Exception) {
                post { rejectPairingUnexpected("No se pudo mostrar el selector de dispositivos") }
            }
        }
    }

    private fun handleAssociationCreated(addressFromInfo: String?) {
        val adopted = adoptAssociation(addressFromInfo)
        val result = pairing.onAssociationCreated() ?: return
        if (adopted == null) {
            resolvePairing(PairResult.NOT_FOUND)
        } else {
            resolvePairing(result)
        }
    }

    private fun handleAssociationFailure(error: CharSequence?) {
        val result = pairing.onFailure(error) ?: return
        resolvePairing(result)
    }

    private fun onChooserResult(result: ActivityResult) {
        post {
            val resultOk = result.resultCode == Activity.RESULT_OK
            var adopted: String? = null
            if (resultOk) {
                val preferred = if (Build.VERSION.SDK_INT >= 33) {
                    associationAddressFromResultApi33(result.data)
                } else {
                    null
                }
                adopted = adoptAssociation(preferred)
            }
            val flowResult = pairing.onActivityResult(resultOk)
            if (flowResult == null) {
                // Actividad recreada o resultado tardío: si fue OK, la asociación ya se
                // guardó arriba; no hay promesa pendiente que resolver.
                return@post
            }
            if (flowResult == PairResult.PAIRED && adopted == null) {
                resolvePairing(PairResult.NOT_FOUND)
            } else {
                resolvePairing(flowResult)
            }
        }
    }

    @RequiresApi(33)
    private fun associationAddressFromResultApi33(data: Intent?): String? {
        if (data == null) return null
        return try {
            @Suppress("DEPRECATION")
            val info: AssociationInfo? = data.getParcelableExtra(CompanionDeviceManager.EXTRA_ASSOCIATION)
            info?.deviceMacAddress?.toString()
        } catch (error: Exception) {
            null
        }
    }

    private fun adoptAssociation(preferredAddress: String?): String? {
        val addresses = systemAssociationAddresses()
        val previous = storedAddress()
        val picked = LiveHeartRatePairing.pickAssociationAddress(addresses, previous, preferredAddress)
            ?: return null
        storeDevice(picked)
        return picked
    }

    private fun finishPairing(result: PairResult) {
        pairing.fail(result)
        resolvePairing(result)
    }

    private fun resolvePairing(result: PairResult) {
        val call = pendingPairCall
        pendingPairCall = null
        if (call == null) return
        val device = if (result == PairResult.PAIRED && storedAddress() != null) deviceObject() else null
        resolveOnMain(call, pairResultObject(result, device))
    }

    private fun rejectPairingUnexpected(message: String) {
        pairing.reset()
        val call = pendingPairCall
        pendingPairCall = null
        if (call != null) rejectOnMain(call, message)
    }

    private fun pairResultObject(result: PairResult, device: JSObject?): JSObject =
        JSObject()
            .put(FIELD_RESULT, result.wire)
            .put(FIELD_DEVICE, device ?: JSONObject.NULL)

    private fun deviceObject(): JSObject = JSObject().put(FIELD_NAME, storedName())

    private fun systemAssociationAddresses(): List<String> {
        val companion = companionManager() ?: return emptyList()
        return try {
            if (Build.VERSION.SDK_INT >= 33) {
                companion.myAssociations.mapNotNull { it.deviceMacAddress?.toString() }
            } else {
                @Suppress("DEPRECATION")
                companion.associations
            }
        } catch (error: SecurityException) {
            emptyList()
        } catch (error: Exception) {
            emptyList()
        }
    }

    private fun disassociateAllAssociations() {
        val companion = companionManager() ?: return
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                for (info in companion.myAssociations) {
                    try {
                        companion.disassociate(info.id)
                    } catch (error: Exception) {
                        // Asociación ya removida o sin permiso: se olvida localmente igual.
                    }
                }
            } else {
                @Suppress("DEPRECATION")
                for (address in companion.associations) {
                    try {
                        @Suppress("DEPRECATION")
                        companion.disassociate(address)
                    } catch (error: Exception) {
                    }
                }
            }
        } catch (error: SecurityException) {
        } catch (error: Exception) {
        }
    }

    private fun disassociateAddress(address: String) {
        val companion = companionManager() ?: return
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                for (info in companion.myAssociations) {
                    val infoAddress = info.deviceMacAddress?.toString() ?: continue
                    if (infoAddress.equals(address, ignoreCase = true)) {
                        companion.disassociate(info.id)
                        return
                    }
                }
            } else {
                @Suppress("DEPRECATION")
                val match = companion.associations.firstOrNull { it.equals(address, ignoreCase = true) }
                if (match != null) {
                    @Suppress("DEPRECATION")
                    companion.disassociate(match)
                }
            }
        } catch (error: SecurityException) {
        } catch (error: Exception) {
        }
    }

    private fun storeDevice(address: String, preferredName: String? = null) {
        val normalized = LiveHeartRatePairing.normalizeAddress(address)
        if (normalized.isEmpty()) return
        val previous = storedAddress()
        // El nombre de la lista ya viene del dispositivo; si falta, se intenta resolver.
        val resolvedName = preferredName?.takeIf { it.isNotBlank() } ?: resolveDeviceName(normalized)
        val fallbackName = if (previous == normalized) storedName() else ""
        val name = resolvedName ?: fallbackName
        prefs().edit()
            .putString(KEY_ADDRESS, normalized)
            .putString(KEY_NAME, name)
            .apply()
        LiveHeartRateConnected.associationToRemove(previous, normalized)
            ?.let { disassociateAddress(it) }
    }

    // --- Ya conectados primero (T9b) ---

    private fun beginListConnected(call: PluginCall) {
        pendingListCalls.add(call)
        if (!listingRequests.request()) return
        val ctx = context.applicationContext
        val adapter = bluetoothAdapter()
        if (!isSupported(ctx, adapter)) {
            finishListing(
                permission = bluetoothPermissionGranted(ctx),
                bluetoothOn = bluetoothOn(adapter),
                devices = emptyList(),
            )
            return
        }
        val sdk = Build.VERSION.SDK_INT
        if (LiveHeartRatePairing.needsRuntimePermission(sdk, bluetoothPermissionGranted(ctx))) {
            if (permissionRequests.requestListing()) {
                launchBluetoothPermission()
            }
            return
        }
        startConnectedListing()
    }

    private fun startConnectedListing() {
        val ctx = context.applicationContext
        val adapter = bluetoothAdapter()
        if (!bluetoothPermissionGranted(ctx)) {
            finishListing(permission = false, bluetoothOn = bluetoothOn(adapter), devices = emptyList())
            return
        }
        if (!bluetoothOn(adapter)) {
            finishListing(permission = true, bluetoothOn = false, devices = emptyList())
            return
        }
        val manager = bluetoothManager()
        if (manager == null || adapter == null) {
            finishListing(permission = true, bluetoothOn = false, devices = emptyList())
            return
        }
        val connected = try {
            @Suppress("DEPRECATION")
            manager.getConnectedDevices(BluetoothProfile.GATT)
        } catch (error: SecurityException) {
            finishListing(permission = false, bluetoothOn = bluetoothOn(adapter), devices = emptyList())
            return
        } catch (error: Exception) {
            rejectPendingListCalls("No se pudieron consultar los dispositivos conectados")
            return
        }
        val inputs = ArrayList<ConnectedDeviceInput>(connected.size)
        for (device in connected) {
            val address = try {
                device.address ?: ""
            } catch (error: SecurityException) {
                ""
            } catch (error: Exception) {
                ""
            }
            if (address.isBlank()) continue
            val name = try {
                device.name ?: ""
            } catch (error: SecurityException) {
                ""
            } catch (error: Exception) {
                ""
            }
            inputs += ConnectedDeviceInput(address = address, name = name)
        }
        val targets = LiveHeartRateConnected.targets(inputs, connectedRefs)
        if (targets.isEmpty()) {
            finishListing(permission = true, bluetoothOn = bluetoothOn(adapter), devices = emptyList())
            return
        }
        val run = ConnectedListingRun(targets)
        listingRun = run
        applyProbeActions(run, run.begin())
    }

    private fun handlePairConnected(call: PluginCall, ref: String) {
        val ctx = context.applicationContext
        val adapter = bluetoothAdapter()
        val result = LiveHeartRateConnected.pairConnectedResult(
            ref = ref,
            registry = connectedRefs,
            permissionGranted = bluetoothPermissionGranted(ctx),
            bluetoothOn = bluetoothOn(adapter),
        )
        if (result == PairConnectedResult.PAIRED) {
            val entry = connectedRefs.resolve(ref)
            if (entry == null) {
                resolveOnMain(call, pairConnectedObject(PairConnectedResult.NOT_FOUND, null))
                return
            }
            storeDevice(entry.address, entry.name)
        }
        val device = if (result == PairConnectedResult.PAIRED && storedAddress() != null) {
            deviceObject()
        } else {
            null
        }
        resolveOnMain(call, pairConnectedObject(result, device))
    }

    private fun pairConnectedObject(result: PairConnectedResult, device: JSObject?): JSObject =
        JSObject()
            .put(FIELD_RESULT, result.wire)
            .put(FIELD_DEVICE, device ?: JSONObject.NULL)

    private fun applyProbeActions(run: ConnectedListingRun, actions: List<ConnectedProbeAction>) {
        for (action in actions) {
            when (action) {
                is ConnectedProbeAction.Close -> closeProbeClient(action.attempt)
                is ConnectedProbeAction.Connect -> startProbe(run, action)
                is ConnectedProbeAction.Done -> {
                    finishListing(
                        permission = bluetoothPermissionGranted(context.applicationContext),
                        bluetoothOn = bluetoothOn(bluetoothAdapter()),
                        devices = action.devices,
                        permissionLost = action.permissionLost,
                    )
                }
            }
        }
    }

    private fun startProbe(run: ConnectedListingRun, action: ConnectedProbeAction.Connect) {
        val ctx = context.applicationContext
        val adapter = bluetoothAdapter()
        if (!bluetoothPermissionGranted(ctx)) {
            applyProbeActions(run, run.onPermissionLost(action.attempt))
            return
        }
        if (adapter == null || !bluetoothOn(adapter)) {
            applyProbeActions(run, run.onBluetoothOff())
            return
        }
        val device = try {
            adapter.getRemoteDevice(action.target.address)
        } catch (error: SecurityException) {
            if (bluetoothPermissionGranted(ctx)) {
                applyProbeActions(run, run.onProbeFailure(action.attempt))
            } else {
                applyProbeActions(run, run.onPermissionLost(action.attempt))
            }
            return
        } catch (error: Exception) {
            applyProbeActions(run, run.onProbeFailure(action.attempt))
            return
        }
        val opened = try {
            // autoConnect=false y TRANSPORT_LE; reutiliza el enlace abierto sin
            // suscribir ni escribir, y el close final es solo de este cliente.
            device.connectGatt(ctx, false, ProbeCallbacks(action.attempt), BluetoothDevice.TRANSPORT_LE)
        } catch (error: SecurityException) {
            if (bluetoothPermissionGranted(ctx)) {
                applyProbeActions(run, run.onProbeFailure(action.attempt))
            } else {
                applyProbeActions(run, run.onPermissionLost(action.attempt))
            }
            return
        } catch (error: Exception) {
            applyProbeActions(run, run.onProbeFailure(action.attempt))
            return
        }
        if (opened == null) {
            applyProbeActions(run, run.onProbeFailure(action.attempt))
            return
        }
        probeClient = opened
        probeAttempt = action.attempt
        probeServicesRequested = false
        scheduleProbeTimeout(action.attempt, action.timeoutMs)
    }

    private fun scheduleProbeTimeout(attempt: Long, delayMs: Long) {
        cancelProbeTimeout()
        val worker = handler ?: return
        val runnable = Runnable {
            probeTimeout = null
            if (probeAttempt != attempt) return@Runnable
            val run = listingRun ?: return@Runnable
            applyProbeActions(run, run.onTimeout(attempt))
        }
        probeTimeout = runnable
        worker.postDelayed(runnable, delayMs)
    }

    private fun cancelProbeTimeout() {
        val runnable = probeTimeout ?: return
        probeTimeout = null
        handler?.removeCallbacks(runnable)
    }

    private fun closeProbeClient(attempt: Long) {
        if (probeAttempt != 0L && probeAttempt != attempt) return
        cancelProbeTimeout()
        closeProbeClientRaw()
    }

    private fun closeProbeClientRaw() {
        val client = probeClient
        probeClient = null
        probeAttempt = 0L
        probeServicesRequested = false
        if (client == null) return
        try {
            client.disconnect()
        } catch (error: Exception) {
        }
        try {
            client.close()
        } catch (error: Exception) {
        }
    }

    private fun abortListingOnDestroy(worker: Handler) {
        permissionRequests.reset()
        probeTimeout?.let { worker.removeCallbacks(it) }
        probeTimeout = null
        closeProbeClientRaw()
        listingRun = null
        listingRequests.reset()
        val calls = pendingListCalls.toList()
        pendingListCalls.clear()
        for (call in calls) {
            resolveOnMain(call, listResultObject(false, false, emptyList()))
        }
    }

    private fun finishListing(
        permission: Boolean,
        bluetoothOn: Boolean,
        devices: List<ConnectedDeviceResult>,
        permissionLost: Boolean = false,
    ) {
        cancelProbeTimeout()
        closeProbeClientRaw()
        listingRun = null
        val calls = pendingListCalls.toList()
        pendingListCalls.clear()
        listingRequests.takeWaitingCalls()
        listingRequests.finish()
        val effectivePermission = permission && !permissionLost
        val list = if (effectivePermission) devices else emptyList()
        for (call in calls) {
            resolveOnMain(call, listResultObject(effectivePermission, bluetoothOn, list))
        }
    }

    private fun rejectPendingListCalls(message: String) {
        cancelProbeTimeout()
        closeProbeClientRaw()
        listingRun = null
        val calls = pendingListCalls.toList()
        pendingListCalls.clear()
        listingRequests.reset()
        for (call in calls) rejectOnMain(call, message)
    }

    private fun listResultObject(
        permission: Boolean,
        bluetoothOn: Boolean,
        devices: List<ConnectedDeviceResult>,
    ): JSObject {
        val array = JSArray()
        for (device in devices) {
            array.put(
                JSObject()
                    .put(FIELD_REF, device.ref)
                    .put(FIELD_NAME, device.name)
                    .put(FIELD_HEART_RATE, device.heartRate.wire),
            )
        }
        return JSObject()
            .put(FIELD_PERMISSION, permission)
            .put(FIELD_BLUETOOTH_ON, bluetoothOn)
            .put(FIELD_DEVICES, array)
    }

    private inner class ProbeCallbacks(private val attempt: Long) : BluetoothGattCallback() {
        private fun isCurrent(gatt: BluetoothGatt): Boolean =
            probeClient === gatt &&
                probeAttempt == attempt &&
                listingRun?.currentAttempt == attempt

        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
            post {
                if (!isCurrent(gatt)) return@post
                val run = listingRun ?: return@post
                if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                    if (probeServicesRequested) return@post
                    probeServicesRequested = true
                    try {
                        if (!gatt.discoverServices()) {
                            applyProbeActions(run, run.onProbeFailure(attempt))
                        }
                    } catch (error: SecurityException) {
                        if (bluetoothPermissionGranted(context.applicationContext)) {
                            applyProbeActions(run, run.onProbeFailure(attempt))
                        } else {
                            applyProbeActions(run, run.onPermissionLost(attempt))
                        }
                    } catch (error: Exception) {
                        applyProbeActions(run, run.onProbeFailure(attempt))
                    }
                } else {
                    applyProbeActions(run, run.onProbeFailure(attempt))
                }
            }
        }

        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
            post {
                if (!isCurrent(gatt)) return@post
                val run = listingRun ?: return@post
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    applyProbeActions(run, run.onProbeFailure(attempt))
                    return@post
                }
                val hasService = try {
                    gatt.getService(heartRateServiceUuid) != null
                } catch (error: SecurityException) {
                    if (bluetoothPermissionGranted(context.applicationContext)) {
                        applyProbeActions(run, run.onProbeFailure(attempt))
                    } else {
                        applyProbeActions(run, run.onPermissionLost(attempt))
                    }
                    return@post
                } catch (error: Exception) {
                    applyProbeActions(run, run.onProbeFailure(attempt))
                    return@post
                }
                applyProbeActions(run, run.onServicesDiscovered(attempt, hasService))
            }
        }
    }

    private fun resolveDeviceName(address: String): String? = try {
        bluetoothAdapter()?.getRemoteDevice(address)?.name?.takeIf { it.isNotBlank() }
    } catch (error: SecurityException) {
        null
    } catch (error: IllegalArgumentException) {
        null
    } catch (error: Exception) {
        null
    }

    @Suppress("DEPRECATION")
    private fun readLocationMode(ctx: Context): Int = try {
        Settings.Secure.getInt(ctx.contentResolver, Settings.Secure.LOCATION_MODE)
    } catch (error: Settings.SettingNotFoundException) {
        Settings.Secure.LOCATION_MODE_OFF
    } catch (error: Exception) {
        Settings.Secure.LOCATION_MODE_OFF
    }

    // --- Conexión GATT (pulso en vivo) ---

    private fun applyEffects(effects: List<LiveConnectionEffect>) {
        for (effect in effects) {
            when (effect) {
                is LiveConnectionEffect.CloseGatt -> closeCurrentGatt()
                is LiveConnectionEffect.CancelRetry -> cancelRetry()
                is LiveConnectionEffect.ScheduleRetry -> scheduleRetry(effect.delayMs)
                is LiveConnectionEffect.Connect -> connectAttempt(effect.attempt)
            }
        }
    }

    private fun connectAttempt(attempt: Long) {
        val ctx = context.applicationContext
        if (!bluetoothPermissionGranted(ctx)) {
            applyEffects(machine.onPermissionRevoked())
            return
        }
        val adapter = bluetoothAdapter()
        val address = storedAddress()
        if (adapter == null || address == null) {
            applyEffects(machine.onGattFailure(attempt, -1))
            return
        }
        try {
            val device = adapter.getRemoteDevice(address)
            // autoConnect=false primero: conexión directa y reintento controlado acá.
            val opened = device.connectGatt(ctx, false, GattCallbacks(attempt), BluetoothDevice.TRANSPORT_LE)
            if (opened == null) {
                applyEffects(machine.onGattFailure(attempt, -1))
                return
            }
            gatt = opened
            gattAttempt = attempt
        } catch (error: SecurityException) {
            applyEffects(machine.onPermissionRevoked())
        } catch (error: IllegalArgumentException) {
            applyEffects(machine.onGattFailure(attempt, -1))
        } catch (error: Exception) {
            applyEffects(machine.onGattFailure(attempt, -1))
        }
    }

    private fun closeCurrentGatt() {
        val current = gatt ?: return
        gatt = null
        gattAttempt = 0L
        try {
            current.disconnect()
        } catch (error: Exception) {
        }
        try {
            current.close()
        } catch (error: Exception) {
        }
    }

    private fun scheduleRetry(delayMs: Long) {
        cancelRetry()
        val worker = handler ?: return
        val runnable = Runnable {
            retryRunnable = null
            applyEffects(machine.retryDue(hasDevice(), canConnectNow()))
        }
        retryRunnable = runnable
        worker.postDelayed(runnable, delayMs)
    }

    private fun cancelRetry() {
        val runnable = retryRunnable ?: return
        retryRunnable = null
        handler?.removeCallbacks(runnable)
    }

    private fun discoverServices(gatt: BluetoothGatt, attempt: Long) {
        try {
            if (!gatt.discoverServices()) {
                applyEffects(machine.onGattFailure(attempt, -1))
            }
        } catch (error: SecurityException) {
            applyEffects(machine.onPermissionRevoked())
        } catch (error: Exception) {
            applyEffects(machine.onGattFailure(attempt, -1))
        }
    }

    @Suppress("DEPRECATION")
    private fun enableHeartRateNotifications(gatt: BluetoothGatt, attempt: Long) {
        val service = gatt.getService(heartRateServiceUuid)
        val characteristic = service?.getCharacteristic(heartRateMeasurementUuid)
        if (service == null || characteristic == null) {
            // Vinculado con showAll a un dispositivo sin 0x180D: estado honesto
            // 'noHeartRate', sin reintentos en bucle.
            applyEffects(machine.onServiceMissing(attempt))
            return
        }
        try {
            if (!gatt.setCharacteristicNotification(characteristic, true)) {
                applyEffects(machine.onGattFailure(attempt, -1))
                return
            }
            val cccd = characteristic.getDescriptor(cccdUuid)
            if (cccd == null) {
                applyEffects(machine.onServiceMissing(attempt))
                return
            }
            val started = if (Build.VERSION.SDK_INT >= 33) {
                gatt.writeDescriptor(cccd, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) ==
                    BluetoothStatusCodes.SUCCESS
            } else {
                cccd.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                gatt.writeDescriptor(cccd)
            }
            if (!started) applyEffects(machine.onGattFailure(attempt, -1))
        } catch (error: SecurityException) {
            applyEffects(machine.onPermissionRevoked())
        } catch (error: Exception) {
            applyEffects(machine.onGattFailure(attempt, -1))
        }
    }

    private fun acceptMeasurement(value: ByteArray?) {
        val measurement = HeartRateMeasurementParser.parse(value) ?: return
        if (!LiveHeartRateFilter.accepts(measurement)) return
        buffer.add(System.currentTimeMillis(), measurement.bpm)
    }

    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    private inner class GattCallbacks(private val attempt: Long) : BluetoothGattCallback() {
        private fun isCurrent(gatt: BluetoothGatt): Boolean =
            gatt === this@GymLabHeartRatePlugin.gatt &&
                gattAttempt == attempt &&
                machine.isCurrentAttempt(attempt)

        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
            post {
                if (!isCurrent(gatt)) return@post
                when {
                    newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS ->
                        discoverServices(gatt, attempt)
                    newState == BluetoothProfile.STATE_DISCONNECTED ->
                        applyEffects(machine.onDisconnected(attempt))
                    status != BluetoothGatt.GATT_SUCCESS ->
                        applyEffects(machine.onGattFailure(attempt, status))
                }
            }
        }

        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
            post {
                if (!isCurrent(gatt)) return@post
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    applyEffects(machine.onGattFailure(attempt, status))
                    return@post
                }
                enableHeartRateNotifications(gatt, attempt)
            }
        }

        override fun onDescriptorWrite(
            gatt: BluetoothGatt,
            descriptor: BluetoothGattDescriptor,
            status: Int,
        ) {
            post {
                if (!isCurrent(gatt)) return@post
                if (descriptor.uuid != cccdUuid) return@post
                if (status == BluetoothGatt.GATT_SUCCESS) {
                    applyEffects(machine.onNotificationsEnabled(attempt))
                } else {
                    applyEffects(machine.onGattFailure(attempt, status))
                }
            }
        }

        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray,
        ) {
            post {
                if (!isCurrent(gatt)) return@post
                acceptMeasurement(value)
            }
        }

        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
        ) {
            val value = characteristic.value
            post {
                if (!isCurrent(gatt)) return@post
                acceptMeasurement(value)
            }
        }
    }

    // --- Utilidades de plataforma ---

    private fun startWorker() {
        if (handler != null) return
        val thread = HandlerThread("GymLabHeartRate")
        thread.start()
        handlerThread = thread
        handler = Handler(thread.looper)
    }

    private fun post(block: () -> Unit) {
        handler?.post { block() }
    }

    private fun resolveOnMain(call: PluginCall, result: JSObject) {
        mainHandler.post {
            try {
                call.resolve(result)
            } catch (error: Exception) {
                // El puente pudo quedar destruido tras una recreación: no hay promesa viva.
            }
        }
    }

    private fun rejectOnMain(call: PluginCall, message: String) {
        mainHandler.post {
            try {
                call.reject(message)
            } catch (error: Exception) {
            }
        }
    }

    private fun prefs(): SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun storedAddress(): String? =
        prefs().getString(KEY_ADDRESS, null)?.trim()?.takeIf { it.isNotEmpty() }

    private fun storedName(): String = prefs().getString(KEY_NAME, "") ?: ""

    private fun hasDevice(): Boolean = storedAddress() != null

    private fun bluetoothManager(): BluetoothManager? = try {
        context.applicationContext
            .getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    } catch (error: Exception) {
        null
    }

    private fun bluetoothAdapter(): BluetoothAdapter? = try {
        bluetoothManager()?.adapter
    } catch (error: Exception) {
        null
    }

    private fun companionManager(): CompanionDeviceManager? = try {
        context.applicationContext
            .getSystemService(Context.COMPANION_DEVICE_SERVICE) as? CompanionDeviceManager
    } catch (error: Exception) {
        null
    }

    private fun hasBluetoothLe(ctx: Context): Boolean = try {
        ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)
    } catch (error: Exception) {
        false
    }

    private fun hasCompanionSupport(ctx: Context): Boolean {
        val manager = companionManager()
        val feature = try {
            ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_COMPANION_DEVICE_SETUP)
        } catch (error: Exception) {
            false
        }
        return manager != null && feature
    }

    private fun isSupported(ctx: Context, adapter: BluetoothAdapter?): Boolean =
        LiveHeartRatePairing.isSupported(
            sdkInt = Build.VERSION.SDK_INT,
            hasBluetoothAdapter = adapter != null,
            hasBluetoothLe = hasBluetoothLe(ctx),
            hasCompanion = hasCompanionSupport(ctx),
        )

    private fun bluetoothOn(adapter: BluetoothAdapter?): Boolean {
        if (adapter == null) return false
        return try {
            adapter.isEnabled
        } catch (error: SecurityException) {
            false
        } catch (error: Exception) {
            false
        }
    }

    private fun checkPermission(ctx: Context, permission: String): Boolean = try {
        ctx.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED
    } catch (error: Exception) {
        false
    }

    private fun bluetoothPermissionGranted(ctx: Context): Boolean {
        val sdk = Build.VERSION.SDK_INT
        val connectGranted = if (sdk >= 31) {
            checkPermission(ctx, Manifest.permission.BLUETOOTH_CONNECT)
        } else {
            false
        }
        val legacyGranted = checkPermission(ctx, Manifest.permission.BLUETOOTH)
        return LiveHeartRatePairing.hasBluetoothPermission(sdk, connectGranted, legacyGranted)
    }

    private fun canConnectNow(): Boolean {
        val ctx = context.applicationContext
        return bluetoothPermissionGranted(ctx) && bluetoothOn(bluetoothAdapter())
    }
}
