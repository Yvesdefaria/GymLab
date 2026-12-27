// Propósito: decisiones puras de «Ya conectados primero»: selección de hasta 5 dispositivos únicos con refs opacos sin dirección, comprobación 0x180D sí/no/desconocido con timeout de 3 s y cierre del cliente incluso al agotarse, callbacks tardíos o duplicados ignorados, Bluetooth apagado o permiso revocado a mitad, una lista por vez y concurrencia con pairDevice/listConnectedDevices.
// Cubre: Fase 161 T9b (S3, S9)
package com.gymlab.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveHeartRateConnectedTest {
    private fun actionClose(attempt: Long) = ConnectedProbeAction.Close(attempt)

    private fun assertConnect(
        action: ConnectedProbeAction,
        attempt: Long,
        ref: String,
        timeoutMs: Long = LiveHeartRateConnected.CHECK_TIMEOUT_MS,
    ) {
        val connect = action as ConnectedProbeAction.Connect
        assertEquals(attempt, connect.attempt)
        assertEquals(ref, connect.target.ref)
        assertEquals(timeoutMs, connect.timeoutMs)
    }

    @Test
    fun elige_como_maximo_cinco_dispositivos_unicos_y_refs_opacos_sin_direccion() {
        val registry = ConnectedRefRegistry()
        val inputs = listOf(
            ConnectedDeviceInput("AA:BB:CC:DD:EE:01", "Uno"),
            ConnectedDeviceInput(" aa:bb:cc:dd:ee:01 ", "Duplicado"),
            ConnectedDeviceInput("AA:BB:CC:DD:EE:02", ""),
            ConnectedDeviceInput("AA:BB:CC:DD:EE:03", "Tres"),
            ConnectedDeviceInput("AA:BB:CC:DD:EE:04", "Cuatro"),
            ConnectedDeviceInput("AA:BB:CC:DD:EE:05", "Cinco"),
            ConnectedDeviceInput("AA:BB:CC:DD:EE:06", "Sexto"),
        )
        val targets = LiveHeartRateConnected.targets(inputs, registry)
        assertEquals(5, targets.size)
        assertEquals(listOf("Uno", "", "Tres", "Cuatro", "Cinco"), targets.map { it.name })
        assertEquals(
            listOf("AA:BB:CC:DD:EE:01", "AA:BB:CC:DD:EE:02", "AA:BB:CC:DD:EE:03", "AA:BB:CC:DD:EE:04", "AA:BB:CC:DD:EE:05"),
            targets.map { it.address },
        )
        val refs = targets.map { it.ref }
        assertEquals(5, refs.toSet().size)
        for (target in targets) {
            assertFalse("ref no puede ser la dirección", target.ref.equals(target.address, ignoreCase = true))
            assertFalse("ref no puede contener ':'", target.ref.contains(':'))
            assertEquals(target.address, registry.resolve(target.ref)?.address)
            assertEquals(target.name, registry.resolve(target.ref)?.name)
        }
        // El mismo dispositivo conserva su ref opaco dentro del proceso.
        val again = LiveHeartRateConnected.targets(
            listOf(ConnectedDeviceInput("AA:BB:CC:DD:EE:01", "Uno")),
            registry,
        )
        assertEquals(refs.first(), again.single().ref)
        // La dirección vacía no entra y un ref desconocido no resuelve.
        assertTrue(
            LiveHeartRateConnected.targets(listOf(ConnectedDeviceInput("  ", "X")), registry).isEmpty(),
        )
        assertNull(registry.resolve("no-existe"))
    }

    @Test
    fun agrega_si_no_desconocido_por_dispositivo_con_timeout_de_3s_y_cierra_cada_cliente() {
        assertEquals(5, LiveHeartRateConnected.MAX_DEVICES)
        assertEquals(3_000L, LiveHeartRateConnected.CHECK_TIMEOUT_MS)
        val registry = ConnectedRefRegistry()
        val targets = LiveHeartRateConnected.targets(
            listOf(
                ConnectedDeviceInput("AA:BB:CC:DD:EE:01", "Comparte"),
                ConnectedDeviceInput("AA:BB:CC:DD:EE:02", "No comparte"),
                ConnectedDeviceInput("AA:BB:CC:DD:EE:03", "Timeout"),
                ConnectedDeviceInput("AA:BB:CC:DD:EE:04", "Fallo"),
            ),
            registry,
        )
        val run = ConnectedListingRun(targets)
        val first = run.begin().single() as ConnectedProbeAction.Connect
        assertEquals(1L, first.attempt)
        assertEquals(3_000L, first.timeoutMs)
        assertEquals("Comparte", first.target.name)

        // 0x180D presente -> yes; cierra el cliente antes de pasar al siguiente.
        val secondStep = run.onServicesDiscovered(1L, hasHeartRateService = true)
        assertEquals(2, secondStep.size)
        assertEquals(actionClose(1L), secondStep[0])
        assertConnect(secondStep[1], 2L, targets[1].ref)
        // Callback duplicado o tardío del intento 1 se ignora.
        assertTrue(run.onServicesDiscovered(1L, hasHeartRateService = false).isEmpty())
        assertTrue(run.onTimeout(1L).isEmpty())

        // Servicios leídos sin 0x180D -> no.
        val thirdStep = run.onServicesDiscovered(2L, hasHeartRateService = false)
        assertEquals(2, thirdStep.size)
        assertEquals(actionClose(2L), thirdStep[0])
        assertConnect(thirdStep[1], 3L, targets[2].ref)
        assertTrue(run.onServicesDiscovered(2L, hasHeartRateService = true).isEmpty())
        assertTrue(run.onProbeFailure(2L).isEmpty())

        // Sin respuesta en 3 s -> desconocido y cierra el cliente por timeout.
        val fourthStep = run.onTimeout(3L)
        assertEquals(2, fourthStep.size)
        assertEquals(actionClose(3L), fourthStep[0])
        assertConnect(fourthStep[1], 4L, targets[3].ref)
        assertTrue(run.onServicesDiscovered(3L, hasHeartRateService = true).isEmpty())
        assertTrue(run.onTimeout(3L).isEmpty())

        // Fallo de conexión -> desconocido; al ser el último, cierra y termina.
        val done = run.onProbeFailure(4L)
        assertEquals(2, done.size)
        assertEquals(actionClose(4L), done[0])
        val finished = done[1] as ConnectedProbeAction.Done
        assertFalse(finished.permissionLost)
        assertEquals(
            listOf(
                ConnectedDeviceResult(targets[0].ref, "Comparte", ConnectedHeartRateSupport.YES),
                ConnectedDeviceResult(targets[1].ref, "No comparte", ConnectedHeartRateSupport.NO),
                ConnectedDeviceResult(targets[2].ref, "Timeout", ConnectedHeartRateSupport.UNKNOWN),
                ConnectedDeviceResult(targets[3].ref, "Fallo", ConnectedHeartRateSupport.UNKNOWN),
            ),
            finished.devices,
        )
        // Callbacks posteriores al final no producen nada.
        assertTrue(run.onServicesDiscovered(4L, true).isEmpty())
        assertTrue(run.onProbeFailure(4L).isEmpty())
        assertTrue(run.onTimeout(4L).isEmpty())
        assertTrue(run.onBluetoothOff().isEmpty())
    }

    @Test
    fun bluetooth_apagado_a_mitad_cierra_el_cliente_y_deja_los_restantes_desconocidos() {
        val registry = ConnectedRefRegistry()
        val targets = LiveHeartRateConnected.targets(
            listOf(
                ConnectedDeviceInput("AA:BB:CC:DD:EE:01", "Uno"),
                ConnectedDeviceInput("AA:BB:CC:DD:EE:02", "Dos"),
                ConnectedDeviceInput("AA:BB:CC:DD:EE:03", "Tres"),
            ),
            registry,
        )
        val run = ConnectedListingRun(targets)
        run.begin()
        run.onServicesDiscovered(1L, true)
        val actions = run.onBluetoothOff()
        assertEquals(actionClose(2L), actions[0])
        val done = actions[1] as ConnectedProbeAction.Done
        assertFalse(done.permissionLost)
        assertEquals(
            listOf(
                ConnectedHeartRateSupport.YES,
                ConnectedHeartRateSupport.UNKNOWN,
                ConnectedHeartRateSupport.UNKNOWN,
            ),
            done.devices.map { it.heartRate },
        )
        assertTrue(run.isFinished)
        assertTrue(run.onServicesDiscovered(2L, true).isEmpty())
    }

    @Test
    fun permiso_revocado_a_mitad_cierra_el_cliente_y_marca_permission_lost() {
        val registry = ConnectedRefRegistry()
        val targets = LiveHeartRateConnected.targets(
            listOf(ConnectedDeviceInput("AA:BB:CC:DD:EE:01", "Uno")),
            registry,
        )
        val run = ConnectedListingRun(targets)
        run.begin()
        val actions = run.onPermissionLost(1L)
        assertEquals(actionClose(1L), actions[0])
        val done = actions[1] as ConnectedProbeAction.Done
        assertTrue(done.permissionLost)
        assertTrue(run.onServicesDiscovered(1L, true).isEmpty())
        assertTrue(run.onPermissionLost(1L).isEmpty())
    }

    @Test
    fun pair_connected_decide_permiso_bluetooth_ref_conocido_y_resultado_del_contrato() {
        val registry = ConnectedRefRegistry()
        val ref = registry.refFor("AA:BB:CC:DD:EE:01", "EF18")!!
        assertEquals("paired", PairConnectedResult.PAIRED.wire)
        assertEquals("notFound", PairConnectedResult.NOT_FOUND.wire)
        assertEquals("bluetoothOff", PairConnectedResult.BLUETOOTH_OFF.wire)
        assertEquals("permissionDenied", PairConnectedResult.PERMISSION_DENIED.wire)

        assertEquals(
            PairConnectedResult.PERMISSION_DENIED,
            LiveHeartRateConnected.pairConnectedResult(ref, registry, permissionGranted = false, bluetoothOn = true),
        )
        assertEquals(
            PairConnectedResult.BLUETOOTH_OFF,
            LiveHeartRateConnected.pairConnectedResult(ref, registry, permissionGranted = true, bluetoothOn = false),
        )
        assertEquals(
            PairConnectedResult.NOT_FOUND,
            LiveHeartRateConnected.pairConnectedResult("otro-ref", registry, permissionGranted = true, bluetoothOn = true),
        )
        assertEquals(
            PairConnectedResult.NOT_FOUND,
            LiveHeartRateConnected.pairConnectedResult("", registry, permissionGranted = true, bluetoothOn = true),
        )
        assertEquals(
            PairConnectedResult.PAIRED,
            LiveHeartRateConnected.pairConnectedResult(ref, registry, permissionGranted = true, bluetoothOn = true),
        )
    }

    @Test
    fun reemplazar_el_dispositivo_quita_solo_la_asociacion_anterior_si_cambio() {
        assertEquals("AA:BB:CC:DD:EE:01", LiveHeartRateConnected.associationToRemove("aa:bb:cc:dd:ee:01 ", "AA:BB:CC:DD:EE:02"))
        assertNull(LiveHeartRateConnected.associationToRemove("AA:BB:CC:DD:EE:01", "aa:bb:cc:dd:ee:01"))
        assertNull(LiveHeartRateConnected.associationToRemove(null, "AA:BB:CC:DD:EE:02"))
        assertNull(LiveHeartRateConnected.associationToRemove("   ", "AA:BB:CC:DD:EE:02"))
    }

    @Test
    fun una_lista_por_vez_y_llamadas_concurrentes_comparten_el_mismo_resultado() {
        val requests = ConnectedListingRequests()
        assertTrue(requests.request())
        assertTrue(requests.active)
        assertEquals(1, requests.waitingCalls) // la primera llamada espera el resultado
        // Una segunda llamada mientras la lista está activa no arranca otra comprobación.
        assertFalse(requests.request())
        assertEquals(2, requests.waitingCalls)
        assertEquals(2, requests.takeWaitingCalls())
        assertEquals(0, requests.waitingCalls)
        requests.finish()
        assertFalse(requests.active)
        // Terminada la anterior, una llamada nueva sí inicia otra lista.
        assertTrue(requests.request())
        assertEquals(1, requests.waitingCalls)
        requests.reset()
        assertFalse(requests.active)
        assertEquals(0, requests.waitingCalls)
    }

    @Test
    fun pair_device_y_list_connected_concurrentes_no_pisan_estado_y_comparten_un_solo_dialogo() {
        val pairing = PairingFlow()
        val lists = ConnectedListingRequests()
        val permissions = BluetoothPermissionRequests()

        // pairDevice y listConnectedDevices pueden estar pendientes a la vez.
        assertTrue(pairing.begin(showAll = false))
        assertTrue(lists.request())
        assertFalse(lists.request())

        // Ambos necesitan permiso: se lanza un solo diálogo y ambos quedan esperando.
        assertTrue(permissions.requestPairing())
        assertFalse(permissions.requestListing())
        assertTrue(permissions.pairingWaiting)
        assertTrue(permissions.listingWaiting)
        assertTrue(permissions.inFlight)
        assertEquals(
            listOf(PermissionRequestKind.PAIRING, PermissionRequestKind.LISTING),
            permissions.complete(),
        )
        assertFalse(permissions.inFlight)
        // El resultado del diálogo no termina ni la búsqueda ni la lista por sí solo.
        assertTrue(pairing.isPending)
        assertTrue(lists.active)

        // Cancelar una espera de pairing no borra la de lista.
        assertTrue(permissions.requestPairing())
        assertFalse(permissions.requestListing())
        permissions.cancelPairingWaiting()
        assertFalse(permissions.pairingWaiting)
        assertTrue(permissions.listingWaiting)
        assertEquals(listOf(PermissionRequestKind.LISTING), permissions.complete())
        permissions.reset()
        assertFalse(permissions.inFlight)
        assertFalse(permissions.pairingWaiting)
        assertFalse(permissions.listingWaiting)

        // Nuevo pedido de lista tras terminar la anterior vuelve a lanzar diálogo.
        lists.finish()
        assertTrue(lists.request())
        assertTrue(permissions.requestListing())
    }

    @Test
    fun los_dispositivos_listados_no_incluyen_direccion_en_su_resultado() {
        val registry = ConnectedRefRegistry()
        val target = LiveHeartRateConnected.targets(
            listOf(ConnectedDeviceInput("AA:BB:CC:DD:EE:01", "")),
            registry,
        ).single()
        val run = ConnectedListingRun(listOf(target))
        run.begin()
        val done = run.onServicesDiscovered(1L, true).last() as ConnectedProbeAction.Done
        val device = done.devices.single()
        assertEquals(target.ref, device.ref)
        assertEquals("", device.name)
        assertEquals(ConnectedHeartRateSupport.YES, device.heartRate)
        assertFalse(device.toString().contains("AA:BB:CC:DD:EE:01"))
        assertNotNull(registry.resolve(device.ref))
    }
}
