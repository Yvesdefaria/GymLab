// Propósito: fija la vinculación con CompanionDeviceManager: prechequeos (soporte, permiso, Bluetooth y ubicación solo hasta API 30), filtro 0x180D, mapeo honesto de resultados y fallos, un solo pedido pendiente y asociación normalizada sin exponer la dirección.
// Cubre: Fase 161 T8b (S3, S10, S11)
package com.gymlab.app

import java.util.UUID
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LiveHeartRatePairingTest {
    @Test
    fun resultados_del_contrato_tienen_su_cadena_estable() {
        assertEquals("paired", PairResult.PAIRED.wire)
        assertEquals("cancelled", PairResult.CANCELLED.wire)
        assertEquals("notFound", PairResult.NOT_FOUND.wire)
        assertEquals("bluetoothOff", PairResult.BLUETOOTH_OFF.wire)
        assertEquals("locationOff", PairResult.LOCATION_OFF.wire)
        assertEquals("permissionDenied", PairResult.PERMISSION_DENIED.wire)
        assertEquals("unsupported", PairResult.UNSUPPORTED.wire)
    }

    @Test
    fun uuids_coinciden_con_los_de_bluetooth_heart_rate() {
        assertEquals(
            UUID.fromString("0000180d-0000-1000-8000-00805f9b34fb"),
            UUID.fromString(LiveHeartRatePairing.HEART_RATE_SERVICE_UUID),
        )
        assertEquals(
            UUID.fromString("00002a37-0000-1000-8000-00805f9b34fb"),
            UUID.fromString(LiveHeartRatePairing.HEART_RATE_MEASUREMENT_UUID),
        )
        assertEquals(
            UUID.fromString("00002902-0000-1000-8000-00805f9b34fb"),
            UUID.fromString(LiveHeartRatePairing.CCCD_UUID),
        )
    }

    @Test
    fun soporte_exige_api_26_bluetooth_ble_y_companion() {
        assertFalse(LiveHeartRatePairing.isSupported(25, true, true, true))
        assertTrue(LiveHeartRatePairing.isSupported(26, true, true, true))
        assertTrue(LiveHeartRatePairing.isSupported(36, true, true, true))
        assertFalse(LiveHeartRatePairing.isSupported(36, false, true, true))
        assertFalse(LiveHeartRatePairing.isSupported(36, true, false, true))
        assertFalse(LiveHeartRatePairing.isSupported(36, true, true, false))
    }

    // T9: si la búsqueda se detiene en el primero que coincide, en un gimnasio Android
    // puede ofrecer solo la banda de otra persona; el usuario tiene que poder elegir.
    @Test
    fun la_busqueda_no_se_detiene_en_el_primer_dispositivo() {
        assertFalse(LiveHeartRatePairing.STOP_AT_FIRST_MATCH)
    }

    @Test
    fun permiso_es_connect_en_31_mas_y_bluetooth_legado_hasta_30() {
        assertTrue(LiveHeartRatePairing.hasBluetoothPermission(30, connectGranted = false, legacyGranted = true))
        assertFalse(LiveHeartRatePairing.hasBluetoothPermission(30, connectGranted = true, legacyGranted = false))
        assertTrue(LiveHeartRatePairing.hasBluetoothPermission(31, connectGranted = true, legacyGranted = false))
        assertFalse(LiveHeartRatePairing.hasBluetoothPermission(31, connectGranted = false, legacyGranted = true))

        assertFalse(LiveHeartRatePairing.needsRuntimePermission(30, granted = false))
        assertTrue(LiveHeartRatePairing.needsRuntimePermission(31, granted = false))
        assertFalse(LiveHeartRatePairing.needsRuntimePermission(31, granted = true))
    }

    @Test
    fun ubicacion_solo_se_comprueba_hasta_api_30() {
        assertTrue(LiveHeartRatePairing.locationCheckRequired(26))
        assertTrue(LiveHeartRatePairing.locationCheckRequired(30))
        assertFalse(LiveHeartRatePairing.locationCheckRequired(31))
        assertFalse(LiveHeartRatePairing.locationServicesOn(0))
        assertTrue(LiveHeartRatePairing.locationServicesOn(1))
        assertTrue(LiveHeartRatePairing.locationServicesOn(3))
    }

    @Test
    fun precheck_prioriza_bluetooth_apagado_y_solo_mira_ubicacion_en_30_o_menos() {
        assertEquals(
            PairResult.BLUETOOTH_OFF,
            LiveHeartRatePairing.precheck(30, bluetoothOn = false, locationMode = 0),
        )
        assertEquals(
            PairResult.LOCATION_OFF,
            LiveHeartRatePairing.precheck(30, bluetoothOn = true, locationMode = 0),
        )
        assertNull(LiveHeartRatePairing.precheck(30, bluetoothOn = true, locationMode = 3))
        // En 31+ la ubicación apagada no es un impedimento.
        assertNull(LiveHeartRatePairing.precheck(31, bluetoothOn = true, locationMode = 0))
        assertEquals(
            PairResult.BLUETOOTH_OFF,
            LiveHeartRatePairing.precheck(31, bluetoothOn = false, locationMode = 3),
        )
    }

    @Test
    fun solo_el_modo_ver_todos_omite_el_filtro_0x180d() {
        assertTrue(LiveHeartRatePairing.usesHeartRateFilter(showAll = false))
        assertFalse(LiveHeartRatePairing.usesHeartRateFilter(showAll = true))
    }

    @Test
    fun fallos_del_sistema_se_mapean_al_resultado_honesto() {
        assertEquals(PairResult.NOT_FOUND, LiveHeartRatePairing.failureResult(false, "Device not found"))
        assertEquals(PairResult.NOT_FOUND, LiveHeartRatePairing.failureResult(true, "Discovery timed out"))
        assertEquals(PairResult.CANCELLED, LiveHeartRatePairing.failureResult(true, "User rejected association"))
        assertEquals(PairResult.CANCELLED, LiveHeartRatePairing.failureResult(false, "Association cancelled by user"))
        assertEquals(PairResult.BLUETOOTH_OFF, LiveHeartRatePairing.failureResult(false, "Bluetooth is turned off"))
        assertEquals(PairResult.LOCATION_OFF, LiveHeartRatePairing.failureResult(false, "Location services are disabled"))
        assertEquals(PairResult.PERMISSION_DENIED, LiveHeartRatePairing.failureResult(false, "Bluetooth permission denied"))
        // Sin una pista clara: si el selector ya estaba abierto, cerrar es cancelar; si no, no se encontró.
        assertEquals(PairResult.CANCELLED, LiveHeartRatePairing.failureResult(true, "Something went wrong"))
        assertEquals(PairResult.NOT_FOUND, LiveHeartRatePairing.failureResult(false, "Something went wrong"))
        assertEquals(PairResult.NOT_FOUND, LiveHeartRatePairing.failureResult(false, null))
        assertEquals(PairResult.CANCELLED, LiveHeartRatePairing.failureResult(true, "   "))
    }

    @Test
    fun resultado_de_la_actividad_es_paired_si_ok_y_cancelled_si_no() {
        assertEquals(PairResult.PAIRED, LiveHeartRatePairing.activityResult(resultOk = true))
        assertEquals(PairResult.CANCELLED, LiveHeartRatePairing.activityResult(resultOk = false))
    }

    @Test
    fun un_solo_pedido_pendiente_y_callbacks_tardios_ignorados() {
        val flow = PairingFlow()
        assertFalse(flow.isPending)
        assertTrue(flow.begin(showAll = false))
        assertTrue(flow.isPending)
        assertFalse(flow.showAll)
        // Un segundo pedido mientras el primero sigue en curso no se encola.
        assertFalse(flow.begin(showAll = true))
        assertFalse(flow.showAll)
        assertTrue(flow.isPending)

        // Duplicar el callback del selector no transiciona dos veces.
        assertTrue(flow.chooserPending())
        assertTrue(flow.chooserLaunched)
        assertFalse(flow.chooserPending())

        assertEquals(PairResult.CANCELLED, flow.onActivityResult(resultOk = false))
        assertFalse(flow.isPending)
        // Un resultado o fallo tardío ya no produce un segundo resultado.
        assertNull(flow.onActivityResult(resultOk = true))
        assertNull(flow.onAssociationCreated())
        assertNull(flow.onFailure("Device not found"))
        assertFalse(flow.chooserPending())

        // Se puede iniciar una vinculación nueva.
        assertTrue(flow.begin(showAll = true))
        assertTrue(flow.showAll)
    }

    @Test
    fun flujo_mapea_asociacion_creada_fallo_precheck_y_cancelacion() {
        val flow = PairingFlow()
        assertTrue(flow.begin(showAll = false))
        assertEquals(PairResult.LOCATION_OFF, flow.fail(PairResult.LOCATION_OFF))
        assertFalse(flow.isPending)

        assertTrue(flow.begin(showAll = false))
        assertEquals(PairResult.NOT_FOUND, flow.onFailure("Device not found"))

        assertTrue(flow.begin(showAll = false))
        flow.chooserPending()
        assertEquals(PairResult.CANCELLED, flow.onFailure("User rejected association"))

        // En API 33+ la asociación puede crearse sin diálogo: onAssociationCreated directo.
        assertTrue(flow.begin(showAll = false))
        assertEquals(PairResult.PAIRED, flow.onAssociationCreated())
        assertFalse(flow.isPending)

        assertTrue(flow.begin(showAll = true))
        assertEquals(PairResult.PAIRED, flow.onActivityResult(resultOk = true))
        assertTrue(flow.begin(showAll = false))
        assertEquals(PairResult.CANCELLED, flow.cancel())
        assertNull(flow.cancel())
    }

    @Test
    fun flujo_en_actividad_recreada_no_tiene_pedido_pendiente_y_ignora_resultados_viejos() {
        val recreated = PairingFlow()
        assertNull(recreated.onActivityResult(resultOk = true))
        assertNull(recreated.onAssociationCreated())
        assertNull(recreated.onFailure("Device not found"))
        assertFalse(recreated.isPending)

        val someFlow = PairingFlow()
        assertTrue(someFlow.begin(showAll = false))
        assertTrue(someFlow.chooserPending())
        someFlow.reset()
        assertFalse(someFlow.isPending)
        assertNull(someFlow.onActivityResult(resultOk = true))
    }

    @Test
    fun direccion_se_normaliza_y_la_preferida_del_sistema_gana() {
        assertEquals("AA:BB:CC:DD:EE:FF", LiveHeartRatePairing.normalizeAddress(" aa:bb:cc:dd:ee:ff "))
        assertEquals(
            "11:22:33:44:55:66",
            LiveHeartRatePairing.pickAssociationAddress(
                addresses = listOf("aa:bb:cc:dd:ee:ff"),
                previous = null,
                preferred = "11:22:33:44:55:66",
            ),
        )
        assertEquals(
            "AA:BB:CC:DD:EE:FF",
            LiveHeartRatePairing.pickAssociationAddress(
                addresses = listOf("aa:bb:cc:dd:ee:ff"),
                previous = null,
                preferred = null,
            ),
        )
        // Volver a vincular el mismo reloj conserva su dirección.
        assertEquals(
            "AA:BB:CC:DD:EE:FF",
            LiveHeartRatePairing.pickAssociationAddress(
                addresses = listOf("aa:bb:cc:dd:ee:ff"),
                previous = "AA:BB:CC:DD:EE:FF",
                preferred = null,
            ),
        )
        // Si hay una dirección nueva distinta de la anterior, gana la nueva.
        assertEquals(
            "11:22:33:44:55:66",
            LiveHeartRatePairing.pickAssociationAddress(
                addresses = listOf("aa:bb:cc:dd:ee:ff", "11:22:33:44:55:66"),
                previous = "AA:BB:CC:DD:EE:FF",
                preferred = null,
            ),
        )
        assertEquals(
            "11:22:33:44:55:66",
            LiveHeartRatePairing.pickAssociationAddress(
                addresses = listOf("11:22:33:44:55:66"),
                previous = "AA:BB:CC:DD:EE:FF",
                preferred = null,
            ),
        )
        assertNull(LiveHeartRatePairing.pickAssociationAddress(emptyList(), previous = null, preferred = null))
        assertNull(LiveHeartRatePairing.pickAssociationAddress(listOf("  "), previous = null, preferred = null))
        // T9b: un dispositivo guardado sin asociación del sistema (pairConnected o
        // asociación removida) no se pierde al adoptar/recargar si no hay uno nuevo.
        assertEquals(
            "AA:BB:CC:DD:EE:FF",
            LiveHeartRatePairing.pickAssociationAddress(
                addresses = emptyList(),
                previous = "aa:bb:cc:dd:ee:ff",
                preferred = null,
            ),
        )
        assertEquals(
            "AA:BB:CC:DD:EE:FF",
            LiveHeartRatePairing.pickAssociationAddress(
                addresses = listOf("  "),
                previous = "AA:BB:CC:DD:EE:FF",
                preferred = null,
            ),
        )
        // Si hay una asociación nueva, sigue ganando la nueva sobre la anterior sin asociación.
        assertEquals(
            "11:22:33:44:55:66",
            LiveHeartRatePairing.pickAssociationAddress(
                addresses = listOf("11:22:33:44:55:66"),
                previous = "AA:BB:CC:DD:EE:FF",
                preferred = null,
            ),
        )
    }
}
